/**
 * @jest-environment node
 */
import { SKSL } from '../pageCurlShader';

/**
 * The curl's shader, compiled by CanvasKit — the same Skia the phone runs, in
 * WebAssembly. tsc sees only a string, so a shader Skia refuses passed every
 * check and crashed the reader the moment it opened (2026-10-28: "parameters
 * of type 'shader' not allowed"). This is the check that would have caught it.
 */
describe('page curl shader', () => {
  it('compiles', async () => {
    // jest-expo swaps in Expo's own TextDecoder, which knows only UTF-8;
    // CanvasKit asks for UTF-16 as it loads, so it gets Node's.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    globalThis.TextDecoder = require('util').TextDecoder;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const init = require('canvaskit-wasm/bin/full/canvaskit.js') as (opts?: object) => Promise<{
      RuntimeEffect: { Make: (sksl: string, onError: (msg: string) => void) => { delete(): void } | null };
    }>;
    const CanvasKit = await init();
    let error = '';
    const effect = CanvasKit.RuntimeEffect.Make(SKSL, (msg) => {
      error = msg;
    });
    expect(error).toBe('');
    expect(effect).not.toBeNull();
    effect?.delete();
  }, 30000);
});
