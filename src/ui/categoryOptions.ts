import { type Ionicons } from '@expo/vector-icons';

export type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Colours offered when creating a category.
 *
 * Jewel tones — the palette of tilework and illumination — rather than the
 * muted earths this list used to hold, which were picked for a cream page and
 * disappeared against the near-black ground the app now uses.
 *
 * Each has to work as a **tile fill in both themes at once**, which is a much
 * narrower band than either theme alone: bright enough to read on porcelain,
 * dark enough to read on near-black. `strengthRamp.test.ts` measures that, along
 * with each colour's distance from an empty tile and from the others.
 *
 * **Three of them moved once a chip's label started choosing its own ink.**
 * Violet, rose and moss sat at the luminance where *neither* black nor white
 * reaches 4.5:1 — a dead zone about the middle of the range — so a selected
 * chip in those colours could not be labelled legibly whatever ink it used.
 * Each was pushed off centre by the smallest step that clears the bar, keeping
 * its hue. A category created before this keeps the colour it was made with,
 * and `readableInkOn` still gives it the better of the two inks.
 *
 * They are deliberately *not* required to stay distinct under simulated colour
 * blindness. Twelve colours cannot be — deuteranopia collapses the red-green
 * axis and twelve hues become about six — and they do not need to be: a
 * category's colour never appears without its name beside it. The one place
 * colour carries meaning alone is the wall, and the wall shows one category at a
 * time.
 */
export const COLOR_CHOICES = [
  '#15A96E', // emerald
  '#2C8F82', // jade
  '#1F9FC4', // teal
  '#3C74D4', // lapis
  '#6A5AB8', // indigo
  '#9450D2', // violet
  '#A34B8C', // plum
  '#C93F66', // rose
  '#D65A32', // ember
  '#C9922B', // amber
  '#8D9B2E', // olive
  '#457F3F', // moss
] as const;

/**
 * Icons for the kinds of revision a hafiz actually distinguishes: new lesson,
 * recent, rotation, a full round, night revision, in salah, with an ustadh.
 */
export const ICON_CHOICES: IconName[] = [
  'sparkles-outline',
  'repeat-outline',
  'infinite-outline',
  'sync-outline',
  'book-outline',
  'bookmark-outline',
  'layers-outline',
  'moon-outline',
  'sunny-outline',
  'star-outline',
  'flame-outline',
  'leaf-outline',
  'time-outline',
  'walk-outline',
  'people-outline',
  'school-outline',
];

export const DEFAULT_COLOR = COLOR_CHOICES[0];
export const DEFAULT_ICON: IconName = 'book-outline';
