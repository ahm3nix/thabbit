/**
 * The adhan and the iqama must sound equally loud (reported from a phone, 2026-12-27).
 * Measured without the bass, which a phone's speaker does not play. How much of
 * it goes missing differs from phone to phone, so it is measured three ways:
 * matched at 500 Hz alone, a small speaker still played the iqama 6 dB louder
 * (reported again, 2026-12-31).
 */
function level(file: string, cutoff: number): number {
  const { readFileSync } = jest.requireActual('fs');
  const b = readFileSync(`${process.cwd()}/assets/sounds/${file}`);
  const at = b.indexOf('data') + 8;
  const n = Math.floor((b.length - at) / 2);
  const rate = 22050;
  // Second-order highpass, run twice.
  const w = (2 * Math.PI * cutoff) / rate;
  const al = Math.sin(w) / Math.SQRT2;
  const c = Math.cos(w);
  const [b0, b1, a1, a2] = [(1 + c) / 2, -(1 + c), -2 * c, 1 - al].map((v) => v / (1 + al));
  let v = Array.from({ length: n }, (_, i) => b.readInt16LE(at + i * 2) / 32768);
  for (let pass = 0; pass < 2; pass++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    v = v.map((x) => {
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    });
  }
  const sum = v.reduce((a, x) => a + x * x, 0);
  return 10 * Math.log10(sum / n);
}

// The copy on GitHub carries only the public one.
const here = ['iqama.wav', 'public/iqama.wav'].filter((f) => jest.requireActual('fs').existsSync(`${process.cwd()}/assets/sounds/${f}`));

const cases = here.flatMap((f) => [300, 500, 800].map((hz) => [f, hz] as const));

it.each(cases)('%s is as loud as the adhan on a speaker that starts at %i Hz', (iqama, hz) => {
  expect(Math.abs(level(iqama, hz) - level('adhan.wav', hz))).toBeLessThan(1.5);
});
