/**
 * `fetch` + JSON with a time limit, so a stalled server ends in an error the
 * downloads screen can show instead of "downloading" for ever. `what` names
 * the server in that error, which is shown as it is, in English.
 */
export async function fetchJson(url: string, ms = 30_000, what = 'the server'): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`${what} answered ${res.status}`);
    return await res.json();
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`${what} did not answer in time`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** For the whole-Qur'an and whole-book files, which are a few MB each. */
export const LARGE_FILE_MS = 120_000;
