import { Canvas, Fill, ImageShader, Shader, Skia } from '@shopify/react-native-skia';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';

import { useLeafImages } from '@/ui/curlImages';
import { useTheme } from '@/theme';
import { SKSL } from '@/ui/pageCurlShader';

/**
 * The page turn, as a sheet of paper curling over — asked for on 2026-10-28
 * with a video of a mushaf app doing it ("when page flip it get animation like
 * real quran feel"), and chosen over a flat turn in
 * `design-preview/flip-preview.html`, whose shader this is a port of.
 *
 * **The pager stays the source of truth.** This sits over the reader's
 * FlatList, which keeps every page-change behaviour it had (the saved place,
 * the dwell, the ranges): a drag here draws the curl from the bundled scans,
 * and a finished turn calls `onTurn`, which jumps the list without animation.
 * The overlay holds the finished picture for two frames while the list catches
 * up, so the swap underneath is never seen.
 *
 * It is a picture of the pages, not the pages: no cover, no highlight, no
 * pinch. So the reader turns it off (`enabled`) while reciting — the curl would
 * show the lines the cover hides — while zoomed, and when the page is taller
 * than the screen, and the FlatList's own swipe takes over.
 */

/**
 * Compiled once. A shader the phone's Skia refuses throws here, at import, and
 * took the whole reader down with it; now it leaves the curl off and the
 * reader's own swipe in charge (`CURL_SUPPORTED`).
 */
const EFFECT = (() => {
  try {
    return Skia.RuntimeEffect.Make(SKSL);
  } catch {
    return null;
  }
})();

/** Whether the curl can be drawn at all — the reader keeps its swipe when not. */
export const CURL_SUPPORTED = EFFECT !== null;

/** Width of the line between two pages. Narrower than any gutter, so it never touches the text. */
export const SPINE_W = 1.5;

/** The leaves a turn draws: right then left, as `pagesInSlotOf` lists a spread. */
export type CurlPages = { cur: number[]; next: number[] | null; prev: number[] | null };

export function PageCurl({
  enabled,
  dual,
  pages,
  leafW,
  leafH,
  crop,
  gutter,
  ground,
  spine,
  onTurn,
  children,
}: {
  enabled: boolean;
  dual: boolean;
  pages: CurlPages;
  /** One page's drawn width and visible height. */
  leafW: number;
  leafH: number;
  /** The share of the scan cut off the foot — the tajwid key. See `pageAspect`. */
  crop: number;
  gutter: number;
  /** The reader's ground, which shows in the gutter and around the pages. */
  ground: string;
  /** The line down a spread's gutter, or null for none. */
  spine: string | null;
  /** A turn that finished: 1 forward, -1 back. */
  onTurn: (dir: 1 | -1) => void;
  children: ReactNode;
}) {
  const dark = useTheme().dark;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [showing, setShowing] = useState(false);
  // Which way the turn on screen goes, so the right neighbours are bound.
  const [turnDir, setTurnDir] = useState<1 | -1>(1);
  const p = useSharedValue(0);
  const dir = useSharedValue(1);
  const tilt = useSharedValue(0);

  // Every leaf a turn either way can need, decoded ahead so a drag starts at
  // once. Six in a spread, three on one page; the rest stay empty.
  const want = enabled
    ? [...pages.cur, ...(pages.next ?? []), ...(pages.prev ?? [])]
    : [];
  const imgs = useLeafImages(want, leafW, leafH);
  const image = (page: number | undefined) => (page === undefined ? null : imgs[want.indexOf(page)] ?? null);

  const other = turnDir > 0 ? pages.next : pages.prev;
  // Single: the leaf is this page going forward, the previous one coming back.
  const leafImgs = dual
    ? [image(pages.cur[0]), image(pages.cur[1]), image(other?.[0]), image(other?.[1])]
    : turnDir > 0
      ? [null, image(pages.cur[0]), null, image(other?.[0])]
      : [null, image(other?.[0]), null, image(pages.cur[0])];
  const ready = (d: 1 | -1) => {
    const o = d > 0 ? pages.next : pages.prev;
    if (!o) return false;
    return [...pages.cur, ...o].every((n) => image(n));
  };
  const fallback = leafImgs.find((i) => i) ?? null;

  const spreadW = dual ? leafW * 2 + gutter : leafW;
  // Where the list's cell centres the spread.
  const origin = [(size.w - spreadW) / 2, (size.h - leafH) / 2];
  const g = dual ? gutter / 2 / leafW : 0;
  const gc = Skia.Color(ground);
  const groundRgb = [gc[0], gc[1], gc[2]];
  const sc = Skia.Color(spine ?? ground);
  const spineRgb = [sc[0], sc[1], sc[2]];
  const spineW = dual && spine ? SPINE_W : 0;
  // The back of the turning leaf: paper by day, gold at night, where white flashed
  // across a black page (2026-11-03).
  const pc = Skia.Color(dark ? '#D9AF55' : '#F6F4EC');
  const paperRgb = [pc[0], pc[1], pc[2]];

  const uniforms = useDerivedValue(() => {
    const q = !dual && dir.value < 0 ? 1 - p.value : p.value;
    const r = 0.22 * Math.sin(Math.PI * Math.min(1, q));
    return {
      origin,
      leaf: [leafW, leafH],
      g,
      // The turned-over edge sits under the finger.
      c: (1 + g) * (1 - q) - (Math.PI * r) / 2,
      r,
      dir: dual ? dir.value : 1,
      tilt: tilt.value,
      single: dual ? 0 : 1,
      ground: groundRgb,
      paper: paperRgb,
      spineRgb,
      spineW,
    };
  });

  const start = useCallback((d: 1 | -1) => {
    setTurnDir(d);
    setShowing(true);
  }, []);
  const finish = useCallback(
    (d: 1 | -1) => {
      onTurn(d);
      // Two frames for the list to jump underneath before the picture goes.
      requestAnimationFrame(() => requestAnimationFrame(() => setShowing(false)));
    },
    [onTurn],
  );
  const cancel = useCallback(() => setShowing(false), []);

  const canFwd = ready(1);
  const canBack = ready(-1);
  const width = size.w;
  const pan = Gesture.Pan()
    .enabled(enabled && CURL_SUPPORTED && leafW > 0)
    .maxPointers(1)
    .activeOffsetX([-14, 14])
    .failOffsetY([-24, 24])
    .onStart(() => {
      // Undecided until the finger has moved: the start event reports a
      // translation of 0, so reading the direction there made every turn a
      // turn back (2026-10-28: "page turning only backward not forward").
      dir.value = 0;
      p.value = 0;
      tilt.value = 0;
    })
    .onUpdate((e) => {
      if (dir.value === 0) {
        if (e.translationX === 0) return;
        // The way the finger moves says which way — right is forward, as the
        // swipe always was. Forward lifts the left leaf, back the right one.
        const first: 1 | -1 = e.translationX > 0 ? 1 : -1;
        dir.value = first;
        runOnJS(start)(first);
      }
      const d = dir.value;
      if (d > 0 ? !canFwd : !canBack) return;
      const span = dual ? width : width * 1.6;
      p.value = Math.max(0, Math.min(1, (e.translationX * d) / span));
      tilt.value = Math.max(-0.35, Math.min(0.35, (e.translationY / Math.max(1, leafH)) * 0.9));
    })
    .onEnd((e) => {
      if (dir.value === 0) return;
      const d = dir.value as 1 | -1;
      if (d > 0 ? !canFwd : !canBack) {
        // The pictures were not decoded yet, or there is no page that way: turn
        // plainly rather than not at all.
        if (Math.abs(e.translationX) > 40 && (d > 0 ? pages.next : pages.prev)) runOnJS(onTurn)(d);
        runOnJS(cancel)();
        return;
      }
      const fling = e.velocityX * d > 600;
      if (p.value > 0.35 || fling) {
        p.value = withTiming(1, { duration: 520 * (1 - p.value) + 120 }, (done) => {
          if (done) runOnJS(finish)(d);
        });
      } else {
        p.value = withTiming(0, { duration: 260 }, (done) => {
          if (done) runOnJS(cancel)();
        });
      }
    });

  const imgRect = { x: 0, y: 0, width: leafW, height: leafH / (1 - crop) };
  return (
    <GestureDetector gesture={pan}>
      <View style={styles.fill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {children}
        {showing && EFFECT && fallback ? (
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
            <Fill>
              <Shader source={EFFECT} uniforms={uniforms}>
                {leafImgs.map((img, i) => (
                  // Every slot needs an image; an unused one is never sampled.
                  <ImageShader key={i} image={img ?? fallback} fit="fill" rect={imgRect} />
                ))}
              </Shader>
            </Fill>
          </Canvas>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
