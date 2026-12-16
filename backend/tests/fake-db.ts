// A small in-memory fake of the supabase-js chains our server code uses (select / update / upsert / insert with eq, in,
// is, order, limit, count + rpc). Only for unit tests; not a test file itself.
type Row = Record<string, unknown>;
type Filter = [string, 'eq' | 'in' | 'is', unknown];

export interface FakeDb {
  tables: Record<string, Row[]>;
  rpcs: Record<string, (args: Record<string, unknown>) => unknown>;
  calls: { rpc: string; args: Record<string, unknown> }[];
  from(table: string): unknown;
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

export function fakeDb(tables: Record<string, Row[]>, rpcs: FakeDb['rpcs'] = {}): FakeDb {
  const db: FakeDb = {
    tables,
    rpcs,
    calls: [],
    async rpc(name, args = {}) {
      db.calls.push({ rpc: name, args });
      const fn = db.rpcs[name];
      if (!fn) return { data: null, error: { message: `no rpc ${name}` } };
      try { return { data: await fn(args), error: null }; } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
    },
    from(table: string) {
      const filters: Filter[] = [];
      let op: 'select' | 'update' | 'upsert' | 'insert' = 'select';
      let values: Row = {};
      let rows: Row[] = [];
      let conflict: string[] = [];
      let returning = false;
      let head = false;
      let limitN: number | null = null;
      let orderBy: [string, boolean] | null = null;
      const match = (r: Row) => filters.every(([c, k, v]) => (k === 'in' ? (v as unknown[]).includes(r[c]) : r[c] === v));
      const run = () => {
        const all = (tables[table] ??= []);
        if (op === 'insert') {
          for (const r of rows) all.push({ ...r });
          return { data: null, error: null, count: null };
        }
        if (op === 'upsert') {
          for (const r of rows) {
            const hit = all.find((x) => conflict.every((c) => x[c] === r[c]));
            if (hit) Object.assign(hit, r); else all.push({ ...r });
          }
          return { data: null, error: null, count: null };
        }
        let picked = all.filter(match);
        if (orderBy) {
          const [c, asc] = orderBy;
          picked = [...picked].sort((x, y) => ((x[c] as number) - (y[c] as number)) * (asc ? 1 : -1));
        }
        if (limitN !== null) picked = picked.slice(0, limitN);
        if (op === 'update') {
          for (const r of picked) Object.assign(r, values);
          return { data: returning ? picked.map((r) => ({ ...r })) : null, error: null, count: null };
        }
        return { data: head ? null : picked.map((r) => ({ ...r })), error: null, count: picked.length };
      };
      const chain = {
        select(_cols?: string, opts?: { count?: string; head?: boolean }) {
          if (op !== 'select') returning = true;
          head = opts?.head ?? false;
          return chain;
        },
        update(v: Row) { op = 'update'; values = v; return chain; },
        upsert(r: Row | Row[], opts?: { onConflict?: string }) { op = 'upsert'; rows = Array.isArray(r) ? r : [r]; conflict = (opts?.onConflict ?? 'id').split(','); return chain; },
        insert(r: Row | Row[]) { op = 'insert'; rows = Array.isArray(r) ? r : [r]; return chain; },
        eq(c: string, v: unknown) { filters.push([c, 'eq', v]); return chain; },
        is(c: string, v: unknown) { filters.push([c, 'is', v]); return chain; },
        in(c: string, v: unknown[]) { filters.push([c, 'in', v]); return chain; },
        order(c: string, o?: { ascending?: boolean }) { orderBy = [c, o?.ascending ?? true]; return chain; },
        limit(n: number) { limitN = n; return chain; },
        then<T>(ok: (v: ReturnType<typeof run>) => T, bad?: (e: unknown) => T) {
          try { return Promise.resolve(ok(run())); } catch (e) { return bad ? Promise.resolve(bad(e)) : Promise.reject(e); }
        },
      };
      return chain;
    },
  };
  return db;
}
