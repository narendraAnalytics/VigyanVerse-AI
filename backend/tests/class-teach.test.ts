// class-check action 'teach' (owner 2026-12-04): Rs 2 once per section; claim first, charge second, give the claim back
// when the charge fails. The database is a small in-memory fake of the PostgREST chain used by teach().
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = {
  topics: new Map<string, { id: string; lesson: string | null }>(),
  paid: new Map<string, { charge_id: number | null }>(),
  charges: [] as string[],
  entries: new Set<string>(),
  balance: 500,
};
const key = (s: string, t: string) => `${s}:${t}`;

function adminFake() {
  return {
    from(table: string) {
      const where: Record<string, string> = {};
      const chain = {
        select: () => chain,
        eq: (col: string, val: string) => { where[col] = val; return chain; },
        limit: async () => ({
          data: table === 'class_key_points' ? [state.topics.get(where.id)].filter(Boolean)
            : table === 'class_entries' && state.entries.has(key(where.student_id, where.topic_id)) ? [{ topic_id: where.topic_id }] : [],
          error: null,
        }),
        upsert: (rows: { student_id: string; topic_id: string }[]) => ({
          select: async () => {
            const k = key(rows[0].student_id, rows[0].topic_id);
            if (state.paid.has(k)) return { data: [], error: null };
            state.paid.set(k, { charge_id: null });
            return { data: [{ topic_id: rows[0].topic_id }], error: null };
          },
        }),
        delete: () => ({ eq: (_c: string, s: string) => ({ eq: async (_c2: string, t: string) => { state.paid.delete(key(s, t)); return { error: null }; } }) }),
        update: (v: { charge_id: number }) => ({ eq: (_c: string, s: string) => ({ eq: async (_c2: string, t: string) => { state.paid.set(key(s, t), v); return { error: null }; } }) }),
      };
      return chain;
    },
  };
}

vi.mock('../src/shared/backend.ts', () => ({ adminBackend: () => ({ database: adminFake() }) }));

const { teach } = await import('../src/functions/class-check/lesson.ts');

const TOPIC = '11111111-1111-4111-8111-111111111111';
const user = {
  userId: 'stu-1',
  client: {
    database: {
      rpc: async (_fn: string, args: { p_task: string }) => {
        state.charges.push(args.p_task);
        if (state.balance < 200) return { data: { ok: false, balance_paise: state.balance, price_paise: 200 }, error: null };
        state.balance -= 200;
        return { data: { ok: true, charge_id: state.charges.length, balance_paise: state.balance, price_paise: 200 }, error: null };
      },
    },
  },
} as unknown as Parameters<typeof teach>[0];
const guards = { studentChecks: async () => null };
const body = { action: 'teach', topicId: TOPIC };

beforeEach(() => {
  state.topics = new Map([[TOPIC, { id: TOPIC, lesson: 'A food chain is ...' }]]);
  state.paid = new Map();
  state.charges = [];
  state.entries = new Set();
  state.balance = 500;
});

describe('class-check teach (Rs 2 once per section)', () => {
  it('charges class_teach the first time and remembers the charge', async () => {
    const r = await teach(user, body, guards);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ paid: true, charged: true, balancePaise: 300 });
    expect(state.charges).toEqual(['class_teach']);
    expect(state.paid.get(key('stu-1', TOPIC))?.charge_id).toBe(1);
  });

  it('is free the second time (replay, resume, another device)', async () => {
    await teach(user, body, guards);
    const r = await teach(user, body, guards);
    expect(await r.json()).toEqual({ paid: true, charged: false });
    expect(state.charges).toEqual(['class_teach']);
    expect(state.balance).toBe(300);
  });

  it('not enough credits: 402, and the claim is given back so a later top-up can pay', async () => {
    state.balance = 150;
    const r = await teach(user, body, guards);
    expect(r.status).toBe(402);
    expect(await r.json()).toEqual({ error: 'no_credits', balancePaise: 150, pricePaise: 200 });
    expect(state.paid.has(key('stu-1', TOPIC))).toBe(false);
    state.balance = 1000;
    expect(await (await teach(user, body, guards)).json()).toMatchObject({ charged: true });
  });

  it('a section worked on before the price is free (and marked paid)', async () => {
    state.entries.add(key('stu-1', TOPIC));
    expect(await (await teach(user, body, guards)).json()).toEqual({ paid: true, charged: false });
    expect(state.charges).toEqual([]);
    expect(state.paid.has(key('stu-1', TOPIC))).toBe(true);
  });

  it('a section without a lesson costs nothing; an unknown section is 404; a bad body is 400', async () => {
    state.topics.set(TOPIC, { id: TOPIC, lesson: null });
    expect(await (await teach(user, body, guards)).json()).toEqual({ paid: true, charged: false });
    expect(state.charges).toEqual([]);
    state.topics.clear();
    expect((await teach(user, body, guards)).status).toBe(404);
    expect((await teach(user, { action: 'teach', topicId: 'nope' }, guards)).status).toBe(400);
  });
});
