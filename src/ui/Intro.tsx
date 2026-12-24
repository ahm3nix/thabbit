import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { isRtl } from '@/lib/i18n';
import { APP_NAME } from '@/mushaf/edition';
import { useLang, useT } from '@/state/langPrefs';
import Svg, { Path } from 'react-native-svg';

import { display, font, fonts, space, urduText, useTheme } from '@/theme';

import { IntroSky } from './IntroSky';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The title card: a moon carved down to a crescent over an open mushaf, what
 * the app is, then who made it.
 *
 * **The mark here is the launcher icon.** It used to be only half of it — a
 * bare, upright crescent, while the icon on the home screen was a *tilted*
 * crescent over a mushaf. Two marks for one app, and the first thing the app
 * showed contradicted the thing that had just been tapped. The geometry is now
 * one geometry: `scripts/build-icons.py` owns it, and the numbers under
 * `UNITS` below are its design units, checked against what that script prints.
 *
 * **It reads top to bottom as one sentence.** The mark, then *Quranic App for
 * Hufaz*, then a rule, then the credit. Before the app's own line existed the
 * card went straight from the mark to a name, which left the crescent standing
 * for nothing and made a title card that never said what it was titling.
 *
 * **It stands in the header's sky** (since 2026-10-03, "Night sky" — his pick
 * of five, after he asked for the plain black card to be improved). The sky
 * follows the theme as Today's header does: nebula by night, emerald by day,
 * both dark-ground, so everything on the card is the sky's gold. See
 * `IntroSky`. It replaced a flat `t.bg` card.
 *
 * **Why the crescent is cast rather than drawn.** A full disc arrives, and a
 * second disc travels across it until what is left is a crescent. That is how
 * the phase actually happens, so the shape is *derived* rather than placed —
 * the same claim `theme.ts` makes about girih, kept honest with different
 * geometry. The carve used to be a second disc painted in the card's ground
 * colour; on a sky that would show, so the crescent is now the lune itself,
 * recomputed as the carving disc travels (`lunePath`).
 */

/**
 * Beats, in ms from the first frame.
 *
 * Deliberately slow. The carve is the only thing on this card that *happens*,
 * and at the speed this first ran it was over before it registered — so nothing
 * else begins until it has nearly finished at 2300ms, and each movement is given
 * close to a second rather than half of one.
 *
 * `HOLD_UNTIL` is the single number to change if this ever feels long: it is a
 * floor on how soon the app may appear, never a ceiling on boot — see `Boot`.
 */
const DISC_MS = 1100;
const CARVE_IN = 800;
const CARVE_MS = 1900;
/**
 * The pages, arriving under the moon while it is still being carved.
 *
 * Mid-carve rather than after it, so the mark completes as one thing and the
 * title still has a finished mark to arrive beneath. Landing the book *after*
 * the crescent settled was tried first and read as two separate logos being
 * assembled on screen.
 */
const BOOK_IN = 1300;
const BOOK_MS = 1100;
/**
 * The app's own line, arriving as the crescent finishes settling rather than
 * after it — the mark and what it stands for are one statement, and a gap
 * between them would make the card feel like two.
 */
const TITLE_IN = 2700;
/**
 * "Tap to continue", once there is something worth waiting for — the card is
 * ten seconds now, and nobody should think the app has hung on it.
 */
const TAP_IN = 3200;
const RULE_IN = 4000;
/**
 * The hadith the app is named after, then its meaning (2026-10-27). He asked
 * for the card to be slow enough to read and "improved more"; the name alone
 * said what to call the app, this says why. Each line is given time to be read
 * before the next arrives, which is most of why the card is ten seconds now.
 */
const HADITH_IN = 4300;
const MEANING_IN = 5600;
const CREDIT_IN = 7300;
const NAME_IN = 7700;
/**
 * Ten seconds, every open — his pick on 2026-10-27, after "the intro is too
 * fast … so a person can read". The once-a-day quick card (2026-10-16) is gone;
 * a tap still skips straight to the app.
 */
const HOLD_UNTIL = 10200;
const FADE_OUT = 650;

/**
 * The mark's geometry, in the design units `scripts/build-icons.py` composes
 * the launcher icon in. Run `npm run icons:build` and it prints these back —
 * if the numbers here disagree with that line, this file is the wrong one.
 */
const UNITS = {
  /** Diameter of the disc the crescent is carved out of. */
  moon: 120,
  /** Degrees anticlockwise. A new moon is never upright. */
  tilt: 20,
  /** Air between the crescent's lowest point and the top of the pages. */
  gap: 12,
  page: { w: 204, h: 86 },
} as const;

/**
 * The disc's diameter on this card, and the one number here worth tuning.
 *
 * Down from the 88 it was when the crescent stood alone. The mark is two shapes
 * now and the pages are 204 units across against the crescent's 78, so the mark
 * reads *larger* at this size than the old lone moon did at 88 — while the
 * whole stack, title through credit, still fits a short phone. This is the same
 * trade `build-icons.py` describes making for the launcher crop.
 */
const MOON = 68;

/** One design unit, in points. */
const U = MOON / UNITS.moon;

/**
 * How far the carving disc stops short of centre.
 *
 * This is the crescent's whole character. Nearer zero leaves a fat gibbous;
 * further out thins it to a fingernail that disappears at this size. 21 on a
 * 72pt disc held a crescent that still read as one at arm's length, so it is
 * kept as that *proportion* rather than as a number — the shape stays itself
 * whatever `MOON` becomes, and `CARVE_REST_RATIO` in the icon script is the
 * same fraction.
 */
const CARVE_REST = Math.round(MOON * (21 / 72));

/**
 * How wide the finished crescent is, which is *not* how wide the disc is.
 *
 * The two circles cross on the midline between their centres, so the lune ends
 * at `(MOON + CARVE_REST) / 2` and everything right of that is carved away.
 * Centring the disc would therefore leave the crescent sitting visibly left of
 * the pages — the same trap `lune()` in the icon script crops its way out of.
 */
const LUNE_W = (MOON + CARVE_REST) / 2;

const TILT = (UNITS.tilt * Math.PI) / 180;

/** The tilted crescent's bounding height — the top band of the mark. */
const MOON_BAND = MOON * Math.cos(TILT) + LUNE_W * Math.sin(TILT);
const BOOK_W = Math.round(UNITS.page.w * U);
const BOOK_H = Math.round(UNITS.page.h * U);
const GAP = Math.round(UNITS.gap * U);
const MARK_H = Math.round(MOON_BAND + GAP + BOOK_H);

/**
 * Where to put the disc so that the *crescent* lands centred and tilted.
 *
 * Two corrections, and both are needed because a `View` rotates about its own
 * centre while the shape inside it is off to one side. The lune's centre sits
 * `LUNE_OFF` to the left of the disc's; rotating carries that offset round the
 * circle, so it comes back as a shift right and a shift up. Subtracting them
 * puts the crescent's centre on the pages' centreline, at the middle of the
 * band reserved for it.
 */
const LUNE_OFF = (MOON - LUNE_W) / 2;
const MOON_LEFT = BOOK_W / 2 + LUNE_OFF * Math.cos(TILT) - MOON / 2;
const MOON_TOP = MOON_BAND / 2 - LUNE_OFF * Math.sin(TILT) - MOON / 2;

/**
 * The moon with a disc of the same size carved out of it, `d` apart, as a path
 * in the moon's own MOON × MOON box. At `d >= MOON` nothing is carved and it is
 * the full disc.
 *
 * Two equal circles cross on the line halfway between their centres, so the
 * lune is the moon's long arc round the left from one crossing to the other,
 * then the carving disc's short arc back.
 */
function lunePath(d: number): string {
  'worklet';
  const R = MOON / 2;
  const c = MOON / 2;
  if (d >= MOON - 0.01) {
    return `M${c - R},${c}A${R},${R} 0 1 0 ${c + R},${c}A${R},${R} 0 1 0 ${c - R},${c}Z`;
  }
  const x = d / 2;
  const y = Math.sqrt(Math.max(0, R * R - x * x));
  return `M${c + x},${c - y}A${R},${R} 0 1 0 ${c + x},${c + y}A${R},${R} 0 0 1 ${c + x},${c - y}Z`;
}

export function Intro({ onDone, textReady }: { onDone: () => void; textReady: boolean }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const rtl = isRtl(lang);
  // Nastaliq's lines are two and a half times its size, so in Urdu the stack
  // runs tall; the gaps close up to keep it on a short phone (measured in the
  // browser preview, design-preview/intro-preview.html).
  const tall = lang === 'ur';
  const disc = useSharedValue(0);
  const carve = useSharedValue(0);
  const book = useSharedValue(0);
  const title = useSharedValue(0);
  const credit = useSharedValue(0);
  const name = useSharedValue(0);
  const rule = useSharedValue(0);
  const hadith = useSharedValue(0);
  const meaning = useSharedValue(0);
  const tap = useSharedValue(0);
  const card = useSharedValue(1);
  /** When the card first drew, so a late language can still land on the beat. */
  const startedAt = useRef(Date.now());

  useEffect(() => {
    // Out-cubic throughout: things arrive and settle rather than bouncing. A
    // credit that springs reads as a game, not a mushaf.
    const ease = Easing.out(Easing.cubic);
    const hold = HOLD_UNTIL;
    const fadeOut = FADE_OUT;
    disc.value = withTiming(1, { duration: DISC_MS, easing: ease });
    carve.value = withDelay(CARVE_IN, withTiming(1, { duration: CARVE_MS, easing: ease }));
    book.value = withDelay(BOOK_IN, withTiming(1, { duration: BOOK_MS, easing: ease }));

    // Dissolve rather than cut. Two timers rather than an animation callback,
    // which would need `runOnJS` to cross back from the UI thread — the timing
    // is fixed and known, so there is nothing to hear back about.
    //
    // This is the floor, not the length: `Boot` keeps the card up until the
    // database and the Arabic face are ready too, so a slow start is never cut
    // short half-drawn and a fast one still gets the whole card.
    const fade = setTimeout(() => {
      card.value = withTiming(0, { duration: fadeOut, easing: Easing.in(Easing.quad) });
    }, hold);
    const end = setTimeout(onDone, hold + fadeOut);
    return () => {
      clearTimeout(fade);
      clearTimeout(end);
    };
  }, [disc, carve, book, card, onDone]);

  /**
   * The words, which wait for something the clock cannot tell them.
   *
   * Everything above is the mark, and a crescent is the same crescent in every
   * language — it can start on the first frame. The words cannot: until `Boot`
   * says otherwise the app does not yet know whether it is speaking English,
   * Arabic or Urdu, and the faces that draw the latter two are still being read
   * off disk. Starting them on a timer alone is what would put English on the
   * card of an Urdu phone for a moment and then swap it.
   *
   * So the beats below are *offsets from whenever the answer arrives*, floored
   * at the beats they always had. On a warm start the answer is there long
   * before 1900ms and the card plays exactly as it did; on a cold one the words
   * come in a little later, still in order, and never in the wrong language.
   */
  useEffect(() => {
    if (!textReady) return;
    const ease = Easing.out(Easing.cubic);
    // How much of the original schedule is left. `withDelay` cannot take a
    // negative, and a boot slower than the whole sequence should not then
    // stack four more seconds of waiting on top of itself.
    const spent = Date.now() - startedAt.current;
    const after = (beat: number) => Math.max(0, beat - spent);
    title.value = withDelay(after(TITLE_IN), withTiming(1, { duration: 1100, easing: ease }));
    tap.value = withDelay(after(TAP_IN), withTiming(1, { duration: 900, easing: ease }));
    rule.value = withDelay(after(RULE_IN), withTiming(1, { duration: 900, easing: ease }));
    hadith.value = withDelay(after(HADITH_IN), withTiming(1, { duration: 1300, easing: ease }));
    meaning.value = withDelay(after(MEANING_IN), withTiming(1, { duration: 1200, easing: ease }));
    credit.value = withDelay(after(CREDIT_IN), withTiming(1, { duration: 1000, easing: ease }));
    name.value = withDelay(after(NAME_IN), withTiming(1, { duration: 1100, easing: ease }));
  }, [textReady, title, tap, rule, hadith, meaning, credit, name]);

  const discStyle = useAnimatedStyle(() => ({
    opacity: disc.value,
    transform: [{ scale: 0.72 + disc.value * 0.28 }],
  }));
  /**
   * The crescent, cut as a shape rather than painted over: the carving disc
   * starts clear of the moon entirely, so the first thing seen is a full moon.
   *
   * It used to be a second disc painted in the card's ground colour, which
   * only works on a flat ground. On the night sky (2026-10-03) it would have
   * shown as a dark circle, so the lune is now drawn — the same carve, as a
   * path recomputed every frame.
   */
  const luneProps = useAnimatedProps(() => ({ d: lunePath(MOON - carve.value * (MOON - CARVE_REST)) }));
  /**
   * The pages open upward as they arrive. A small rise, not a swing: the mark
   * is a still thing, and the one movement on this card belongs to the carve.
   */
  const bookStyle = useAnimatedStyle(() => ({
    opacity: book.value,
    transform: [{ translateY: (1 - book.value) * 9 }],
  }));
  /**
   * The app's line opens as it arrives: the tracking widens to its resting 4,
   * so the words settle into place rather than sliding in. It is the one
   * flourish on this card, it lasts under a second, and it is spent on the line
   * that says what the app is.
   *
   * The travel is small — half a point either side — because at this size a
   * wide swing pushes the wrap point around mid-animation and the second line
   * visibly re-breaks.
   */
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.value,
    // Tracking is a Latin flourish. Arabic and Urdu are joined scripts, and
    // spacing their letters apart severs the joins that make a word a word —
    // so the one animated flourish on this card is simply not applied to them.
    letterSpacing: rtl ? 0 : 3.5 + title.value * 0.5,
  }));
  /** Driven by the title's own value, so the two can never arrive apart. */
  const taglineStyle = useAnimatedStyle(() => ({ opacity: title.value }));
  const ruleStyle = useAnimatedStyle(() => ({
    opacity: rule.value * 0.9,
    transform: [{ scaleX: rule.value }],
  }));
  const hadithStyle = useAnimatedStyle(() => ({
    opacity: hadith.value,
    transform: [{ translateY: (1 - hadith.value) * 8 }],
  }));
  const meaningStyle = useAnimatedStyle(() => ({
    opacity: meaning.value,
    transform: [{ translateY: (1 - meaning.value) * 8 }],
  }));
  // Faint, and gone with the card: a hint, not a button.
  const tapStyle = useAnimatedStyle(() => ({ opacity: tap.value * card.value * 0.8 }));
  const cardStyle = useAnimatedStyle(() => ({ opacity: card.value }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${APP_NAME.en}. Keep the Qur'an firm in your heart. Keep up your bond with the Qur'an — Sahih al-Bukhari 5033. Tap to continue.`}
      // A credit you cannot dismiss becomes a toll, and this one is now four
      // seconds. Every launch after the first is someone opening the app to
      // read, and they should be able to say so. A tap cuts rather than fades —
      // the fade is a flourish, and someone who skipped it has said they do not
      // want the flourish.
      onPress={onDone}
      style={[styles.fill, { backgroundColor: t.sky.bottom }]}>
      {/* "Night sky", his pick for this card on 2026-10-03: the header's sky,
          full screen. The words and the mark take the sky's gold, which is
          bright on both the night and the day sky. */}
      <IntroSky t={t} />
      {/* Follows the card, which follows the theme. Set explicitly rather than
          left alone because the root layout's own bar is not mounted yet. */}
      <StatusBar style="light" />

      {/* Only the content fades; the ground stays put until the app replaces it.
          Fading the whole card would be invisible — the window behind it is the
          same colour, by way of `plugins/withSplashBackground.js` — and would
          spend the dissolve showing nothing before cutting anyway. */}
      <Animated.View style={[styles.content, cardStyle]}>
        {/* Above the mark, and the largest thing on the card: the app's name,
            and the crescent is its mark rather than the other way round. It
            still *arrives* after the carve — the space is reserved from the
            first frame, so nothing below it shifts when it fades in.

            This used to read "Quranic App for Hufaz", which is a shelf label
            and not a name: it said which aisle the app belongs in and never
            said what to call it. The name is now the hadith the app is built
            on, and the line under it carries the meaning.

            **Latin only, and that is a constraint rather than a preference.**
            `Boot` renders this card while `useFonts` is still working, so تعاهد
            set here would paint in whatever Arabic face the system has and then
            reflow the moment Amiri landed. The Arabic name is shown on the
            About page instead, where the face is guaranteed. */}
        <Animated.Text style={[styles.title, { color: t.sky.gold }, styles.glow, scriptTitle(lang), titleStyle]}>
          {APP_NAME[lang]}
        </Animated.Text>
        {/* What the name means, on the same beat as the name — no new timer,
            because the word and its meaning are one statement and a gap
            between them would make the card read as two. A name nobody can
            translate is just a sound; this is the line that stops "Ta'ahud"
            being decoration. */}
        <Animated.Text
          style={[styles.tagline, { color: t.sky.gold, opacity: 0.85 }, scriptTagline(lang), tall && { marginBottom: 26 }, taglineStyle]}>
          {tr('intro.tagline')}
        </Animated.Text>

        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.mark, tall && { marginBottom: 18 }]}>
          <View style={styles.moon}>
            <Animated.View style={[StyleSheet.absoluteFill, discStyle]}>
              <Svg width={MOON} height={MOON}>
                <AnimatedPath fill={t.sky.gold} animatedProps={luneProps} />
              </Svg>
            </Animated.View>
          </View>
          <Animated.View style={[styles.book, bookStyle]}>
            <Image
              source={require('../../assets/mark-mushaf.png')}
              style={styles.bookImage}
              contentFit="fill"
              // The PNG is a flat gold tint over an alpha mask, so this recolours
              // the pages rather than washing them: bright gold on night, brass
              // on the day ground, from the one file.
              tintColor={t.sky.gold}
              transition={0}
            />
          </Animated.View>
        </View>

        {/* The rule divides rather than ends: the app and its mark above it, the
            person who built it below. It used to sit under everything, where it
            closed the card without separating anything. */}
        <Animated.View style={[styles.rule, { backgroundColor: t.sky.gold }, ruleStyle]} />

        {/* The hadith the name is taken from, always in its Arabic, then its
            meaning in the reader's language — the About page's own wording,
            so the two never disagree. An Arabic reader needs no meaning line.
            Amiri is safe here for the reason `scriptTitle` gives: nothing on
            this card draws before `textReady`. */}
        <Animated.Text style={[styles.hadith, { color: t.sky.gold }, styles.glow, hadithStyle]}>
          {`«${tr('about.hadithArabic')}»`}
        </Animated.Text>
        <Animated.View style={[styles.meaningBox, tall && { marginBottom: 20 }, meaningStyle]}>
          {lang === 'ar' ? null : (
            <Text style={[styles.meaning, { color: t.sky.text }, lang === 'ur' ? urduText(13) : null]}>
              {tr('about.hadithEnglish')}
            </Text>
          )}
          <Text style={[styles.source, { color: t.sky.gold }, scriptSource(lang)]}>{tr('intro.source')}</Text>
        </Animated.View>

        {/* No maker's name here, by the user's choice (2026-11-23): the work is
            for Allah's sake, and the email in About is enough for reporting
            mistakes. */}
      </Animated.View>
      <Animated.Text style={[styles.tap, { color: t.sky.textDim }, scriptTagline(lang), tapStyle]}>
        {tr('intro.tap')}
      </Animated.Text>
    </Pressable>
  );
}

/**
 * The face and setting the name takes, per script.
 *
 * The card's Latin treatment — a serif, tracked wide, uppercased — is the whole
 * of its character in English, and every part of it is wrong for the other two.
 * Arabic and Urdu have no case to raise; tracking a joined script pulls its
 * letters off each other; and the platform serif has no business drawing either
 * one. So each script gets the face it is written in, at a size that matches
 * the Latin optically rather than numerically — both faces run small against a
 * Didone at the same point size.
 *
 * These are safe to name here, unlike on the rest of the card, because nothing
 * is drawn until `textReady`, which is exactly the moment `useFonts` has both.
 */
function scriptTitle(lang: string) {
  // 52 against the Latin's 28, and that is not a mistake. Nastaliq draws small
  // inside its em box and sits on a steep diagonal, so a point size that
  // *matches* the Latin reads as a caption next to it. Both numbers here were
  // set by putting the three cards side by side in the browser, not by
  // arithmetic. The leading is doubled for the same reason it is everywhere
  // else in an Urdu interface.
  if (lang === 'ur') {
    return { ...urduText(52), textTransform: 'none' as const };
  }
  // Amiri runs small too, though less severely, and needs nothing like the
  // leading nastaliq does.
  if (lang === 'ar') {
    return { fontFamily: fonts.arabic, fontSize: 46, lineHeight: 64, textTransform: 'none' as const };
  }
  return null;
}

/**
 * The two small lines. Both scripts need a size *above* the Latin `font.xs`
 * eyebrow, which at 11pt is unreadable in either face, and both need the
 * eyebrow's tracking and uppercasing stripped.
 */
function scriptTagline(lang: string) {
  if (lang === 'ur') {
    return { ...urduText(15), letterSpacing: 0, textTransform: 'none' as const };
  }
  if (lang === 'ar') {
    return { fontFamily: fonts.arabic, fontSize: 15, lineHeight: 24, letterSpacing: 0, textTransform: 'none' as const };
  }
  return null;
}

/** The hadith's reference, under its meaning. */
function scriptSource(lang: string) {
  if (lang === 'ur') return { ...urduText(12), letterSpacing: 0 };
  if (lang === 'ar') return { fontFamily: fonts.arabic, fontSize: 14, lineHeight: 22, letterSpacing: 0 };
  return null;
}

/** The maker's name, which is set apart from the tagline only by its size. */
function scriptName(lang: string) {
  if (lang === 'ur') {
    return { ...urduText(24), letterSpacing: 0, marginRight: 0, textTransform: 'none' as const };
  }
  if (lang === 'ar') {
    return { fontFamily: fonts.arabic, fontSize: 26, lineHeight: 38, letterSpacing: 0, marginRight: 0, textTransform: 'none' as const };
  }
  return null;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  /**
   * The card's rhythm is uneven on purpose. A single `gap` set every pair the
   * same distance apart, which made the title sit *on* the crescent and the
   * whole stack read as one clot in the middle of the screen. The spacing now
   * follows the meaning: a wide break under the title, so the mark has room to
   * be a mark; a tighter one under the credit's eyebrow, which belongs to the
   * name beneath it.
   */
  content: {
    alignItems: 'center',
    /**
     * Sits **above** true centre, not on it. `justifyContent: 'center'` puts the
     * stack's midpoint at the screen's, which always reads as slightly low —
     * the eye takes centre to be a little above the middle. This lifts it by
     * half of the margin, which is the difference between a card that looks
     * placed and one that looks like it fell.
     *
     * Raised from 64 at the user's request — the name was to sit higher up the
     * card. Half of the increase reaches the title; the rest of the lift is the
     * wider break under the tagline below.
     *
     * 56 since 2026-10-27: the card carries the hadith now, and a taller stack
     * lifted by 96 would push the name under the status bar on a short phone.
     */
    marginBottom: 56,
  },
  /**
   * The app's line, and the biggest thing on the card. Gold, because what the
   * app *is* belongs to the frame around the Qur'an rather than to the user's
   * own work — the rule the whole palette follows, applied to the one card that
   * otherwise answers to nothing.
   *
   * **Set to wrap, not to fit.** At this size the line is wider than a phone,
   * so `maxWidth` decides where it breaks rather than the screen: it stacks as
   * "QURANIC APP / FOR HUFAZ", which is the break a person would choose, and it
   * lands the same way on every width instead of reflowing on a narrow one.
   * `lineHeight` is set with it, because uppercase at this size sets too loose
   * on the default leading.
   *
   * `letterSpacing` is animated, so it is deliberately not set here; the
   * resting value lives in `titleStyle`.
   */
  title: {
    fontFamily: fonts.serif,
    fontSize: font.xl,
    lineHeight: font.xl + 12,
    /**
     * Light, not bold. Weight is what separates a heading from a *title*: bold
     * caps read as a section marker, and the same words set light and tracked
     * far apart read as a masthead. The credit below already uses that setting;
     * the title now leads it instead of contradicting it in bold sans.
     */
    fontWeight: '400',
    maxWidth: 300,
    // Tight to the tagline, which now carries the break down to the mark: the
    // name and its meaning are one block, and the air belongs underneath them.
    marginBottom: space.sm,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  /**
   * The eyebrow setting the credit already uses, borrowed so the two small
   * lines on this card match. Deliberately *not* gold: the name above it is the
   * card's one bright thing, and a translation printed at the same value would
   * compete with the word it is explaining.
   */
  tagline: {
    ...display.eyebrow,
    fontSize: font.xs,
    maxWidth: 300,
    /**
     * The break between the name and the mark, and the widest space on the
     * card. 96, up from 64: the name and its meaning are meant to read as the
     * *heading* of the card rather than as a caption sitting on the crescent,
     * and the only thing that says so is the air under them. Raising this lifts
     * the title and drops the mark by half each, which is why the shift above
     * is there too — the mark should stay where it was.
     */
    // 40, down from 96 (2026-10-27): the hadith now sits under the mark, and
    // the whole stack has to fit a short phone in Urdu's tall lines.
    marginBottom: 40,
    textAlign: 'center',
  },
  /**
   * The mark's own box, sized to the composed shape rather than to either half
   * of it. Both halves are absolutely placed inside: the crescent has to be
   * positioned by arithmetic anyway (see `MOON_LEFT`), and once one child is
   * out of flow the other may as well be pinned to the floor it sits on.
   */
  /**
   * The mark's own box, sized to the composed shape rather than to either half
   * of it. Both halves are absolutely placed inside: the crescent has to be
   * positioned by arithmetic anyway (see `MOON_LEFT`), and once one child is
   * out of flow the other may as well be pinned to the floor it sits on.
   *
   * **The gap below is deliberately larger than the gap above.** It was `xl`
   * when the mark was a lone 88pt moon, and that same 24 under a 135pt mark put
   * the credit hard against the mushaf — the card read as one clot again. The
   * space above the mark is *optically* wider than its 64 measures, because the
   * crescent is narrow and tilted and leaves air in the top of its own box, so
   * matching the numbers would not have matched the picture.
   */
  mark: { width: BOOK_W, height: MARK_H, marginBottom: 26 },
  /**
   * Deliberately *not* clipped to the crescent. The disc overhangs this box to
   * the right and the carve overhangs further still — both are cut back to a
   * lune by paint rather than by bounds, so any `overflow: 'hidden'` here would
   * slice the moon in half.
   */
  moon: {
    position: 'absolute',
    left: MOON_LEFT,
    top: MOON_TOP,
    width: MOON,
    height: MOON,
    transform: [{ rotate: `-${UNITS.tilt}deg` }],
  },
  book: { position: 'absolute', left: 0, bottom: 0, width: BOOK_W, height: BOOK_H },
  /**
   * `contentFit: 'fill'` with the box set to the design ratio, not `contain`.
   * The PNG is cropped to the pages themselves, so its aspect already *is*
   * 204:86 — letting `contain` re-fit it would only add a rounding error
   * between the card's arithmetic and the icon's.
   */
  bookImage: { width: '100%', height: '100%' },
  // The sky's gold, lit: a soft halo so the words read as light on the night.
  glow: { textShadowColor: 'rgba(240,199,94,0.5)', textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  credit: { alignItems: 'center', gap: space.sm },
  by: {
    ...display.eyebrow,
    fontSize: font.xs,
    textAlign: 'center',
  },
  /**
   * System face, not Amiri, for two reasons that agree. This card draws while
   * `useFonts` is still working, so anything set in Amiri would paint in a
   * fallback and reflow under the reader's eyes. And Amiri is a naskh serif —
   * exactly the wrong voice for a title card, where wide-tracked light caps on
   * black read as the thing this is meant to feel like.
   */
  name: {
    fontSize: font.lg,
    fontWeight: '300',
    letterSpacing: 6,
    // The tracking is applied to the right of each letter, including the last,
    // which pushes a centred line visibly off-centre without this.
    marginRight: -6,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  /**
   * Narrower than the 120 it was, and narrower again than the 84 that replaced
   * it. A divider has to be shorter than the things it divides or it reads as
   * an underline for the one above — and what sits above it is no longer a line
   * of text but the 116pt mark, which 84 was close enough to echo. At 56 it is
   * plainly a divider, and it is centred in the space between the mark and the
   * credit so it belongs to neither.
   */
  rule: {
    width: 56,
    height: StyleSheet.hairlineWidth,
    marginBottom: 22,
  },
  hadith: { fontFamily: fonts.arabic, fontSize: 23, lineHeight: 40, maxWidth: 300, textAlign: 'center' },
  meaningBox: { alignItems: 'center', marginTop: space.sm, marginBottom: 34 },
  meaning: { fontSize: font.sm + 1, lineHeight: 21, fontStyle: 'italic', maxWidth: 290, opacity: 0.9, textAlign: 'center' },
  source: { fontSize: font.xs, letterSpacing: 1, marginTop: 6, opacity: 0.75, textAlign: 'center' },
  tap: { position: 'absolute', left: 0, right: 0, bottom: 92, fontSize: 12, letterSpacing: 0.5, textAlign: 'center' },
});
