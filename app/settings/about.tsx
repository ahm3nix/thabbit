import Constants from 'expo-constants';
import { Linking, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { APP_NAME, IS_PUBLIC_EDITION, MUSHAF_EDITION } from '@/mushaf/edition';
import { ayahText } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { display, font, fonts, space, useTheme } from '@/theme';
import { Body, Card, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { TajweedKey } from '@/ui/TajweedKey';

/**
 * What the app is called, and why.
 *
 * The app is named after the hadith at the top of this page, so the hadith is
 * the page rather than a footnote on it: the word *ta'ahud* is quoted, then
 * translated, then attributed, and only then does the app explain itself. A
 * name taken from a hadith and never shown alongside it would be borrowing the
 * word without carrying the meaning.
 *
 * **This is the page the title card cannot be.** `Intro` draws before
 * `useFonts` resolves, so it can only set Latin; by the time anyone reaches
 * Settings, Amiri is loaded and `Boot` has long since let go. So the Arabic
 * lives here, in the face the rest of the mushaf is set in.
 *
 * **The Arabic is shown in both languages.** An English reader gets the Arabic
 * *and* the translation, not the translation alone — a hadith is quoted, and
 * quoting it means showing the words that were said.
 */
export default function AboutScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  /**
   * `expo-constants` rather than an import of app.json: the manifest is the
   * thing the build actually stamps, so this cannot drift from what is on the
   * phone the way a second copy of the number would.
   */
  const version = Constants.expoConfig?.version ?? '—';

  return (
    <Screen>
      {/* The name, once, at the top — the Arabic large and the Latin demoted
          beneath it. That ordering is the app's rule everywhere else too: the
          Arabic carries the display weight and the Latin is the label. */}
      <View style={styles.head}>
        <Text style={[styles.nameArabic, { color: t.gold }]}>{APP_NAME[lang]}</Text>
        <Text style={[styles.nameLatin, { color: t.textDim }]}>{APP_NAME.en}</Text>
        <Text style={[styles.tagline, { color: t.textDim }, dir]}>{tr('about.tagline')}</Text>
        {/* Says which mushaf this build carries: the one thing the two Thabbit builds differ in. */}
        <Text style={[styles.tagline, { color: t.textDim }, dir]}>
          {tr('about.mushaf', { name: MUSHAF_EDITION[lang as keyof typeof MUSHAF_EDITION] ?? MUSHAF_EDITION.en })}
        </Text>
      </View>

      {/* The ayah the name is taken from, set like the hadith below it. */}
      <SectionHeader>{tr('about.ayahHeading')}</SectionHeader>
      <Card>
        <Text style={[styles.hadith, { color: t.text }]}>{tr('about.ayahArabic')}</Text>
        {/* English and Urdu show a translation; Arabic shows at-Tafsir al-Muyassar's explanation. */}
        <Text style={[styles.translation, { color: t.text }, lang === 'ar' ? dir : null]}>{tr('about.ayahTranslation', { ayah: ayahText({ surah: 25, ayah: 32 })?.ur ?? '' })}</Text>
        <Text style={[styles.source, { color: t.textDim }, dir]}>{tr('about.ayahSource')}</Text>
      </Card>

      <SectionHeader>{tr('about.hadithHeading')}</SectionHeader>
      <Card>
        {/*
          Always Amiri, and always right-aligned, whichever language the
          interface is in. This is not UI text that happens to be Arabic — it is
          a quotation, and it is set the way the mushaf sets Arabic rather than
          the way the English build sets its labels.

          `lineHeight` is set generously because Amiri's ascenders and the marks
          above them collide at default leading, which on a long quotation
          reads as a smudge rather than a line of text.
        */}
        <Text style={[styles.hadith, { color: t.text }]}>{tr('about.hadithArabic')}</Text>
        {/* The translation is skipped in the Arabic build, where it would be
            the same sentence printed twice. */}
        {lang === 'ar' ? null : (
          <Text style={[styles.translation, { color: t.text }]}>{tr('about.hadithEnglish')}</Text>
        )}
        <Text style={[styles.source, { color: t.textDim }, dir]}>{tr('about.hadithSource')}</Text>
      </Card>

      <SectionHeader>{tr('about.whyHeading')}</SectionHeader>
      <View style={styles.prose}>
        <Body>{tr('about.whyBody')}</Body>
        <Body>{tr('about.whyBody2')}</Body>
      </View>

      {/* His ask, 2026-12-26. The personal build's scans print their own key at the foot of each page. */}
      {IS_PUBLIC_EDITION ? (
        <>
          <SectionHeader>{tr('about.coloursHeading')}</SectionHeader>
          <Card>
            <TajweedKey />
          </Card>
        </>
      ) : null}

      <SectionHeader>{tr('about.madeHeading')}</SectionHeader>
      <Card>
        <Text
          accessibilityRole="link"
          selectable
          onPress={() => void Linking.openURL(`https://${tr('about.github')}`).catch(() => {})}
          style={[styles.link, { color: t.leaf }]}>
          {tr('about.github')}
        </Text>
      </Card>

      <Body dim>{tr('about.version', { version })}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: space.xs, paddingVertical: space.xl },
  // Amiri's x-height runs small against the UI face, so the app's own name is
  // set at the top of the scale to read as the display line it is.
  nameArabic: { fontFamily: fonts.arabicBold, fontSize: font.xxl, lineHeight: font.xxl + 18 },
  nameLatin: { ...display.eyebrow, fontSize: font.xs },
  tagline: { fontSize: font.sm, textAlign: 'center' },
  hadith: {
    fontFamily: fonts.arabicBold,
    fontSize: font.lg,
    lineHeight: font.lg + 22,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  translation: { fontSize: font.sm, lineHeight: font.sm + 10, fontStyle: 'italic' },
  source: { fontSize: font.xs, lineHeight: font.xs + 8 },
  prose: { gap: space.md },
  author: { fontSize: font.md, fontWeight: '600' },
  link: { fontSize: font.sm },
});
