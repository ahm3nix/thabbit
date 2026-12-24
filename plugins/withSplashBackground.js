/**
 * Paints the native splash the same ground the intro card starts on — **in both
 * themes**.
 *
 * Why this exists: `Intro` is the first thing the app draws, but Android shows
 * its own splash first — the window background, up while the JS bundle loads,
 * which on a cold release build is a second or more. The prebuild template sets
 * that to white. The result was a white flash, then black: the one moment the
 * app is meant to look composed was the one place it flickered.
 *
 * **Now it follows the phone.** The intro card used to be black whatever the
 * user's setting was, so one colour here was enough. It is themed now, which
 * means the window behind it has to be too, or a light phone gets the flicker
 * back the other way round — dark window, then a light card. Android resolves
 * `values-night` on its own when the device is in dark mode, and `AppTheme`
 * already inherits `Theme.AppCompat.DayNight`, so the pair below is the whole of
 * it. The colours are `palette.frost` and `palette.void` from `src/theme.ts`,
 * which are `t.bg` in each theme — the exact value `Intro` fills with.
 *
 * **The logo is deliberately not on the native splash.** The window background
 * used to be `@drawable/splashscreen_logo`, a full-bleed dark PNG with the mark
 * on it, which meant the mark appeared statically and *then* the intro card
 * animated the same mark in from a full disc — the "two logos being assembled"
 * problem the card's own notes warn about, with the added defect that the PNG is
 * dark in both themes. A plain themed ground hands the mark to the one place
 * that draws it properly.
 *
 * A config plugin rather than editing `android/app/src/main/res/` by hand, for
 * the same reason `withReleaseSigning` is one: `expo prebuild` regenerates those
 * files wholesale, and REMOVE.sh deletes the whole `android/` folder.
 *
 * **This runs at `expo prebuild`, not at `gradlew assembleRelease`.** The
 * `android/` tree is a standing artifact here and the build script goes straight
 * to gradle, so a change in this file reaches an APK only after a prebuild — or
 * after the same edit is made to the generated tree by hand, which is what was
 * done when the theming went in.
 */
const {
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} = require('@expo/config-plugins');

/**
 * The intro card's ground in each theme: `t.sky.bottom` from src/theme.ts —
 * the emerald by day (`#063A26`) and the night (`#07100C`). Kept in step with
 * them by hand; there is no way to import a TS module here.
 *
 * **Changed 2026-10-16.** These were `t.bg` (frost and void) from when the
 * intro was a plain card in the page's colour. Since 2026-10-03 the intro
 * stands in the header's sky, which is dark in *both* themes, so a light phone
 * flashed white and then went dark — one of the "glitches" reported on start.
 * Both are dark now, so whichever the phone picks meets a dark card.
 */
const FROST = '#063A26';
const VOID = '#07100C';

const COLOR_NAME = 'splashscreen_background';

/**
 * Sets one colour in a parsed colors.xml, adding it if it isn't there.
 *
 * **The list has to be created, not just appended to.** The template ships
 * `values-night/colors.xml` as a bare `<resources/>`, which parses with no
 * `color` key at all — so bailing out when it is not an array meant the night
 * colour was silently never written, and the dark splash only ever worked
 * because the generated file had been edited by hand. The next prebuild took
 * that edit away again, which is exactly the failure this plugin exists to
 * prevent.
 */
function setColor(cfg, value) {
  const resources = cfg.modResults.resources;
  if (!resources || typeof resources !== 'object') return cfg;
  if (!Array.isArray(resources.color)) resources.color = [];
  const colors = resources.color;

  const entry = colors.find((c) => c?.$?.name === COLOR_NAME);
  if (entry) entry._ = value;
  else colors.push({ $: { name: COLOR_NAME }, _: value });

  return cfg;
}

module.exports = function withSplashBackground(config) {
  let cfg = withAndroidColors(config, (c) => setColor(c, FROST));
  cfg = withAndroidColorsNight(cfg, (c) => setColor(c, VOID));

  // Point the splash theme at that colour instead of at the dark PNG, so the
  // day/night pair above is what actually paints.
  return withAndroidStyles(cfg, (c) => {
    const styles = c.modResults.resources?.style;
    if (!Array.isArray(styles)) return c;

    const splash = styles.find((s) => s?.$?.name === 'Theme.App.SplashScreen');
    if (!splash) return c;

    const items = (splash.item ??= []);
    const background = items.find((i) => i?.$?.name === 'android:windowBackground');
    if (background) background._ = `@color/${COLOR_NAME}`;
    else items.push({ $: { name: 'android:windowBackground' }, _: `@color/${COLOR_NAME}` });

    return c;
  });
};
