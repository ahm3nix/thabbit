/**
 * Geometry for the app's drawn ornaments — the five-point star, the crescent,
 * the mihrab arch and the masjid skyline.
 *
 * Pure, so the shapes can be tested without a renderer, and so the design
 * preview (`design-preview/app-preview.html`) and the app draw the same thing:
 * these are the preview's functions, typed. The preview settled the look; if
 * the two disagree, this file is the one that ships.
 */

export type Point = { x: number; y: number };

const rad = (deg: number) => (deg * Math.PI) / 180;
const fmt = (n: number) => n.toFixed(2);

/**
 * A five-point star as an SVG `points` string.
 *
 * The inner radius is 0.382 of the outer — the proportion of the star on the
 * Pakistan flag, which is the star he asked for. `rot` turns the first point;
 * -90 puts it straight up.
 */
export function starPoints(cx: number, cy: number, r: number, rot = -90): string {
  const out: string[] = [];
  for (let k = 0; k < 10; k++) {
    const a = rad(rot + 36 * k);
    const d = k % 2 === 0 ? r : r * 0.382;
    out.push(`${fmt(cx + d * Math.cos(a))},${fmt(cy + d * Math.sin(a))}`);
  }
  return out.join(' ');
}

/**
 * A crescent as an SVG path: the outer circle `R` at the centre, less an inner
 * circle `r` pushed `d` along the direction `rotDeg` (0 opens it to the right).
 *
 * Built from the two points where the circles cross, rotated into place — the
 * arcs' flags do not change under rotation, so no `transform` is needed, which
 * keeps the path usable anywhere a plain `d` is.
 */
export function crescentPath(cx: number, cy: number, R: number, r: number, d: number, rotDeg: number): string {
  const x = (R * R - r * r + d * d) / (2 * d);
  const y = Math.sqrt(Math.max(0, R * R - x * x));
  const a = rad(rotDeg);
  const turn = (px: number, py: number) => ({
    x: cx + px * Math.cos(a) - py * Math.sin(a),
    y: cy + px * Math.sin(a) + py * Math.cos(a),
  });
  const top = turn(x, -y);
  const bottom = turn(x, y);
  return (
    `M${fmt(top.x)},${fmt(top.y)}` +
    `A${R} ${R} 0 1 0 ${fmt(bottom.x)},${fmt(bottom.y)}` +
    `A${r} ${r} 0 1 1 ${fmt(top.x)},${fmt(top.y)}Z`
  );
}

/**
 * The mihrab: a pointed arch standing on the box's floor, apex at its top.
 *
 * Drawn in real coordinates rather than stretched from a fixed viewBox, so the
 * stroke stays the same width whatever shape the header turns out to be. `inset`
 * gives the inner arch the hero draws as a fainter second line.
 */
export function archPath(x0: number, y0: number, w: number, h: number, inset = 0): string {
  // The preview's arch, in a 300 × 260 box, scaled into this one.
  const sx = w / 300;
  const sy = h / 260;
  const X = (v: number) => fmt(x0 + v * sx);
  const Y = (v: number) => fmt(y0 + v * sy);
  const i = inset;
  return (
    `M${X(8 + i)} ${Y(260)}V${Y(118 + i * 0.3)}` +
    `C${X(8 + i)} ${Y(66 + i)} ${X(70 + i * 0.7)} ${Y(30 + i)} ${X(150)} ${Y(2 + i)}` +
    `C${X(230 - i * 0.7)} ${Y(30 + i)} ${X(292 - i)} ${Y(66 + i)} ${X(292 - i)} ${Y(118 + i * 0.3)}` +
    `V${Y(260)}`
  );
}

/**
 * How long `archPath(…, w, h, inset)` is, in the same units — what the gold
 * glint that runs along the arch needs to size its dash, since react-native-svg
 * has no `pathLength`. Measured by walking the two curves; the sides are
 * straight.
 */
export function archLength(w: number, h: number, inset = 0): number {
  const sx = w / 300;
  const sy = h / 260;
  const i = inset;
  const P = (x: number, y: number) => ({ x: x * sx, y: y * sy });
  const curve = (a: Point, b: Point, c: Point, d: Point) => {
    let len = 0;
    let prev = a;
    for (let k = 1; k <= 64; k++) {
      const t = k / 64;
      const u = 1 - t;
      const pt = {
        x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
        y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
      };
      len += Math.hypot(pt.x - prev.x, pt.y - prev.y);
      prev = pt;
    }
    return len;
  };
  const side = (260 - (118 + i * 0.3)) * sy;
  const left = curve(P(8 + i, 118 + i * 0.3), P(8 + i, 66 + i), P(70 + i * 0.7, 30 + i), P(150, 2 + i));
  const right = curve(P(150, 2 + i), P(230 - i * 0.7, 30 + i), P(292 - i, 66 + i), P(292 - i, 118 + i * 0.3));
  return 2 * side + left + right;
}

export type Skyline = {
  /** One filled silhouette: ground, buildings, domes, minarets. */
  path: string;
  /** The lit windows, drawn on top in gold. */
  windows: { x: number; y: number; w: number; h: number }[];
  width: number;
  height: number;
};

/**
 * A masjid skyline in a 400 × 70 box: a great dome flanked by two smaller ones,
 * four minarets, a low wall, and a row of lit windows.
 *
 * Overlapping shapes in one path, so it must be drawn as a fill only — a stroke
 * would trace every seam between them. The hero gets its rim light by drawing
 * the same path a pixel higher in gold underneath.
 */
export function skyline(): Skyline {
  const W = 400;
  const G = 70;
  let d = '';
  const rect = (x: number, y: number, w: number, h: number) => {
    d += `M${x} ${y}h${w}v${h}h${-w}Z`;
  };
  const dome = (cx: number, r: number, base: number) => {
    rect(cx - r, base, 2 * r, G - base);
    d +=
      `M${cx - r} ${base}C${cx - r} ${base - r * 1.25} ${cx - r * 0.2} ${base - r * 1.1} ${cx} ${base - r * 1.55}` +
      `C${cx + r * 0.2} ${base - r * 1.1} ${cx + r} ${base - r * 1.25} ${cx + r} ${base}Z`;
    rect(cx - 0.6, base - r * 1.55 - 7, 1.2, 7);
  };
  const minaret = (x: number, h: number) => {
    const top = G - h;
    rect(x - 3.2, top, 6.4, h);
    rect(x - 5, top + 12, 10, 2.2);
    d += `M${x - 3.2} ${top}L${x} ${top - 10}L${x + 3.2} ${top}Z`;
  };
  rect(0, G - 10, W, 10);
  rect(120, G - 24, 160, 24);
  rect(60, G - 16, 60, 16);
  rect(280, G - 16, 60, 16);
  dome(200, 30, G - 24);
  dome(150, 13, G - 24);
  dome(250, 13, G - 24);
  dome(88, 9, G - 16);
  dome(312, 9, G - 16);
  minaret(118, 60);
  minaret(282, 60);
  minaret(44, 40);
  minaret(356, 40);
  const windows = [
    [176, G - 16],
    [192, G - 16],
    [208, G - 16],
    [224, G - 16],
    [146, G - 14],
    [254, G - 14],
  ].map(([x, y]) => ({ x: x - 2.5, y, w: 5, h: 8 }));
  return { path: d, windows, width: W, height: G };
}

/**
 * Deterministic randomness, so a starfield is the same on every render and
 * does not reshuffle each time the screen draws.
 */
export function seededRandom(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/** Points on a circle: where the star sits on a ring at `fraction` of the way round, from the top, clockwise. */
export function pointOnRing(cx: number, cy: number, r: number, fraction: number): Point {
  const a = fraction * 2 * Math.PI - Math.PI / 2;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** A whole number in Arabic-Indic digits — the numerals printed in the mushaf. */
export function arabicDigits(n: number): string {
  return String(Math.trunc(n)).replace(/\d/g, (c) => ARABIC_DIGITS[Number(c)]);
}
