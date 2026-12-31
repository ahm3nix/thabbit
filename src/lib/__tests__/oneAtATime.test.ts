import { oneAtATime } from '../oneAtATime';

const tick = () => new Promise<void>((r) => setImmediate(r));

/** One connection, as expo-sqlite's `withTransactionAsync` drives it. */
function connection() {
  let rows = ['old'];
  let saved: string[] | null = null;
  const exec = async (sql: 'BEGIN' | 'COMMIT' | 'ROLLBACK' | (() => void)) => {
    await tick();
    if (typeof sql === 'function') return sql();
    if (sql === 'BEGIN') {
      if (saved) throw new Error('cannot start a transaction within a transaction');
      saved = [...rows];
    } else {
      if (!saved) throw new Error(`cannot ${sql} - no transaction is active`);
      if (sql === 'ROLLBACK') rows = saved;
      saved = null;
    }
  };
  const withTransaction = async (task: () => Promise<void>) => {
    try {
      await exec('BEGIN');
      await task();
      await exec('COMMIT');
    } catch (e) {
      await exec('ROLLBACK');
      throw e;
    }
  };
  const restore = async () => {
    await exec(() => void (rows = []));
    await exec(() => void rows.push('restored 1'));
    await exec(() => void rows.push('restored 2'));
  };
  const reading = () => exec(() => void rows.push('reading'));
  return { exec, withTransaction, restore, reading, rows: () => rows };
}

describe('oneAtATime', () => {
  it('without it, two saves at once leave old and restored rows together', async () => {
    const c = connection();
    await Promise.allSettled([c.withTransaction(c.restore), c.withTransaction(c.reading)]);
    expect(c.rows()).toEqual(['old', 'restored 1', 'restored 2']);
  });

  it('with it, both saves land whole', async () => {
    const c = connection();
    const queue = oneAtATime();
    await Promise.all([queue(() => c.withTransaction(c.restore)), queue(() => c.withTransaction(c.reading))]);
    expect(c.rows()).toEqual(['restored 1', 'restored 2', 'reading']);
  });

  it('a save that fails is undone alone, and the next still runs', async () => {
    const c = connection();
    const queue = oneAtATime();
    const bad = queue(() =>
      c.withTransaction(async () => {
        await c.restore();
        throw new Error('bad row');
      }),
    );
    const good = queue(() => c.withTransaction(c.reading));
    await expect(bad).rejects.toThrow('bad row');
    await good;
    expect(c.rows()).toEqual(['old', 'reading']);
  });

  it('gives each caller its own answer, in order', async () => {
    const queue = oneAtATime();
    const order: number[] = [];
    const job = (n: number, waits: number) => async () => {
      for (let i = 0; i < waits; i++) await tick();
      order.push(n);
      return n;
    };
    expect(await Promise.all([queue(job(1, 5)), queue(job(2, 0)), queue(job(3, 2))])).toEqual([1, 2, 3]);
    expect(order).toEqual([1, 2, 3]);
  });
});
