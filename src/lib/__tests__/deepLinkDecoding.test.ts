/**
 * The deep-link query decoder, and the test that keeps it safe AND working.
 *
 * This file tests a *dependency*, which is unusual, so it needs its reason
 * written down.
 *
 * expo-router parses every incoming URL — including a `taahud://…` link fired by
 * any other app on the phone, or by a web page — through `getStateFromPath`,
 * which hands the query string to `query-string`, which hands it to
 * `decode-uri-component`. The version that shipped in the 2026-09-04 APK was
 * 0.2.2, which has a published denial-of-service advisory (GHSA-vcc3-ghjq-m6fr,
 * affecting <= 0.4.2): malformed percent-encoding decodes in exponential time, so
 * a crafted link can hang the app. `MainActivity` is `singleTask`, so the link
 * lands on the running instance — it can freeze an app that is already open, not
 * just one that is launching.
 *
 * **The obvious fix does not work, and fails silently.** Every published release
 * from 0.3.0 on is ESM-only, while `query-string` 7.1.3 is CommonJS and reaches it
 * with a bare `require()`. Compiling the ESM source with this project's own babel
 * preset — the same transform Metro applies to node_modules for the shipped
 * bundle — emits `exports.default = …` and no `module.exports`, so `query-string`
 * would receive the module namespace object rather than the function and the first
 * deep link would throw. That is why the fixed implementation is vendored as
 * CommonJS in `vendor/decode-uri-component/` and pinned through `overrides`; see
 * that file's header for the full account.
 *
 * So there are two things to hold, and both are here: the advisory must stay
 * fixed, and the decoder must still decode. The second is the one that would
 * otherwise break navigation without anyone noticing until a link was tapped.
 */
import queryString from 'query-string';

describe('deep-link query decoding', () => {
  it('still decodes a normal query string through the overridden decoder', () => {
    expect(queryString.parse('?page=42&category=3')).toEqual({ page: '42', category: '3' });
  });

  it('decodes percent-encoded values rather than returning them raw', () => {
    // The interop check that matters. A namespace object reaching `query-string`
    // in place of the function throws here rather than returning a string.
    expect(queryString.parse('?name=Sabaq%20%D8%B3%D8%A8%D9%82')).toEqual({
      name: 'Sabaq سبق',
    });
  });

  it('returns malformed percent-encoding as-is instead of hanging on it', () => {
    // The advisory's shape: a run of lone `%` signs. The fixed decoder gives the
    // input back rather than exploring an exponential number of decodings.
    const start = Date.now();
    expect(queryString.parse('?page=%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%')).toEqual({
      page: '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
    });
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('survives the long malformed input the advisory is about', () => {
    // 0.2.2 does not return from this in any practical time.
    const hostile = `?page=${'%'.repeat(500)}`;
    const start = Date.now();
    queryString.parse(hostile);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('is not slowed by many different malformed runs (GHSA-qr28-fpjm-wq7f)', () => {
    // One bad byte sends the link down the slow path; the rest are all different.
    const runs = Array.from({ length: 12000 }, (_, i) => `${encodeURIComponent(String.fromCharCode(0x4e00 + i))}x`);
    const start = Date.now();
    queryString.parse(`?page=%FF${runs.join('')}`);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
