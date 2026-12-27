import {
  PaintStyle,
  Skia,
  TextAlign,
  TextDirection,
  TileMode,
  type SkCanvas,
  type SkParagraph,
  type SkPicture,
  type SkTextFontFeatures,
  type SkTypefaceFontProvider,
} from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';

import { arabicNumber } from '@/quran/text';

import { rememberWords, type WordBox } from './drawn';

import {
  AYAH_COUNT,
  GEOM,
  JUZ_ARABIC,
  LIVE_META,
  LIVE_PAGES,
  type LiveWord,
  linesOf,
  PAGE_SHAPE,
  PITCH,
  RUB,
  SURA_NAME,
  typeSizeFor,
} from './layout';
import type { Rule } from './rules';
import { coloured, lineRules, pageRules } from './tajweed';
import { COLOURED_DARK, TAJWEED_COLOURS } from './tajweedColours';

/**
 * One mushaf page drawn from text with Skia — Thabbit's mushaf, in the design
 * he picked in `design-preview/live-mushaf-preview.html` (2026-10-29): no
 * frame, a head with the surah and juz, emerald surah bands, gold markers, the
 * page number between rules. Light is black on white; dark is high gold on
 * black, and only ever because the reader chose it.
 *
 * Each word is its own Skia paragraph, so HarfBuzz shapes it whole and its box
 * is known for taps. Justifying is done by hand: the line's spare width goes
 * into the gaps between words (SkParagraph will not justify a one-line
 * paragraph). A line too long for its measure is set a little smaller, as the
 * preview does. The page is recorded once into an SkPicture, which is also
 * what the page curl will want to draw.
 *
 * `MushafPage.public.tsx` puts it on screen; this file only draws.
 */

export type LiveStyle = 'light' | 'dark';

export const PALETTE = {
  light: {
    paper: '#FFFFFF', ink: '#0E1A14', marker: '#BC8A30', gold: '#BC8A30', goldText: '#7E5B14',
    band: '#0A4A31', bandGold: '#F0C75E', mark: 'rgba(12, 90, 59, 0.16)', cover: '#F1F7F2',
  },
  // Gold text, so the markers take the other ink to stand out from it.
  dark: {
    paper: '#000000', ink: '#FFD966', marker: '#E8EDE9', gold: '#D9AF55', goldText: '#F0C75E',
    band: '#0D3D2A', bandGold: '#F0C75E', mark: 'rgba(31, 191, 119, 0.26)', cover: '#13241B',
  },
} as const;

const FONT_FILES = {
  Madina: require('../../../assets/fonts/madina.otf'),
  Amiri: require('../../../assets/fonts/Amiri-Regular.ttf'),
};

/**
 * One font provider for every page. Skia's own `useFonts` loads its files per
 * component, and the reader keeps up to six pages mounted — six copies of a
 * 2.6 MB font. This loads them once, the first time any page asks.
 */
let fonts: SkTypefaceFontProvider | null = null;
let loading: Promise<SkTypefaceFontProvider> | null = null;
function loadFonts(): Promise<SkTypefaceFontProvider> {
  loading ??= Promise.all(
    Object.entries(FONT_FILES).map(async ([family, mod]) => {
      const data = await Skia.Data.fromURI(Image.resolveAssetSource(mod).uri);
      const face = Skia.Typeface.MakeFreeTypeFaceFromData(data);
      if (!face) throw new Error(`Could not read the ${family} font`);
      return [family, face] as const;
    }),
  ).then((faces) => {
    const p = Skia.TypefaceFontProvider.Make();
    for (const [family, face] of faces) p.registerFont(face, family);
    fonts = p;
    return p;
  });
  return loading;
}

export function useLiveFonts(): SkTypefaceFontProvider | null {
  const [p, setP] = useState(fonts);
  useEffect(() => {
    if (p) return;
    let live = true;
    void loadFonts().then((f) => live && setP(f));
    return () => {
      live = false;
    };
  }, [p]);
  return p;
}


/** `thin`: at the font's own weight, for what is ornament rather than text. */
type Run = { text: string; color: string; thin?: boolean };

/**
 * The page is drawn bold, the surah, juz and page number with it: the Madina font has one weight, and its
 * strokes were too thin to read on a phone (his report, 2026-12-27). Skia
 * thickens the strokes itself when asked for a weight the font lacks. The
 * widths of the words do not change, so neither do the lines or the taps.
 */
const BOLD = { weight: 700 };

/** An ayah's number inside its ring, by how many digits: size, how far up (both in em), and squeeze. */
const NUMBER = [[0, 0, 1], [0.74, 0.17, 1], [0.62, 0.18, 1], [0.58, 0.17, 0.8]] as const;
const RING = '\u06DD';
const SAJDAH = '\u06E9';

function para(
  fonts: SkTypefaceFontProvider,
  runs: Run[],
  size: number,
  family = 'Madina',
  features?: SkTextFontFeatures[],
): SkParagraph {
  const b = Skia.ParagraphBuilder.Make(
    { textAlign: TextAlign.Left, textDirection: TextDirection.RTL, maxLines: 1 },
    fonts,
  );
  for (const r of runs) {
    // Only when there are some: Skia's native side checks that the key exists and
    // then reads it as an object, so `fontFeatures: undefined` throws. That closed
    // the public app the moment the reader opened (seen on his phone, 2026-11-03).
    b.pushStyle({
      fontFamilies: [family],
      fontSize: size,
      color: Skia.Color(r.color),
      ...(r.thin ? null : { fontStyle: BOLD }),
      ...(features ? { fontFeatures: features } : null),
    });
    b.addText(r.text);
    b.pop();
  }
  const p = b.build();
  p.layout(100000);
  // Laid out again at its own width, so it starts at x = 0 whatever the direction.
  p.layout(Math.ceil(p.getMaxIntrinsicWidth()) + 1);
  return p;
}

const widthOf = (p: SkParagraph) => p.getMaxIntrinsicWidth();

/** Paints `p` with its baseline at `baseline`. */
function paintAt(c: SkCanvas, p: SkParagraph, x: number, baseline: number, sx = 1) {
  const m = p.getLineMetrics()[0];
  const y = baseline - (m ? m.baseline : 0);
  if (sx === 1) {
    p.paint(c, x, y);
    return;
  }
  c.save();
  c.translate(x, y);
  c.scale(sx, 1);
  p.paint(c, 0, 0);
  c.restore();
}

/** Where a line box of height `h` at `top` puts its baseline, as CSS half-leading does. */
function baselineIn(p: SkParagraph, top: number, h: number) {
  const m = p.getLineMetrics()[0];
  if (!m) return top + h / 2;
  const a = Math.abs(m.ascent);
  const d = Math.abs(m.descent);
  return top + h / 2 + (a - d) / 2;
}

function strokePaint(color: string, width: number, opacity = 1) {
  const p = Skia.Paint();
  p.setColor(Skia.Color(color));
  p.setAlphaf(opacity);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setAntiAlias(true);
  return p;
}

function fillPaint(color: string) {
  const p = Skia.Paint();
  p.setColor(Skia.Color(color));
  p.setAntiAlias(true);
  return p;
}

/**
 * Draws page `pi` (0-based) into `c` at W × H. `widen` > 1 is a sideways leaf
 * wider than the page's shape: the text lines are widened by one factor (at
 * most `widen`) and nothing else is, so the furniture keeps its true shape.
 */
export function drawLivePage(
  c: SkCanvas,
  fonts: SkTypefaceFontProvider,
  pi: number,
  W: number,
  H: number,
  style: LiveStyle,
  widen = 1,
  tajweed = false,
): WordBox[] {
  const k = tajweed && style === 'dark' ? { ...PALETTE.dark, ...COLOURED_DARK } : PALETTE[style];
  const colour = (r: Rule | null) => (r ? TAJWEED_COLOURS[style][r] : k.ink);
  const rules = tajweed ? pageRules(pi) : null;
  // The type is as large as the page's width allows. A page taller than its own
  // shape (`fillScreen`) spreads its head, lines and foot by `u`, so where the
  // lines fall, as shares of the height, is the same at any shape (`linesOf`).
  const u = typeSizeFor(H);
  const fs = typeSizeFor(Math.min(H, W / PAGE_SHAPE));
  const LH = PITCH * u;
  const side = GEOM.side * fs;
  const measure = W - 2 * side;
  const top = GEOM.pad * u;
  const meta = LIVE_META[pi];
  const lines = LIVE_PAGES[pi];
  const boxes: WordBox[] = [];

  // ── Head: the surah in a cartouche on the right, the juz on the left, a rule between.
  const headMid = top + (GEOM.head * u) / 2;
  const cartSize = 0.8 * fs;
  const cart = (text: string, right: boolean) => {
    const p = para(fonts, [{ text, color: k.goldText }], cartSize, 'Amiri');
    const w = widthOf(p) + 2 * 0.65 * cartSize;
    const h = 1.5 * cartSize;
    const x = right ? W - side - w : side;
    const r = Skia.RRectXY(Skia.XYWHRect(x, headMid - h / 2, w, h), 0.6 * fs, 0.6 * fs);
    c.drawRRect(r, strokePaint(k.gold, 0.05 * fs));
    paintAt(c, p, x + 0.65 * cartSize, baselineIn(p, headMid - h / 2, h));
    return { x, w };
  };
  const sura = cart(SURA_NAME[meta.first.s], true);
  const juz = cart('الجزء ' + JUZ_ARABIC[meta.juz - 1], false);
  const gap = 0.4 * fs;
  c.drawLine(juz.x + juz.w + gap, headMid, sura.x - gap, headMid, strokePaint(k.gold, 0.035 * fs, 0.6));

  // ── The lines. The opening pair has fewer than 15 and sits in the middle.
  const linesTop = top + GEOM.head * u;
  const firstTop = linesOf(pi).top * H;
  const space = (size: number, features?: SkTextFontFeatures[]) =>
    widthOf(para(fonts, [{ text: 'ب ب', color: k.ink }], size, 'Madina', features)) -
    2 * widthOf(para(fonts, [{ text: 'ب', color: k.ink }], size, 'Madina', features));

  const wordRuns = (w: LiveWord, r = rules?.get(w)): Run[] => {
    // Its number is set over it, larger and in the text's ink.
    if (w.marker) return [{ text: RING, color: k.marker, thin: true }];
    if (w.w.endsWith(SAJDAH)) return [...wordRuns({ ...w, w: w.w.slice(0, -1) }, rules?.get(w)), { text: SAJDAH, color: k.gold }];
    if (r) {
      const n = w.w.startsWith(RUB) ? [...RUB].length : 0;
      const runs = coloured([...w.w].slice(n).join(''), r.slice(n), colour);
      return n ? [{ text: RUB, color: k.gold, thin: true }, ...runs] : runs;
    }
    if (w.w.startsWith(RUB)) return [{ text: RUB, color: k.gold, thin: true }, { text: w.w.slice(RUB.length), color: k.ink }];
    return [{ text: w.w, color: k.ink }];
  };

  // First pass: shape every justified line at full size, so sideways can find
  // the one widening factor that fits them all.
  const sp = space(fs);
  const shaped = lines.map((l) => {
    if (l.type !== 'text' || l.bism) return null;
    const paras = l.words.map((w) => para(fonts, wordRuns(w), fs));
    const sum = paras.reduce((n, p) => n + widthOf(p), 0);
    return { paras, sum, nat: sum + (paras.length - 1) * sp, lw: measure * l.ratio };
  });
  let sx = 1;
  if (widen > 1) {
    const fits = shaped.filter((s) => s !== null).map((s) => s.lw / s.nat);
    sx = Math.min(widen, ...fits) * 0.997;
  }

  /** The top of the line that holds a sajdah, if the page has one. */
  let sajdah: number | null = null;
  lines.forEach((l, li) => {
    const lw = measure * l.ratio;
    const x0 = side + (measure - lw) / 2;
    const y0 = firstTop + li * LH;

    if (l.type === 'sura') {
      const t = y0 + 0.11 * LH;
      const h = 0.78 * LH;
      const r = 0.32 * fs;
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(x0, t, lw, h), r, r), fillPaint(k.band));
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(x0, t, lw, h), r, r), strokePaint(k.gold, 0.055 * fs));
      const i = 0.1075 * fs;
      c.drawRRect(
        Skia.RRectXY(Skia.XYWHRect(x0 + i, t + i, lw - 2 * i, h - 2 * i), r - i, r - i),
        strokePaint(k.gold, 0.035 * fs),
      );
      const name = para(fonts, [{ text: l.line, color: k.bandGold }], 0.84 * fs);
      paintAt(c, name, x0 + (lw - widthOf(name)) / 2, baselineIn(name, t, h) - 0.1 * fs);
      const count = para(fonts, [{ text: 'آياتها ' + arabicNumber(AYAH_COUNT[l.s]), color: k.bandGold }], 0.4 * fs, 'Amiri');
      paintAt(c, count, x0 + 0.22 * fs + 0.2 * fs, baselineIn(count, t, h));
      return;
    }

    if (l.type === 'bism') {
      const p = para(fonts, tajweed ? coloured(l.line, lineRules(l.line), colour) : [{ text: l.line, color: k.ink }], fs, 'Madina', [
        { name: l.opening ? 'bism' : 'basm', value: 1 },
      ]);
      paintAt(c, p, x0 + (lw - widthOf(p)) / 2, baselineIn(p, y0, LH) - 0.2 * fs);
      return;
    }

    const words = l.words;
    let paras: SkParagraph[];
    let gapW: number;
    let lineSx = 1;
    if (l.bism) {
      // Pages 1–2, line 2: the opening bismillah, set centred with its own forms.
      const f = [{ name: 'bism', value: 1 }];
      paras = words.map((w) => para(fonts, wordRuns(w), fs, 'Madina', f));
      gapW = space(fs, f);
    } else {
      const s = shaped[li]!;
      paras = s.paras;
      lineSx = sx;
      if (sx === 1 && s.nat > lw) {
        const shrink = (lw / s.nat) * 0.995;
        paras = words.map((w) => para(fonts, wordRuns(w), fs * shrink));
      }
      const sum = paras.reduce((n, p) => n + widthOf(p), 0);
      gapW = paras.length > 1 ? (lw / lineSx - sum) / (paras.length - 1) : 0;
    }
    const total = paras.reduce((n, p) => n + widthOf(p), 0) + gapW * (paras.length - 1);
    // Right to left from the line's right edge; the bismillah line is centred.
    let x = l.bism ? x0 + (lw + total * lineSx) / 2 : x0 + lw;
    const baseline = baselineIn(paras[0], y0, LH) - (l.bism ? 0.2 * fs : 0);
    paras.forEach((p, i) => {
      const w = widthOf(p) * lineSx;
      x -= w;
      paintAt(c, p, x, baseline, lineSx);
      const wd = words[i];
      if (wd.marker) {
        const digits = arabicNumber(wd.a);
        const [size, up, squeeze] = NUMBER[digits.length];
        const n = para(fonts, [{ text: digits, color: k.ink }], size * fs, 'Amiri');
        const nsx = lineSx * squeeze;
        paintAt(c, n, x + (w - widthOf(n) * nsx) / 2, baseline - up * fs, nsx);
      } else if (wd.w.endsWith(SAJDAH)) {
        sajdah = y0;
      }
      boxes.push({ key: `${wd.s}:${wd.a}`, word: `${wd.s}:${wd.a}:${wd.n}`, x, y: y0, w, h: LH });
      x -= gapW * lineSx;
    });
  });

  // ── A sajdah: a notched gold tab on the page's outer edge, beside its line.
  if (sajdah !== null) {
    const right = pi % 2 === 0;
    const edge = right ? W : 0;
    const inner = edge + (right ? -1 : 1) * 0.42 * fs;
    const notch = edge + (right ? -1 : 1) * 0.19 * fs;
    const t = sajdah + 0.14 * LH;
    const b = sajdah + 0.86 * LH;
    const tab = Skia.Path.MakeFromSVGString(`M${edge} ${t}L${inner} ${t}L${notch} ${(t + b) / 2}L${inner} ${b}L${edge} ${b}Z`);
    if (tab) c.drawPath(tab, fillPaint(k.gold));
  }

  // ── Foot: the page number between two rules that fade outwards.
  const footMid = linesTop + 15 * LH + (GEOM.foot * u) / 2;
  const num = para(fonts, [{ text: arabicNumber(pi + 1), color: k.goldText }], 0.9 * fs, 'Amiri');
  const nw = widthOf(num);
  paintAt(c, num, W / 2 - nw / 2, baselineIn(num, footMid - 0.45 * fs, 0.9 * fs));
  const fadeW = 0.26 * measure;
  const fgap = 0.45 * fs;
  const th = 0.04 * fs;
  const fade = (from: number, to: number) => {
    const p = Skia.Paint();
    p.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: from, y: footMid },
        { x: to, y: footMid },
        [Skia.Color(k.gold), Skia.Color('transparent')],
        null,
        TileMode.Clamp,
      ),
    );
    c.drawRect(Skia.XYWHRect(Math.min(from, to), footMid - th / 2, fadeW, th), p);
  };
  fade(W / 2 - nw / 2 - fgap, W / 2 - nw / 2 - fgap - fadeW);
  fade(W / 2 + nw / 2 + fgap, W / 2 + nw / 2 + fgap + fadeW);

  return boxes;
}

/**
 * How far a sideways leaf may widen the letters. The leaf always fills its half
 * of the screen (his word, 2026-12-24: "should be full on screen"); past this
 * the rest of the width goes between the words, not into their shapes.
 */
export const MAX_WIDEN = 1.5;

/**
 * Where a page sits in a box of `W` × `H`: across all of it. Until 2026-12-24 a
 * sideways leaf stopped at 1.3× with an animated sky down the outer side, one
 * per mounted leaf. On his phone that kept the UI thread 90% busy (18% upright)
 * and the app stopped answering after the phone was turned. Nothing animated
 * belongs beside a page.
 */
export function leafFit(W: number, H: number) {
  const natural = H * PAGE_SHAPE;
  return { widen: Math.min(W / natural, MAX_WIDEN) };
}

/**
 * Records a page into a box of `W` × `H` once, filling it ({@link leafFit}). The
 * picture is what the page shows and what the curl turns; the boxes are in the
 * box's coordinates.
 */
export function recordLivePage(
  fonts: SkTypefaceFontProvider,
  page: number,
  W: number,
  H: number,
  style: LiveStyle,
  tajweed: boolean,
): { picture: SkPicture; boxes: WordBox[] } {
  const fit = leafFit(W, H);
  const rec = Skia.PictureRecorder();
  const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, W, H));
  const boxes = drawLivePage(canvas, fonts, page - 1, W, H, style, fit.widen, tajweed);
  return { picture: rec.finishRecordingAsPicture(), boxes };
}

/**
 * Recent pages, recorded once and shared: the page on screen and the curl that
 * turns it ask for the same picture, and the reader keeps neighbours mounted.
 * Shaping a page is the costly part (tens of milliseconds), so it is not redone.
 */
const RECORDED = new Map<string, ReturnType<typeof recordLivePage>>();
export function livePageOf(
  fonts: SkTypefaceFontProvider,
  page: number,
  W: number,
  H: number,
  style: LiveStyle,
  tajweed: boolean,
): ReturnType<typeof recordLivePage> {
  const key = `${page}|${Math.round(W)}|${Math.round(H)}|${style}|${tajweed}`;
  let d = RECORDED.get(key);
  if (d) {
    RECORDED.delete(key);
  } else {
    d = recordLivePage(fonts, page, W, H, style, tajweed);
    rememberWords(page, d.boxes, W, H);
  }
  RECORDED.set(key, d);
  if (RECORDED.size > 12) RECORDED.delete(RECORDED.keys().next().value!);
  return d;
}
