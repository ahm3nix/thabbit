import { createContext, useContext } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { prefersDark, sectionDark, useReaderDark, useThemeMode } from '@/state/themePrefs';
import { useGender } from '@/state/genderPrefs';

/**
 * The app dresses as an **instrument**, not a document.
 *
 * It used to be a madrasa register: cream paper, ruled lines, a colour rule down
 * each entry. That was the right metaphor while the only way to record anything
 * was to write it down. Reading now records itself, so the app is a thing you
 * read *from* — brass and glass, not paper — and the palette follows.
 *
 * Islamic geometric ornament is already generative: girih is produced from a
 * grid by rule rather than drawn freehand. So the "futuristic" here is computed
 * precision — exact hairlines, an eight-fold logic, ornament that looks derived
 * rather than applied — and not neon over an arabesque texture.
 *
 * **The one rule that governs every colour choice below: gold is what is fixed,
 * green is what is yours.** Gold carries the Qur'an and the frame around it —
 * Arabic text, surah names, section rules, page numbers, the rosette. Green
 * carries the user's own work — covered pages, progress, streaks. Nothing is
 * gold merely because it wanted emphasis, which is the whole difference between
 * gold as a material and gold as decoration.
 */
export const palette = {
  /** Near-black, drained of light but still green — the same hue as `ink`. */
  void: '#07100C',
  mihrab: '#0D1A14',
  basalt: '#142218',
  mist: '#E8EDE9',
  haze: '#8AA096',
  darkLine: '#1E3328',

  /**
   * Day's ground: white settling into sage.
   *
   * It has been a neutral porcelain, a pale mint and a gilt; it is green now
   * because that is the pairing the user settled on — white and green — and
   * because green is already the app's own colour, the one that means *your
   * work*. The day ground being made of it is that rule read one step further.
   *
   * **It is deep on purpose.** The mint that came before this was rejected as
   * "super light", and it was: a ground you have to look for is a ground that
   * was not changed. This one lands on a sage you cannot miss, and everything
   * drawn on it was re-fitted to stay legible there rather than the green being
   * lightened until it stopped being green.
   */
  frost: '#EAF6EF',
  /**
   * Card white. Not quite `#FFFFFF`: a pure white rectangle on a coloured ground
   * reads as a hole punched in the page rather than a card lying on it —
   * reported on device, on the Sabaq and Sabqi cards, when the ground was gold.
   * A breath of green keeps it part of the same paper while staying white.
   */
  paper: '#FBFEFC',
  /** Inset and pressed states, and an unread page on the wall. */
  chalk: '#DCEAE1',
  ink: '#0E1A14',
  /**
   * Green-grey, deeper than the `#5A6B62` it started as. The ground it has to
   * be read against is no longer nearly white, and the bar is 4.5:1 against the
   * *sage* end of the mix, not the white end.
   */
  slate: '#455046',
  /** Hairline. `#D5DED8` all but vanished on the sage end of the ground. */
  lightLine: '#AFC6B6',

  /**
   * The ground is **mixed, not flat** — two more colours blended into the base
   * down the height of a screen. Day runs white → mint → sage; night runs
   * green-black → purple → blue.
   *
   * **The two themes are not the same journey, and that is deliberate.** Night
   * can travel the whole hue circle because everything on it is nearly black,
   * so a purple and a blue cost nothing in contrast. Day cannot: every ink on
   * it has to hold 4.5:1 against the *darkest* stop, which is a real budget and
   * a small one. So the day mix stays in one hue and spends its whole allowance
   * on getting deep, rather than travelling far and arriving pale.
   *
   * **These are pigments, not accents.** They never touch text, an icon or a
   * state, so the rule that gold is what is fixed and green is what is yours is
   * untouched.
   *
   * `strengthRamp.test.ts` holds every one of these stops to the bar.
   */
  sage: '#CDE9D9',
  moss: '#ADDCC1',
  aubergine: '#130D26',
  indigo: '#0A1130',

  /**
   * Leaf gold on night; antique brass by day, because bright gold on white
   * cannot be read.
   *
   * The brasses went a step deeper the day the light ground stopped being
   * nearly white — `#8A6A1F` only ever cleared 4.73:1 there, and any ground you
   * can actually see takes it under the bar. Deepening the ink rather than
   * lightening the ground is the trade that keeps the ground worth having, and
   * it is the whole reason the sage below can be as deep as it is.
   */
  gold: '#F0C75E',
  goldDeep: '#C9973A',
  brass: '#6A5013',
  brassDeep: '#4E3C0D',

  /** The live green — progress, and only progress. */
  emerald: '#1FBF77',
  /** Deepened with the brasses, to clear 4.5:1 on the sage end of the day mix. */
  pine: '#0C5A3B',

  emberDark: '#FF7A5C',
  /** Deepened with the brasses, and for the same reason. */
  emberLight: '#98341F',
} as const;

/**
 * The five-stop strength ramp the Mushaf Wall fades along, strongest first.
 * Kept as data so `srs.ts` can own the thresholds and the theme can own the
 * colours.
 *
 * The hue path is emerald → gold → ember, which is now the app's own palette
 * read as a gradient rather than a separate scheme. **Lightness carries the
 * signal**, descending on porcelain and ascending on the near-black, because
 * hue alone fails for the ~8% of men with red-green colour blindness and fails
 * completely in greyscale. Each ramp runs *away* from its own background, so the
 * weakest pages are always the highest-contrast tiles on screen and the eye
 * lands on what needs revision.
 *
 * These values are derived, not chosen: `strengthRamp.test.ts` measures
 * luminance monotonicity and OKLab distance under simulated protanopia,
 * deuteranopia and tritanopia. When the palette changed, the ramps were re-fitted
 * to pass those thresholds unchanged rather than the thresholds relaxed to fit.
 */
export const strengthRampLight = ['#86CBA6', '#87A45F', '#8A6A1F', '#8A3A12', '#6B1206'] as const;
export const strengthRampDark = ['#146B42', '#5E8F3E', '#D0A03C', '#FFA678', '#FFD8CD'] as const;

/**
 * Sequential ramps for the activity heatmap, none → busiest day.
 *
 * Single hue, strictly monotonic in relative luminance, so magnitude survives
 * greyscale and colour-vision deficiency. Separate from the strength ramp above
 * because the two encode different things: this is a magnitude ("how many
 * pages"), so it stays on one hue — the app's green, since a day's reading is
 * the user's own work.
 */
export const heatRampLight = ['#E9EEEA', '#C9E0D3', '#95C4AB', '#579A75', '#2A7351', '#10704A'] as const;
export const heatRampDark = ['#142218', '#17422C', '#1C6041', '#1FBF77', '#5FD79E', '#9BE8C3'] as const;

/**
 * Font families.
 *
 * **Arabic is the one that mattered.** With nothing bundled it fell to Geeza Pro
 * on iOS and Noto Naskh on Android — two different faces, neither chosen,
 * neither resembling the scanned mushaf pages they sit beside. Amiri is a Naskh
 * revival, and it ties the interface to the print.
 *
 * There is deliberately **no bundled Latin display face**. One was planned, and
 * dropped: the only builds available were a variable font, which Android
 * renders at a single unpredictable instance, and web-only woff2, which React
 * Native cannot load at all. Shipping either would have meant a typeface that
 * might silently not be the typeface. The display role instead uses the system
 * face with its own scale, weight and tracking — see `display` below — which is
 * a real treatment rather than a default, and cannot fail to load.
 *
 * `mono` is for readouts only — "11 / 604", "8 of 21" — where digits should line
 * up and read as instrument rather than sentence.
 */
export const fonts = {
  arabic: 'Amiri',
  arabicBold: 'Amiri-Bold',
  /**
   * Urdu, and a separate face from Arabic on purpose.
   *
   * Urdu is written in the same *script* as Arabic and in a different *hand*.
   * Amiri is naskh; Urdu is set in nastaliq, which slopes each word down to the
   * left and stacks its letters rather than sitting them on a line. Setting
   * Urdu in Amiri gives the right letters in the wrong hand — legible, and
   * wrong in the way blackletter English is wrong.
   *
   * The two never mix. Qur'anic text is Arabic and stays in Amiri whatever the
   * interface language is; this is for the app's own words when it is speaking
   * Urdu. `lineFor` below exists because nastaliq needs far more leading than
   * naskh, and a shared line-height would clip its descenders.
   */
  urdu: 'NotoNastaliqUrdu',
  urduBold: 'NotoNastaliqUrdu-Bold',
  /** The dark theme's Latin face (OFL), one file per weight. See `AppText`. */
  latinLight: 'Sora-Light',
  latin: 'Sora-Regular',
  latinBold: 'Sora-SemiBold',
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  /**
   * The title card's face, and the one place in the app set in a serif.
   *
   * **A platform face, not a bundled one, and that is the whole point.** The
   * card draws while `useFonts` is still loading Amiri, so anything bundled
   * would paint in a fallback and then reflow under the reader's eyes — the
   * same reason the credit line is not set in Amiri. These two always exist:
   * Didot is on every iPhone and is the high-contrast Didone that reads as
   * luxury; Android's `serif` resolves to Noto Serif, which is a moderate
   * transitional and the closest thing the platform guarantees.
   *
   * The two are not identical, and they are not meant to be. What carries the
   * treatment is the *setting* — light weight, wide tracking, caps, gold — and
   * that survives either face.
   */
  serif: Platform.select({ ios: 'Didot', android: 'serif', default: 'serif' }),
} as const;

/** The files `useFonts` loads at boot. Keys are the family names above. */
export const FONT_ASSETS = {
  Amiri: require('../assets/fonts/Amiri-Regular.ttf'),
  'Amiri-Bold': require('../assets/fonts/Amiri-Bold.ttf'),
  // Loaded for every user, not only Urdu ones. `useFonts` is one await at boot
  // and these two are ~250KB each; branching on the saved language would mean
  // the font arrives *after* the language does, which is the one ordering that
  // guarantees a visible reflow.
  NotoNastaliqUrdu: require('../assets/fonts/NotoNastaliqUrdu-Regular.ttf'),
  'NotoNastaliqUrdu-Bold': require('../assets/fonts/NotoNastaliqUrdu-Bold.ttf'),
  'Sora-Light': require('../assets/fonts/Sora-Light.ttf'),
  'Sora-Regular': require('../assets/fonts/Sora-Regular.ttf'),
  'Sora-SemiBold': require('../assets/fonts/Sora-SemiBold.ttf'),
};

/**
 * Extra leading a line needs, given the language it is set in.
 *
 * Nastaliq is drawn on a steep diagonal: a word begins high and ends low, so a
 * single line occupies roughly twice the vertical band that naskh or Latin
 * does. At the app's normal line-heights the descenders of one line collide
 * with the ascenders of the next and the text turns into a hedge. Every
 * multi-line string in an Urdu interface goes through this.
 */
export function lineFor(lang: string, size: number): number {
  return lang === 'ur' ? urduLeading(size) : size + 8;
}

/**
 * How tall a line of nastaliq has to be, and how much room the last line needs
 * underneath — **measured from the font, not found by eye.**
 *
 * Noto Nastaliq Urdu's own line box (hhea) is 1.904 em above the baseline and
 * 0.596 below: 2.5 em in all. Its glyphs reach further still — up to +1.98 em
 * (bold kaf strokes) and −1.52 em (stacked dots), and the bowls of ی ں ن sit
 * about 0.6 em down. React Native 0.86 sets a line-height the CSS way, taking
 * half the shortfall off the top of the first line and half off the bottom of
 * the last, and Android clips whatever falls outside the view.
 *
 * The app used 2.1×, which looked right and was not: on his Bukhari chapter
 * list (2026-10-16) every Urdu name was the same 54px tall whatever its words,
 * and the bowls of ی ں ن were sliced flat along the bottom. 2.5× gives the
 * whole line box back, and the padding gives the tails and the tallest strokes
 * somewhere to be drawn. Lines in the middle of a paragraph may overlap a
 * little — that is drawn, not clipped — so only the two ends need the room.
 *
 * `src/lib/__tests__/urduStyles.test.ts` fails if a style sets `fonts.urdu`
 * with a line-height of its own instead of coming through here.
 */
export function urduLeading(size: number): number {
  return Math.round(size * 2.5);
}

export function urduText(size: number) {
  return {
    fontFamily: fonts.urdu,
    fontSize: size,
    lineHeight: urduLeading(size),
    paddingTop: Math.round(size * 0.12),
    paddingBottom: Math.round(size * 0.4),
  } as const;
}

/**
 * The display treatment: tight tracking and heavy weight at the large sizes,
 * wide tracking and small caps-ish handling at the small ones. Applied to
 * numbers and headings, which is where the app's voice lives.
 */
export const display = {
  /** Big numbers — the streak, the day's pages, the date a range finishes. */
  figure: { fontWeight: '700' as const, letterSpacing: -1 },
  /** Section eyebrows and category names. */
  eyebrow: { fontWeight: '700' as const, letterSpacing: 1.6, textTransform: 'uppercase' as const },
};

export type Theme = {
  dark: boolean;
  bg: string;
  /** Second ground, mixed into `bg` halfway down. See `palette.blush`. */
  bgAlt: string;
  /** Third ground, at the far end of the mix. */
  bgEnd: string;
  surface: string;
  surfaceAlt: string;
  /** Headers, tab bars and sheets: things that sit over content, so nearly solid. */
  bar: string;
  /** The mark on a page known solid. The same gold in every section. */
  solid: string;
  text: string;
  textDim: string;
  line: string;
  /** The fixed things: Arabic, surah names, rules, the rosette. */
  gold: string;
  /** Gold at rule-and-border weight. */
  goldDeep: string;
  /** The user's own work: progress, covered pages, streaks. */
  leaf: string;
  amber: string;
  ember: string;
  /** Tile colour for a page with no review history. */
  tileEmpty: string;
  /** Tile border for a page with no review history. */
  tileEmptyLine: string;
  onLeaf: string;
  /** Ink for text sitting on a solid gold fill. */
  onGold: string;
  /** Wall strength ramp for this mode, strongest → weakest. */
  strengthRamp: readonly string[];
  /** Sequential ramp for this mode's heatmap, none → busiest. */
  heatRamp: readonly string[];
  /** A raised card's shadow, as a CSS `boxShadow`. Deeper at night, green-tinted by day. */
  shadow: string;
  /**
   * The Comet badge's arc and star (Library tiles, stat medals).
   *
   * `solid` draws the arc in one colour end to end; otherwise it fades in from
   * its tail, which reads as a comet at night and as a faint brown smudge on
   * the day's paper — reported 2026-10-16: "in light theme it's not solid
   * gold". By day it is a real gold now, not the brass the text uses: the
   * comet is ornament, not text, so it needs to read as gold rather than to
   * hold 4.5:1.
   */
  comet: { arc: string; star: string; solid: boolean };
  /** Soft halos for the few things that glow: the active tab, a met ring, the primary button. */
  glowGold: string;
  glowLeaf: string;
  /**
   * A faint pink painted into the ground, for women; null for everyone else.
   * The only thing the man/woman answer changes on screen — see `withWash`.
   */
  wash: string | null;
  /**
   * The header's own sky — the hero on Today, Tracking and Library.
   *
   * Settled in the browser preview on 2026-10-02: a **nebula** night by dark,
   * and **emerald** by light, which keeps the header deep green with gold on an
   * otherwise light app. The hero is always dark-ground, so it carries its own
   * inks rather than the page's.
   */
  sky: {
    kind: 'nebula' | 'emerald';
    top: string;
    mid: string;
    bottom: string;
    /** The masjid silhouette along the hero's foot. */
    skyline: string;
    text: string;
    textDim: string;
    gold: string;
    /** The chip and anything else that sits on the sky as a surface. */
    surface: string;
    leaf: string;
  };
};

/**
 * Daylight: white and green, the user's own choice after a gold one was tried
 * and dropped.
 *
 * The ground runs from a near-white down to a sage you cannot miss, and every
 * ink on it — both brasses, the dim text, the leaf, the ember, the hairline —
 * was deepened to stay at 4.5:1 against that sage rather than against the white
 * at the top. Deepening the ink is what buys the depth; the alternative was
 * lightening the green until it stopped being green, which is the note this
 * theme has already had twice.
 *
 * **The whole day side is one paper.** Cards, inset states and empty tiles all
 * carry a breath of the same green. A pure-white card on a coloured ground
 * reads as a hole cut in the page — seen on device — so what separates a card
 * from the ground is that it is *lighter*, not that it is a different colour.
 */
const light: Theme = {
  dark: false,
  bg: palette.frost,
  bgAlt: palette.sage,
  bgEnd: palette.moss,
  surface: palette.paper,
  surfaceAlt: palette.chalk,
  bar: palette.frost,
  solid: palette.brass,
  text: palette.ink,
  textDim: palette.slate,
  line: palette.lightLine,
  gold: palette.brass,
  goldDeep: palette.brassDeep,
  leaf: palette.pine,
  amber: palette.brass,
  ember: palette.emberLight,
  tileEmpty: palette.chalk,
  tileEmptyLine: palette.lightLine,
  onLeaf: '#FFFFFF',
  onGold: '#FFFFFF',
  strengthRamp: strengthRampLight,
  heatRamp: heatRampLight,
  shadow: '0px 8px 24px rgba(12, 90, 59, 0.12)',
  glowGold: 'rgba(106, 80, 19, 0.22)',
  glowLeaf: 'rgba(12, 90, 59, 0.25)',
  comet: { arc: palette.goldDeep, star: palette.goldDeep, solid: true },
  wash: null,
  sky: {
    kind: 'emerald',
    top: '#11865A',
    mid: '#0A5A3B',
    bottom: '#063A26',
    skyline: '#042A1B',
    text: '#F4FFF8',
    textDim: '#BFE3CF',
    gold: palette.gold,
    surface: '#0A4A31',
    leaf: '#5FD79E',
  },
};

/**
 * Night revision is the real use case — huffaz revise after isha — so this is
 * the first-class variant, not an inverted afterthought.
 *
 * The ground is not neutral black. A green-drained near-black gives the surfaces
 * somewhere to sit above, and keeps gold from smearing on OLED the way it does
 * over pure #000 during a scroll.
 */
const dark: Theme = {
  dark: true,
  bg: '#0A1712',
  bgAlt: '#10482F',
  bgEnd: '#3E3617',
  surface: '#1C2A23',
  surfaceAlt: '#22322A',
  bar: '#152B21',
  solid: palette.gold,
  text: '#F1F7F5',
  textDim: '#A6BAB4',
  line: '#33463D',
  gold: '#5FE3A1',
  goldDeep: '#5FE3A1',
  leaf: '#5FE3A1',
  amber: palette.gold,
  ember: '#FF9A94',
  tileEmpty: '#1C2A23',
  tileEmptyLine: '#33463D',
  onLeaf: '#08201A',
  onGold: '#08201A',
  strengthRamp: strengthRampDark,
  heatRamp: heatRampDark,
  shadow: '0px 8px 22px rgba(0, 0, 0, 0.18)',
  glowGold: 'transparent',
  glowLeaf: 'transparent',
  comet: { arc: palette.gold, star: palette.gold, solid: false },
  wash: null,
  sky: {
    kind: 'emerald',
    top: '#10482F',
    mid: '#0C2A1E',
    bottom: '#0A1712',
    skyline: '#07120D',
    text: '#F1F7F5',
    textDim: '#A6BAB4',
    gold: '#5FE3A1',
    surface: '#22322A',
    leaf: '#5FE3A1',
  },
};

/**
 * The dark theme is glass over still colour (2026-12-22, his pick of five:
 * "Emerald and gold"), and each section of it has one accent. Reading keeps the
 * gold, which is the Qur'an's colour here; the rest follow the preview,
 * `design-preview/glass-preview.html`.
 *
 * Both `gold` and `leaf` become the accent, so a screen written for the old
 * two-colour rule comes out in one colour without being rewritten. The day
 * theme does not take part: it is unchanged.
 */
export type Section = 'today' | 'read' | 'tracking' | 'dua';
export const SECTION_ACCENT: Record<Section, string> = {
  today: '#5FE3A1',
  read: palette.gold,
  tracking: '#A8DC7C',
  dua: '#F3B27A',
};

export function withSection(t: Theme, section: Section): Theme {
  if (!t.dark) return t;
  const a = SECTION_ACCENT[section];
  return { ...t, gold: a, goldDeep: a, leaf: a, sky: { ...t.sky, gold: a, leaf: a } };
}

/** Which section the component is drawn in. Set by the navigators. */
export const SectionContext = createContext<Section>('today');

/** The section a route belongs to, by the first part of its name. */
export function sectionOf(route: string): Section {
  const head = route.split('/')[0];
  if (head === 'read' || head === 'tafsir') return 'read';
  if (head === 'tracking' || head === 'settings' || head === 'log' || head === 'earlier') return 'tracking';
  if (['dua', 'hadith', 'subjects', 'favourites', 'favourite-hadith', 'search'].includes(head)) return 'dua';
  return 'today';
}

export const themes = { light, dark };

/**
 * The same theme with a wash of pink in its ground — what women see.
 *
 * Settled in the browser on 2026-10-09. The first version made the whole app
 * pink, and he turned it down: "its very high pink, just watermark like small
 * paint pink in background, not all pink". So every colour stays — gold is
 * still what is fixed and green still what is yours — and only the ground gets
 * three soft blooms of rose, strongest at the top corner.
 */
const WASH = 'rgba(236, 111, 166, 0.13)';
const WASH_DAY = 'rgba(236, 111, 166, 0.15)';
const washed = {
  light: { ...light, wash: WASH_DAY },
  dark: { ...dark, wash: WASH },
};

/** Built once: a theme made anew on every render would defeat every memo below it. */
const SECTIONS: Section[] = ['today', 'read', 'tracking', 'dua'];
const bySection = (t: Theme) =>
  Object.fromEntries(SECTIONS.map((s) => [s, withSection(t, s)])) as Record<Section, Theme>;
const darkBy = bySection(dark);
const darkWashedBy = bySection(washed.dark);

export function withWash(t: Theme, woman: boolean): Theme {
  if (!woman) return t;
  return t.dark ? washed.dark : washed.light;
}

/** Whether the app itself is dark, whatever the reader has been set to. */
export function useAppDark(): boolean {
  return prefersDark(useThemeMode(), useColorScheme());
}

/**
 * The one place the palette is chosen.
 *
 * Every screen goes through here, so the user's Light/Dark/System setting is a
 * single branch rather than a prop threaded through 27 files. `useColorScheme`
 * is still read on every render — it has to be, or picking "System" would stop
 * following the phone until the next launch.
 *
 * `at` is for what is drawn outside a screen, the tab bar and the status bar.
 * See `useShellTheme`.
 */
export function useTheme(at?: Section): Theme {
  const mode = useThemeMode();
  const system = useColorScheme();
  const woman = useGender() === 'woman';
  const readerDark = useReaderDark();
  const here = useContext(SectionContext);
  const section = at ?? here;
  if (sectionDark(prefersDark(mode, system), section, readerDark)) return (woman ? darkWashedBy : darkBy)[section];
  return withWash(light, woman);
}

/**
 * The ground: three colours mixed down the screen rather than one flat fill.
 * White through pink into purple by day; green-black through purple into blue
 * at night.
 *
 * Three things about how this is painted:
 *
 *  - **`backgroundColor` is always set as well.** `experimental_backgroundImage`
 *    is exactly what its name says, and on any build where it does not paint,
 *    what is left is the flat ground the app had before — a degraded look, never
 *    a transparent screen.
 *  - **It goes on the scroll container, not the content.** The mix belongs to
 *    the window; painting it behind the content would make it slide away as
 *    the page scrolls, which reads as a bug rather than as a ground.
 *  - **The middle stop sits at 48%, not 50%.** Cards cluster in the top half of
 *    every screen in this app, so pulling the turn slightly above centre puts
 *    the second colour where there is something for it to sit behind.
 *
 * 165° rather than straight down: an exactly vertical blend on a screen this
 * tall bands visibly, and the slight lean also lets the mix read on a short
 * screen where a vertical one has too little height to travel.
 */
export function ground(t: Theme) {
  // Night: two still glows on the ground, green at the top left and gold at the
  // foot. By day, the three-stop mix.
  const mix = t.dark
    ? `radial-gradient(ellipse 85% 48% at 0% 0%, ${t.bgAlt} 0%, ${t.bgAlt}00 100%), radial-gradient(ellipse 95% 50% at 100% 100%, ${t.bgEnd} 0%, ${t.bgEnd}00 100%)`
    : `linear-gradient(165deg, ${t.bg} 0%, ${t.bgAlt} 48%, ${t.bgEnd} 100%)`;
  if (!t.wash) return { backgroundColor: t.bg, experimental_backgroundImage: mix } as const;
  // The first layer is the top one. Three blooms that fade to nothing, over the
  // usual mix — the "small paint" he asked for, not a tint of everything.
  const bloom = (size: string, at: string, strength = 1) =>
    `radial-gradient(ellipse ${size} at ${at}, ${strength === 1 ? t.wash : fade(t.wash!, strength)} 0%, transparent 100%)`;
  return {
    backgroundColor: t.bg,
    experimental_backgroundImage: [
      bloom('75% 32%', '95% 4%'),
      bloom('60% 26%', '0% 48%', 0.6),
      bloom('80% 28%', '85% 96%', 0.6),
      mix,
    ].join(', '),
  } as const;
}

/** An rgba() colour at a fraction of its own alpha. */
function fade(rgba: string, by: number): string {
  return rgba.replace(/,\s*([\d.]+)\)$/, (_, a) => `, ${(Number(a) * by).toFixed(3)})`);
}

/**
 * The tab bar's own ground: a shade of the theme's colour, not a flat slab.
 *
 * The bar sits at the very bottom of the window, which is exactly where the
 * ground behind it is deepest — so a single flat `surface` there reads as a
 * plank laid over the page rather than part of it. This carries the mix's
 * middle colour along its top edge, where it meets the ground, and lightens to
 * `surface` at the screen edge. The seam softens and the bar still reads as a
 * surface lying *on* the page, because it stays lighter than what it covers.
 *
 * Top-to-bottom rather than the ground's 165°: the bar is a band a few dozen
 * points tall, and a diagonal across something that shape only looks crooked.
 */
export function barGround(t: Theme) {
  if (t.dark) return { backgroundColor: t.bar } as const;
  return {
    backgroundColor: t.surface,
    experimental_backgroundImage: `linear-gradient(180deg, ${t.bgAlt} 0%, ${t.surface} 100%)`,
  } as const;
}

/**
 * A panel lying on the ground: glass at night, the plain card by day.
 *
 * No blur, on purpose. Backdrop blur on Android costs a frame per panel, and a
 * hadith list has ninety of them; a pale gradient over the still glows reads as
 * glass without it. Never for something drawn over the mushaf or other content,
 * which would show through: those take `t.surface` or `t.bar`.
 */
export function panel(t: Theme) {
  if (!t.dark) return { backgroundColor: t.surface, borderColor: t.line } as const;
  return {
    backgroundColor: 'transparent',
    experimental_backgroundImage:
      'linear-gradient(145deg, rgba(255,255,255,0.125) 0%, rgba(255,255,255,0.045) 55%, rgba(255,255,255,0.07) 100%)',
    borderColor: 'rgba(255,255,255,0.15)',
    borderTopColor: 'rgba(255,255,255,0.3)',
    borderWidth: 1,
    borderRadius: 22,
  } as const;
}

/** Fill, border and ink of the picked one in a row of choices. */
export function picked(t: Theme, accent: string, ink: string) {
  if (!t.dark) return { fill: accent, border: accent, ink };
  return { fill: `${accent}2E`, border: `${accent}99`, ink: t.text };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 14, xl: 18, pill: 999 } as const;
/**
 * Widened at the top end. The old scale (…18/24/32) was uniformly safe and never
 * let a number be the loudest thing on screen; the whole point of a tracker is
 * that some numbers are.
 */
export const font = { xs: 11, sm: 13, md: 15, lg: 20, xl: 28, xxl: 44 } as const;
