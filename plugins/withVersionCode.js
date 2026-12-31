/**
 * Gives every build its own, rising versionCode: the UTC date and hour as
 * yyMMddHH (26123114 is 31 December 2026, 14:00).
 *
 * Why: Expo writes `versionCode 1` unless told otherwise, so every APK looked
 * equally new to Android, and an older one could be installed over a newer one
 * whose database it does not understand. With a rising number Android refuses.
 *
 * Gradle works it out, not this plugin, because android/ is kept between
 * builds: a number written at prebuild would be repeated until the next one.
 *
 * It is a block at the end of the file rather than an edit of the
 * `versionCode 1` line, because Expo's own mod rewrites the first "versionCode"
 * it finds, to the end of that line, on every prebuild. That stays the
 * template's line, which this block then overrides, whichever runs first.
 *
 * The format stays below Google Play's limit of 2100000000. Two builds in the
 * same UTC hour share a number, and Android installs either over the other.
 */
const { withAppBuildGradle } = require('@expo/config-plugins');

// build-edition.sh looks for this line to know that a prebuild has run the plugin.
const MARKER = '// hifz: build-time version code';

const versionBlock = `
${MARKER}
// Overrides the number in defaultConfig above. See plugins/withVersionCode.js.
android.defaultConfig.versionCode = Integer.parseInt(
    java.time.ZonedDateTime.now(java.time.ZoneOffset.UTC)
        .format(java.time.format.DateTimeFormatter.ofPattern('yyMMddHH', Locale.ROOT)))
`;

function addVersionCode(src) {
  // Checked even when the block is there: without this line Expo's mod would
  // find its first match inside the block and break it.
  const line = src.search(/^[ \t]*versionCode \d+[ \t]*$/m);
  if (line === -1 || src.slice(0, line).includes('versionCode')) {
    throw new Error('withVersionCode: no plain `versionCode <n>` line found first in app/build.gradle');
  }
  if (src.includes(MARKER)) return src;
  return `${src.trimEnd()}\n${versionBlock}`;
}

function withVersionCode(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addVersionCode(cfg.modResults.contents);
    return cfg;
  });
}

module.exports = withVersionCode;
module.exports.addVersionCode = addVersionCode;
