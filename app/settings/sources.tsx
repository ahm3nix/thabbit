import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import type { Key } from '@/lib/i18n';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Card } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * Every source in one place — asked for on 2026-10-28: the science topics each
 * ended "Read it on miracles-of-quran.com", and he wanted that, the mushaf's
 * publisher (Dar al-Ma'rifa, from the scan's title page) and the hadith
 * websites and translations listed in Settings instead.
 *
 * The facts are the build scripts' own: `scripts/build-*.py` and
 * `build-mushaf.mjs` name each source in their headers. A new source added
 * there belongs here too.
 */
const SOURCES: { title: Key; body: Key; url?: string }[] = [
  // The one entry the two builds differ in: whose mushaf this is.
  IS_PUBLIC_EDITION
    ? { title: 'sources.mushafT', body: 'sources.mushafPublicB', url: 'https://github.com/DigitalKhatt' }
    : { title: 'sources.mushafT', body: 'sources.mushafB', url: 'http://www.dar-al-maarifah.com' },
  ...(IS_PUBLIC_EDITION
    ? ([
        { title: 'sources.quranT', body: 'sources.quranPublicB', url: 'https://tanzil.net' },
        { title: 'sources.tafsirT', body: 'sources.tafsirPublicB', url: 'https://quranpedia.net' },
        { title: 'sources.hadithT', body: 'sources.hadithPublicB', url: 'https://github.com/fawazahmed0/hadith-api' },
        { title: 'sources.packsT', body: 'sources.packsPublicB', url: 'https://quranenc.com' },
        { title: 'sources.subjectsT', body: 'sources.subjectsPublicB' },
      ] as const)
    : ([
        { title: 'sources.quranT', body: 'sources.quranB', url: 'https://tanzil.net' },
        { title: 'sources.tafsirT', body: 'sources.tafsirB', url: 'https://quran.com' },
        { title: 'sources.hadithT', body: 'sources.hadithB', url: 'https://github.com/fawazahmed0/hadith-api' },
        { title: 'sources.nawawiT', body: 'sources.nawawiB', url: 'https://sunnah.com/nawawi40' },
        { title: 'sources.packsT', body: 'sources.packsB', url: 'https://github.com/fawazahmed0/quran-api' },
        { title: 'sources.subjectsT', body: 'sources.subjectsB' },
      ] as const)),
  { title: 'sources.scienceT', body: 'sources.scienceB', url: 'https://www.miracles-of-quran.com' },
  { title: 'sources.naikT', body: 'sources.naikB', url: 'https://archive.org/details/TheQuranModernScienceEnglish_201307' },
  { title: 'sources.duaT', body: 'sources.duaB' },
  { title: 'sources.prayerT', body: 'sources.prayerB', url: 'https://www.geonames.org' },
  {
    title: 'sources.soundT',
    body: IS_PUBLIC_EDITION ? 'sources.soundPublicB' : 'sources.soundB',
    url: 'https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg',
  },
  { title: 'sources.fontsT', body: 'sources.fontsB', url: 'https://github.com/aliftype/amiri' },
];

export default function SourcesScreen() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.list}>
        <Body dim>{tr('sources.intro')}</Body>
        {/* The README's "Please know", first so it is not missed (his ask, 2026-12-26). */}
        {IS_PUBLIC_EDITION ? (
          <Card>
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`https://${tr('about.github')}/issues/new`).catch(() => {})}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: t.gold }, dir]}>{tr('sources.mistakeT')}</Text>
                <Ionicons name="open-outline" size={16} color={t.leaf} />
              </View>
              <Text style={[styles.body, { color: t.text }, dir]}>{tr('sources.mistakeB')}</Text>
            </Pressable>
          </Card>
        ) : null}
        {SOURCES.map((s) => (
          <Card key={s.title}>
            <Pressable
              accessibilityRole={s.url ? 'link' : undefined}
              disabled={!s.url}
              onPress={() => s.url && void Linking.openURL(s.url)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: t.gold }, dir]}>{tr(s.title)}</Text>
                {s.url ? <Ionicons name="open-outline" size={16} color={t.leaf} /> : null}
              </View>
              <Text style={[styles.body, { color: t.text }, dir]}>{tr(s.body)}</Text>
              {s.url ? (
                <Text style={[styles.url, { color: t.leaf }]}>{s.url.replace(/^https?:\/\/(www\.)?/, '')}</Text>
              ) : null}
            </Pressable>
          </Card>
        ))}
        {IS_PUBLIC_EDITION ? (
          <Card>
            <View style={styles.item}>
              <Text style={[styles.title, { color: t.gold }, dir]}>{tr('sources.rightsT')}</Text>
              <Text style={[styles.body, { color: t.text }, dir]}>{tr('sources.rightsB', { link: tr('about.github') })}</Text>
            </View>
          </Card>
        ) : null}
        {/* The code and fonts the app is built from, with their licences. */}
        <Card>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/settings/licences')}
            style={({ pressed }) => [styles.titleRow, pressed && styles.pressed]}>
            <Text style={[styles.title, { color: t.gold }, dir]}>{tr('nav.licences')}</Text>
            <Ionicons name="chevron-forward" size={16} color={t.textDim} />
          </Pressable>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.md },
  item: { gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, fontSize: font.md, fontWeight: '700' },
  body: { fontSize: font.sm, lineHeight: font.sm + 9 },
  url: { fontSize: font.xs },
  pressed: { opacity: 0.6 },
});
