import { describe, expect, it, vi } from 'vitest';
import { closedBook, TEST_IN_PROGRESS } from '../src/shared/closed-book.ts';
import type { Backend } from '../src/shared/backend.ts';

const fakeAdmin = (result: { data: unknown; error: unknown }) => {
  const rpc = vi.fn(async () => result);
  return { admin: { database: { rpc } } as unknown as Pick<Backend, 'database'>, rpc };
};

describe('closedBook', () => {
  it('refuses with 423 while a chapter test is open', async () => {
    const { admin, rpc } = fakeAdmin({ data: true, error: null });
    const res = await closedBook('student-1', 'tutor-chat', admin);
    expect(rpc).toHaveBeenCalledWith('chapter_test_open', { p_student: 'student-1' });
    expect(res?.status).toBe(423);
    expect(await res?.json()).toEqual(TEST_IN_PROGRESS);
  });
  it('lets the request go on when no test is open', async () => {
    const { admin } = fakeAdmin({ data: false, error: null });
    expect(await closedBook('student-1', 'tutor-chat', admin)).toBeNull();
  });
  it('fails open on a database error', async () => {
    const { admin } = fakeAdmin({ data: null, error: { message: 'boom' } });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await closedBook('student-1', 'tutor-chat', admin)).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
