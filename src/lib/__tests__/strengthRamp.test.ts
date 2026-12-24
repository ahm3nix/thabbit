/**
 * The Wall's strength ramp has to stay readable without colour.
 *
 * The original ramp encoded strength in hue alone: "strong" and "weak" sat
 * 0.009 apart in relative luminance and ΔE 6.2 apart under simulated
 * protanopia, so for a red-green colourblind reader — and for anyone in
 * greyscale or forced-colours mode — the Wall's whole point disappeared.
 *
 * These are the properties that fix depends on. They are easy to undo by
 * nudging one hex value, which is exactly why they are asserted rather than
 * left to a comment.
 *
 * The CVD maths lives here rather than in src/ because nothing at runtime needs
 * it, and the app bundle should not carry it. Plain contrast is the exception —
 * `Chip` picks its label ink with it, so that arithmetic is imported from
 * `@/lib/contrast` rather than kept in a second copy here. A test measuring one
 * thing while the app drew another is how the chip labels came to be unreadable
 * with nothing failing.
 */
import { readableInkOn } from '@/lib/contrast';
import { COLOR_CHOICES } from '@/ui/categoryOptions';
import { palette, strengthRampDark, strengthRampLight, themes } from '@/theme';

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
}

/** sRGB companding, per IEC 61966-2-1. */
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** WCAG relative luminance — the "brightness" that survives greyscale. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** OKLab, for perceptual distance that CIE Lab gets wrong in blues. */
function oklab(hex: string): RGB {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Machado et al. 2009 dichromacy matrices at full severity, in linear RGB. */
const CVD: Record<string, number[][]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function simulate(hex: string, kind: string): string {
  const lin = hexToRgb(hex).map(toLinear);
  const m = CVD[kind];
  const out = m.map((row) => row.reduce((sum, k, j) => sum + k * lin[j], 0));
  const toSrgb = (c: number) => {
    const v = Math.max(0, Math.min(1, c));
    return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  };
  return `#${out.map((c) => Math.round(toSrgb(c) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** OKLab euclidean distance, ×100 to land on a familiar scale. */
function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

const VISION = ['normal', 'protan', 'deutan', 'tritan'] as const;
const seen = (hex: string, kind: string) => (kind === 'normal' ? hex : simulate(hex, kind));

describe.each([
  ['light', strengthRampLight],
  ['dark', strengthRampDark],
])('%s strength ramp', (_name, ramp) => {
  it('is strictly monotonic in luminance, so it reads in greyscale', () => {
    const lums = ramp.map(luminance);
    const rising = lums[1] > lums[0];
    for (let i = 0; i < lums.length - 1; i++) {
      const step = lums[i + 1] - lums[i];
      expect(rising ? step : -step).toBeGreaterThan(0.02);
    }
  });

  it('separates strong from weak by a wide margin of brightness alone', () => {
    // The original ramp's endpoints differed by 0.009 — visually identical.
    expect(Math.abs(luminance(ramp[0]) - luminance(ramp[4]))).toBeGreaterThan(0.25);
  });

  it.each(VISION)('keeps the three labelled legend stops apart under %s vision', (kind) => {
    // Stops 0/2/4 are drawn as a legend with the words strong/fading/weak, so
    // they are read categorically and must not collapse into one another.
    for (const [i, j] of [
      [0, 2],
      [2, 4],
      [0, 4],
    ]) {
      expect(deltaE(seen(ramp[i], kind), seen(ramp[j], kind))).toBeGreaterThan(15);
    }
  });

  it.each(VISION)('keeps strong and weak unmistakable under %s vision', (kind) => {
    expect(deltaE(seen(ramp[0], kind), seen(ramp[4], kind))).toBeGreaterThan(30);
  });
});

describe('strength ramps versus their backgrounds', () => {
  // Read off the themes rather than written as literals: these used to be
  // hardcoded hexes, and when the palette changed they went on measuring the
  // ramps against backgrounds the app no longer draws — passing while saying
  // nothing.
  it.each([
    ['light', strengthRampLight, themes.light.tileEmpty],
    ['dark', strengthRampDark, themes.dark.tileEmpty],
  ])('%s ramp stays distinct from an unlogged tile', (_name, ramp, empty) => {
    for (const stop of ramp) {
      expect(deltaE(stop, empty)).toBeGreaterThan(15);
    }
  });

  it('runs in opposite directions on paper and on night', () => {
    const lightRising = luminance(strengthRampLight[4]) > luminance(strengthRampLight[0]);
    const darkRising = luminance(strengthRampDark[4]) > luminance(strengthRampDark[0]);
    expect(lightRising).not.toBe(darkRising);
  });

  it('makes the weakest pages the highest-contrast tiles in both themes', () => {
    // The eye should land on what needs revision, not on what is already solid.
    const away = (ramp: readonly string[], bg: string) =>
      Math.abs(luminance(ramp[4]) - luminance(bg)) > Math.abs(luminance(ramp[0]) - luminance(bg));
    expect(away(strengthRampLight, themes.light.bg)).toBe(true);
    expect(away(strengthRampDark, themes.dark.bg)).toBe(true);
  });
});

/** WCAG contrast ratio — the bar for "can this be seen against that". */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('the palette against its own grounds', () => {
  /**
   * **All three stops of the mix, not just `bg`.**
   *
   * The ground is a blend now, so the bottom of a long screen is `bgEnd` and
   * nothing else — and a section header, which is gold, sits directly on it.
   * Testing only `bg` would have licensed a ground that goes unreadable
   * halfway down the page it is under.
   *
   * This is also the constraint that decides the light theme's hue. Brass has
   * barely any headroom on a pale ground, so a pink or purple day ground dark
   * enough to *see* fails here — which is why day travels through greens, the
   * one hue that holds chroma at this lightness.
   */
  it.each([
    ['light', themes.light],
    ['dark', themes.dark],
  ])('%s theme keeps its ink and accents readable on every ground it mixes', (_name, t) => {
    for (const ground of [t.bg, t.bgAlt, t.bgEnd]) {
      for (const key of ['text', 'gold', 'goldDeep', 'leaf', 'ember', 'textDim'] as const) {
        expect(contrast(t[key], ground)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  /**
   * A category's colour is a tile fill in *both* themes, so it has to survive
   * a near-black and a near-white ground — a much narrower band than either
   * alone. 2.5:1 is the bar for "reads as a filled tile", not the 4.5:1 text
   * bar: nothing here is text, and every place a category colour appears, its
   * name appears beside it.
   */
  it('offers category colours that read as filled tiles in both themes', () => {
    // Measured against `surface`, because that is the only thing a *category
    // coloured* tile is ever drawn on: the two grids filled with category
    // colours — the wall on Tracking and the picker in Clear-data — are both inside
    // a Card. The third grid, in `MemorizedEditor`, does sit straight on the
    // ground, but it fills with `leaf` and `tileEmpty` rather than a category
    // colour, and `leaf` is held to the full ink bar against every ground stop
    // by the assertion above.
    //
    // This used to be measured against `bg` too, from when the ground was flat
    // and near-white. Holding a tile to a surface it never meets is what turned
    // every deepening of the ground into an argument about tiles.
    for (const t of [themes.light, themes.dark]) {
      for (const c of COLOR_CHOICES) {
        expect(contrast(c, t.surface)).toBeGreaterThanOrEqual(2.5);
      }
    }
  });

  /**
   * A selected chip's **label**, which is the thing on a chip that has to be
   * read.
   *
   * This assertion replaces one that measured the chip's fill against the
   * ground, and the swap is the point. That number kept falling as the ground
   * got deeper and kept being argued down to fit — while the contrast that
   * actually decides whether a chip can be read went unmeasured and was
   * *failing*: the label was always the theme's `onLeaf`, and white on the amber
   * swatch is 2.75:1. A chip carries its own name; being distinct from the
   * ground was never what made it legible.
   *
   * `Chip` now picks the ink per fill, so this holds for all twelve on both
   * themes — and it holds however deep the ground goes, because the ground is
   * not part of it.
   */
  it('writes every chip label in an ink that can be read on its own fill', () => {
    for (const c of COLOR_CHOICES) {
      expect(contrast(readableInkOn(c, palette.ink, '#FFFFFF'), c)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps category colours apart from an empty tile', () => {
    for (const c of COLOR_CHOICES) {
      expect(deltaE(c, themes.light.tileEmpty)).toBeGreaterThan(15);
      expect(deltaE(c, themes.dark.tileEmpty)).toBeGreaterThan(15);
    }
  });

  /**
   * Twelve colours cannot all stay distinct under deuteranopia — that is the
   * colour space, not a fixable flaw — so this asks only for normal vision, and
   * for separation comfortably above a just-noticeable difference rather than
   * the categorical distance the legend stops need.
   */
  it('offers category colours that are told apart from each other', () => {
    for (let i = 0; i < COLOR_CHOICES.length; i++) {
      for (let j = i + 1; j < COLOR_CHOICES.length; j++) {
        expect(deltaE(COLOR_CHOICES[i], COLOR_CHOICES[j])).toBeGreaterThan(6);
      }
    }
  });
});
