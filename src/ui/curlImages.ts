import { Skia, type SkImage } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { PixelRatio } from 'react-native';

import { livePageOf, PALETTE, useLiveFonts, type LiveStyle } from '@/mushaf/live/LivePage';
import { useFeature } from '@/state/featurePrefs';
import { useTheme } from '@/theme';

/**
 * The curl's pictures for the public build: each drawn page, rendered once to
 * an image at the screen's density on its own paper. See `curlImages.ts`.
 */
const IMAGES = new Map<string, SkImage>();

function imageOf(fonts: Parameters<typeof livePageOf>[0], page: number, w: number, h: number, style: LiveStyle, tajweed: boolean) {
  const key = `${page}|${Math.round(w)}|${Math.round(h)}|${style}|${tajweed}`;
  const hit = IMAGES.get(key);
  if (hit) return hit;
  const scale = PixelRatio.get();
  const surface = Skia.Surface.MakeOffscreen(Math.round(w * scale), Math.round(h * scale));
  if (!surface) return null;
  const c = surface.getCanvas();
  c.drawColor(Skia.Color(PALETTE[style].paper));
  c.scale(scale, scale);
  c.drawPicture(livePageOf(fonts, page, w, h, style, tajweed).picture);
  surface.flush();
  const snap = surface.makeImageSnapshot();
  const image = snap.makeNonTextureImage() ?? snap;
  IMAGES.set(key, image);
  if (IMAGES.size > 8) IMAGES.delete(IMAGES.keys().next().value!);
  return image;
}

export function useLeafImages(
  pages: readonly (number | undefined)[],
  leafW: number,
  leafH: number,
): (SkImage | null)[] {
  const fonts = useLiveFonts();
  const style: LiveStyle = useTheme().dark ? 'dark' : 'light';
  const tajweed = useFeature('tajweed');
  const key = pages.join(',');
  return useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const p = pages[i];
        return fonts && p && leafW > 0 && leafH > 0 ? imageOf(fonts, p, leafW, leafH, style, tajweed) : null;
      }),
    // `key` stands for `pages`, whose array is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fonts, key, leafW, leafH, style, tajweed],
  );
}
