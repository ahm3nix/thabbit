import { Canvas, Picture } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { PAGE_SHAPE } from '@/mushaf/live/layout';
import { leafFit, livePageOf, PALETTE, useLiveFonts } from '@/mushaf/live/LivePage';
import { useT } from '@/state/langPrefs';
import { useTheme } from '@/theme';
import { HeroSky } from '@/ui/HeroSky';

/**
 * The public build's mushaf page: DigitalKhatt's Madina mushaf drawn as text
 * (see `src/mushaf/live/LivePage.tsx`), standing in for the scanned page of
 * `MushafPage.tsx` with the same props, so the reader does not know which it
 * has. Bundled in its place by metro.config.js.
 *
 * Light or dark follows the app's theme — black on white, or high gold on
 * black — and only ever because the reader chose it.
 */

/** DigitalKhatt's page, 255 × 410. */
export const PAGE_ASPECT = PAGE_SHAPE;

/** There is no colour key to crop: the page is drawn, not scanned. */
export const TAJWID_KEY_CROP = 0;

export function pageAspect(_crop: number): number {
  return PAGE_SHAPE;
}

export const DOUBLE_TAP_MS = 260;
const DOUBLE_TAP_SLOP = 40;

type Props = {
  page: number;
  /** Rendered size of the page image, already fitted by the caller. */
  boxW: number;
  boxH: number;
  onSingleTap: () => void;
  /**
   * A long press or a double tap, at a point given as fractions of the *full*
   * page (x of its width, y of its height, before any crop). Opens the ayah
   * there. Left out, the page answers a single tap at once; given, a single tap
   * waits {@link DOUBLE_TAP_MS} to see whether a second is coming.
   */
  onAyahPress?: (page: number, x: number, y: number) => void;
  /**
   * Fraction of the *full* page height to cut off the bottom. 0 draws the whole
   * scan; {@link TAJWID_KEY_CROP} drops the colour key.
   */
  crop?: number;
  /**
   * Where to start covering the page, as a fraction of the *full* page height,
   * or null to leave it uncovered. For self-tasmee' — see `src/lib/tasmee.ts`.
   *
   * A fraction of the full height rather than of the visible box, so that the
   * line the cover sits on does not move when the tajwid key is cropped off.
   */
  cover?: number | null;
  /**
   * The line just uncovered, as a top/bottom pair of the same fractions, or
   * null for none.
   *
   * Drawn as a tint over that strip, and it is not decoration: "I slipped"
   * applies to the line you have *just* seen, and on a page of fifteen
   * near-identical lines there is nothing else on screen that says which one
   * that is. Without it the button is a guess about the app's bookkeeping.
   */
  focus?: { top: number; bottom: number } | null;
};

export function MushafPage({
  page,
  boxW,
  boxH,
  onSingleTap,
  onAyahPress,
  cover = null,
  focus = null,
}: Props) {
  const t = useTheme();
  const tr = useT();
  const fonts = useLiveFonts();
  const style = t.dark ? 'dark' : 'light';
  const k = PALETTE[style];

  const drawn = useMemo(() => {
    if (!fonts || boxW <= 0 || boxH <= 0) return null;
    return livePageOf(fonts, page, boxW, boxH, style);
  }, [fonts, page, boxW, boxH, style]);

  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const pendingTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pendingTap.current) clearTimeout(pendingTap.current);
  }, []);

  // As MushafPage.tsx: a double tap is told from a single one by waiting for
  // the second, and only when the ayah gesture is on.
  const onPress = (e: GestureResponderEvent) => {
    if (!onAyahPress) return onSingleTap();
    const { locationX: x, locationY: y } = e.nativeEvent;
    const now = Date.now();
    const prev = lastTap.current;
    if (prev && now - prev.at < DOUBLE_TAP_MS && Math.hypot(x - prev.x, y - prev.y) < DOUBLE_TAP_SLOP) {
      if (pendingTap.current) clearTimeout(pendingTap.current);
      pendingTap.current = null;
      lastTap.current = null;
      onAyahPress(page, x / boxW, y / boxH);
      return;
    }
    lastTap.current = { at: now, x, y };
    if (pendingTap.current) clearTimeout(pendingTap.current);
    pendingTap.current = setTimeout(() => {
      pendingTap.current = null;
      onSingleTap();
    }, DOUBLE_TAP_MS);
  };
  const onLongPress = (e: GestureResponderEvent) =>
    onAyahPress?.(page, e.nativeEvent.locationX / boxW, e.nativeEvent.locationY / boxH);

  // A sideways leaf wider than the page: the outer side is the app's own sky.
  const fit = leafFit(page, boxW, boxH);
  const outer = boxW - fit.w;

  return (
    <View style={[{ width: boxW, height: boxH, backgroundColor: k.paper }, styles.clip]}>
      {outer >= 8 ? (
        <View pointerEvents="none" style={[styles.side, { width: outer }, fit.x > 0 ? { left: 0 } : { right: 0 }]}>
          <HeroSky scenery>
            <View />
          </HeroSky>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('read.pageA11y', { page })}
        onPress={onPress}
        onLongPress={onAyahPress ? onLongPress : undefined}
        delayLongPress={400}
        style={StyleSheet.absoluteFill}>
        {drawn ? (
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
            <Picture picture={drawn.picture} />
          </Canvas>
        ) : null}
      </Pressable>

      {/* The line just uncovered, as on the scanned page. */}
      {focus ? (
        <View
          pointerEvents="none"
          style={[
            styles.focus,
            {
              left: fit.x,
              width: fit.w,
              top: focus.top * boxH,
              height: Math.max(0, (focus.bottom - focus.top) * boxH),
              backgroundColor: k.mark,
              borderColor: k.gold,
            },
          ]}
        />
      ) : null}

      {/* The tasmee' cover: a sheet of the page's own paper with a gold edge. */}
      {cover !== null ? (
        <View
          pointerEvents="none"
          style={[
            styles.cover,
            { left: fit.x, width: fit.w, top: cover * boxH, backgroundColor: k.cover, borderTopColor: k.gold },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  side: { position: 'absolute', top: 0, bottom: 0 },
  focus: {
    position: 'absolute',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cover: { position: 'absolute', bottom: 0, borderTopWidth: 2 },
});
