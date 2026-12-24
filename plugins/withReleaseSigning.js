/**
 * Signs release builds with a real keystore instead of the debug one.
 *
 * Why this exists: the React Native template signs `release` with
 * `signingConfigs.debug`, whose keystore is `android/app/debug.keystore`.
 * That file is gitignored, deleted by REMOVE.sh, and regenerated *differently*
 * by `npx expo prebuild`. Android identifies an app by (package name, signing
 * key), so a rebuild after any of those events produces an APK it treats as a
 * different app — it refuses to install over the old one, and the only way
 * forward is uninstalling, which deletes the SQLite database and every review
 * logged in it.
 *
 * The keystore therefore lives in hifz-tracker-keys/ beside the project rather
 * than inside it: outside git, outside the toolchain, and outside anything
 * REMOVE.sh touches. The path is resolved relative to the gradle project so
 * that moving the whole folder does not silently drop us to debug signing.
 *
 * This is a config plugin rather than a hand edit to android/app/build.gradle
 * because prebuild regenerates that file wholesale.
 *
 * **A missing key is a hard failure, deliberately.** This used to warn and fall
 * back to `signingConfigs.debug`, on the reasoning that cloning the repo without
 * the key should not break the build. That was the wrong trade, because of what
 * the debug keystore actually is: `android/app/debug.keystore` is the keystore
 * from the React Native template, byte for byte, with the password `android` and
 * the alias `androiddebugkey`. Its SHA-1 is
 * 5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25 — a key *everybody
 * has*. The comment above about prebuild regenerating it "differently" is wrong
 * in the same direction: prebuild copies the template key rather than making a
 * new one.
 *
 * So the fallback quietly produced a release APK that anyone in the world can
 * forge an update for. Android identifies an app by (package name, signing key),
 * and any APK signed with the template key would install straight over such a
 * build. Signing is not something to get silently wrong: a debug-signed release
 * looks identical to a real one until someone else's APK replaces it.
 *
 * **The check runs when a release is actually being packaged, not while the
 * project is being configured.** The first attempt threw straight from the
 * `signingConfigs` block, which was wrong and was caught by testing it: that
 * block is evaluated during configuration of *every* build, so a missing key
 * failed `assembleDebug` too — and the error told the reader to run
 * `./gradlew assembleDebug`, which was the thing that had just failed. Cloning
 * the repo without the key would have broken all building, which is the very
 * outcome the old warn-and-fall-back was written to avoid.
 *
 * AGP is content to configure a `signingConfig` whose `storeFile` is never set,
 * so the guard below waits for the task graph and fires only if a release is
 * about to be packaged. Debug builds and `expo run:android` keep working without
 * the key; a release without it stops, loudly.
 */
const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// hifz: release signing';
const GUARD_MARKER = '// hifz: release signing guard';

/** Groovy inserted into android { } to read the key and register a config. */
const signingConfigBlock = `
    ${MARKER}
    signingConfigs {
        hifzRelease {
            def propsFile = new File(rootProject.projectDir, "../../hifz-tracker-keys/keystore.properties")
            if (propsFile.exists()) {
                def props = new Properties()
                propsFile.withInputStream { props.load(it) }
                storeFile file(props['HIFZ_RELEASE_STORE_FILE'])
                storePassword props['HIFZ_RELEASE_STORE_PASSWORD']
                keyAlias props['HIFZ_RELEASE_KEY_ALIAS']
                keyPassword props['HIFZ_RELEASE_KEY_PASSWORD']
            }
            // Deliberately no 'else'. See the guard at the end of this file:
            // failing here would fail every build, not just a release one.
        }
    }
`;

/**
 * Groovy appended at the end of the file: refuse to package a release that has
 * no key, rather than quietly producing an unsigned or debug-signed one.
 */
const guardBlock = `
${GUARD_MARKER}
gradle.taskGraph.whenReady { graph ->
    def packagingRelease = graph.allTasks.any { t ->
        t.path.startsWith(':app:') && (t.name == 'packageRelease' || t.name == 'packageReleaseBundle')
    }
    if (packagingRelease && android.signingConfigs.hifzRelease.storeFile == null) {
        throw new GradleException(
            "hifz: ../../hifz-tracker-keys/keystore.properties not found, so this release " +
            "would not be signed with the real key. Refusing to build it: the fallback that " +
            "used to sign with android/app/debug.keystore was signing with the public React " +
            "Native template key, which anyone can use to forge an update over the install. " +
            "Restore the keystore directory to build a release. Debug builds do not need it.")
    }
}
`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;

    if (src.includes(MARKER)) {
      return cfg;
    }

    // Register our signingConfigs block. The template already declares one for
    // debug; Gradle merges sibling signingConfigs blocks, so appending is safe.
    const anchor = src.match(/^(\s*)signingConfigs\s*\{/m);
    if (!anchor) {
      throw new Error('withReleaseSigning: no signingConfigs block found in app/build.gradle');
    }
    src = src.replace(anchor[0], `${signingConfigBlock}${anchor[0]}`);

    // Point the release build type at it, unconditionally. The ternary that used
    // to be here — fall back to `signingConfigs.debug` when there is no key — is
    // exactly what let a release be signed with the public template key without
    // anyone being stopped. The guard appended below is what reports its absence.
    const releaseSigning = /(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/m;
    if (!releaseSigning.test(src)) {
      throw new Error('withReleaseSigning: release buildType does not use signingConfigs.debug');
    }
    src = src.replace(releaseSigning, '$1signingConfig signingConfigs.hifzRelease');

    cfg.modResults.contents = `${src}\n${guardBlock}`;
    return cfg;
  });
}

module.exports = withReleaseSigning;
