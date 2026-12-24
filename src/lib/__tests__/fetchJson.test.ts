import { fetchJson } from '../fetchJson';

/** A fetch that rejects when its signal aborts, as the real one does. */
function slowFetch(): typeof fetch {
  return ((_url: string, init?: { signal?: AbortSignal }) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
    })) as unknown as typeof fetch;
}

describe('fetchJson', () => {
  const real = globalThis.fetch;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = real;
  });

  it('gives up on a server that never answers', async () => {
    globalThis.fetch = slowFetch();
    const p = fetchJson('https://x', 1000, 'Quran.com');
    jest.advanceTimersByTime(1000);
    await expect(p).rejects.toThrow('Quran.com did not answer in time');
  });

  it('names the status of a refused request', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
    await expect(fetchJson('https://x', 1000, 'Quran.com')).rejects.toThrow('Quran.com answered 404');
  });

  it('returns the JSON and clears its timer', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ a: 1 }) })) as unknown as typeof fetch;
    await expect(fetchJson('https://x')).resolves.toEqual({ a: 1 });
    expect(jest.getTimerCount()).toBe(0);
  });
});
