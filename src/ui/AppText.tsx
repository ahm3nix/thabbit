import { forwardRef, useContext } from 'react';
import { StyleSheet, Text as RNText, unstable_TextAncestorContext as TextAncestor, type TextProps, type TextStyle } from 'react-native';

import { useLang } from '@/state/langPrefs';
import { fonts, urduLeading, useTheme } from '@/theme';

/**
 * `Text`, but it knows what language the interface is in.
 *
 * **Why this exists instead of a style on each call site.** Urdu is set in
 * nastaliq (`fonts.urdu`), and nastaliq is not a font you can swap in
 * one-for-one: it slopes each word down to the left, so a line needs roughly
 * twice the leading that Latin or naskh does, and at the app's normal
 * line-heights the descenders of one line grow into the ascenders of the next.
 * There are 131 `<Text>` in this app across 27 files. Fixing a font *and* a
 * line-height at every one of them is a change nobody can review and one that
 * rots the first time a screen is added — so the knowledge lives here once and
 * every screen imports `Text` from this file rather than from `react-native`.
 *
 * **It only ever adds; it never overrides.** A caller's own `fontFamily` wins,
 * which is what keeps Qur'anic text in Amiri while the interface around it is
 * in nastaliq: `Arabic`, `nameStyle` and the mushaf all name their face
 * explicitly and are left alone. The same goes for a caller's `lineHeight` —
 * the reader's page furniture and the number pad size their own lines and mean
 * it.
 *
 * **In English and Arabic, only the dark theme changes anything**: its Latin
 * face is Sora. See `latinStyle`.
 */
export const Text = forwardRef<RNText, TextProps>(function AppText(props, ref) {
  const lang = useLang();
  const glass = useTheme().dark;
  const nested = useContext(TextAncestor);
  if (lang !== 'ur') {
    return <RNText ref={ref} {...props} style={glass ? latinStyle(props.style, nested, soraCannot(props.children)) : props.style} />;
  }
  return <RNText ref={ref} {...props} style={urduStyle(props.style)} />;
});

/**
 * Sora has no ḥ ṣ ḍ ṭ ẓ and no ʿ ʾ. Android would take just those letters from
 * another face, so "Ṣaḥīḥ" came out in two; a line holding any of them keeps
 * the phone's own face whole.
 */
const NOT_IN_SORA = /[\u02B0-\u036F\u1E00-\u1EFF]/;
function soraCannot(children: TextProps['children']): boolean {
  if (typeof children === 'string') return NOT_IN_SORA.test(children);
  return Array.isArray(children) && children.some((c) => typeof c === 'string' && NOT_IN_SORA.test(c));
}

/**
 * The dark theme's type (2026-12-22): Sora, big numbers light, everything else
 * regular or semi-bold, and no wide tracking or capitals. Android picks a face by
 * name, not by weight, so the weight becomes one of three families here. Sora
 * has no Arabic; Android draws those letters in its own face, as before.
 *
 * Text inside text that sets no weight or size is left alone: it takes both from
 * the line it sits in, and naming a face here would undo that line's.
 */
function latinStyle(style: TextProps['style'], nested: boolean, plain: boolean): TextProps['style'] {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const patch: TextStyle = {};
  const numbers = flat.fontFamily !== undefined && flat.fontFamily === fonts.mono;
  if (plain && flat.fontFamily === undefined) {
    patch.fontFamily = 'sans-serif';
    if (Number(flat.fontWeight) >= 600) patch.fontWeight = 'bold';
  } else if ((flat.fontFamily === undefined || numbers) && !(nested && flat.fontWeight === undefined)) {
    const weight = flat.fontWeight === 'bold' ? 700 : Number(flat.fontWeight) || 400;
    const size = typeof flat.fontSize === 'number' ? flat.fontSize : 14;
    patch.fontFamily = size >= 30 ? fonts.latinLight : weight >= 600 ? fonts.latinBold : fonts.latin;
    patch.fontWeight = 'normal';
    if (numbers) patch.fontVariant = ['tabular-nums'];
  }
  if (typeof flat.letterSpacing === 'number' && flat.letterSpacing !== 0) patch.letterSpacing = 0;
  if (flat.textTransform === 'uppercase') patch.textTransform = 'none';
  return [style, patch];
}

/**
 * The caller's style with nastaliq folded underneath it.
 *
 * `StyleSheet.flatten` first because a style prop is legitimately an array, a
 * registered id, or nothing, and the two questions below — did the caller pick
 * a face, did the caller pick a leading — cannot be asked of an array.
 */
function urduStyle(style: TextProps['style']): TextProps['style'] {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const patch: TextStyle = {};

  // Amiri, the mushaf face, or anything else the caller named explicitly stays
  // exactly as it was. Only text that never asked for a face becomes nastaliq.
  if (flat.fontFamily === undefined) {
    patch.fontFamily = flat.fontWeight === 'bold' || Number(flat.fontWeight) >= 600
      ? fonts.urduBold
      : fonts.urdu;
    // Nastaliq carries its own weight. Leaving the numeric weight on top of it
    // makes Android synthesise a bold *from the bold face*, which smears the
    // fine strokes the script is built out of.
    patch.fontWeight = 'normal';

    // Never less than nastaliq needs. This used to apply only when the caller
    // left the line-height open, on the theory that a caller who chose one
    // meant it — but every chosen line-height in the app was chosen for Latin.
    // `Body` sets fontSize + 7, and at that leading Android cut the tops and
    // tails off the letters: reported 2026-10-03 with screenshots of the
    // Language and Settings screens, words missing whole strokes. A taller
    // line is the only cost of raising it, and only in Urdu.
    //
    // Raised again on 2026-10-16, from 2.1× to the font's own 2.5×, with room
    // under the last line for the bowls of ی ں ن — see `urduLeading`. 2.1× was
    // still cutting them flat.
    const size = typeof flat.fontSize === 'number' ? flat.fontSize : 14;
    const need = urduLeading(size);
    if (flat.lineHeight === undefined || flat.lineHeight < need) patch.lineHeight = need;
    // Added to whatever padding the caller set, never in place of it.
    const own = (side: 'Top' | 'Bottom') =>
      Number(flat[`padding${side}`] ?? flat.paddingVertical ?? flat.padding ?? 0) || 0;
    patch.paddingTop = own('Top') + Math.round(size * 0.12);
    patch.paddingBottom = own('Bottom') + Math.round(size * 0.4);
  }

  // Tracking is meaningless in a joined script and actively breaks it: letters
  // that should connect are pushed apart. The eyebrow style sets it on labels
  // all over the app, so it is undone here rather than at each of them.
  if (flat.letterSpacing !== undefined) patch.letterSpacing = 0;
  if (flat.textTransform === 'uppercase') patch.textTransform = 'none';

  return [style, patch];
}
