import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useSettings } from '@/db/settings';
import { pageInfo } from '@/lib/mushaf';
import { parseTranslation, shownTranslations, TRANSLATION_KEY } from '@/lib/translation';
import { wordLangs, WORDS_KEY } from '@/lib/words';
import { HAS_WORDS } from '@/quran/words';
import { ayahsOnPages, ayahText } from '@/quran/text';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, lineFor, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark, TafsirLink, TranslationLines } from '@/ui/dua';
import { TranslationChips } from '@/ui/TranslationChips';
import { WordByWord } from '@/ui/WordByWord';

/**
 * The reader's translation: every ayah on the pages in view, with whichever of
 * the ayah itself and the three translations are switched on.
 *
 * It shares the screen with the page rather than lying over it — the reader
 * insets the page above it, exactly as it does for the tasmee' bar — so the
 * mushaf stays in sight and the pages keep recording themselves underneath.
 * It follows every page turn, because it is given the pages rather than
 * holding its own.
 */
export function TranslationPanel({
  pages,
  height,
  bottom,
  tall,
  onToggleTall,
  onClose,
}: {
  pages: number[];
  height: number;
  /** How far up from the screen's foot it sits: the height of the bottom bar. */
  bottom: number;
  tall: boolean;
  onToggleTall: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const settings = useSettings();
  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
  const langs = shownTranslations(picked);
  const byWord = HAS_WORDS && settings.get(WORDS_KEY) === '1';
  const ayahs = ayahsOnPages(pages);

  const range = pages
    .flatMap((p) => pageInfo(p)?.surahs ?? [])
    .map((s) => `${lang === 'en' ? s.name : s.nameAr} ${s.from === s.to ? s.from : `${s.from}–${s.to}`}`)
    .join(' · ');

  return (
    <View style={[styles.panel, { height, bottom, backgroundColor: t.surface, borderTopColor: t.goldDeep }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('quran.grow')}
        onPress={onToggleTall}
        hitSlop={8}
        style={styles.grab}>
        <View style={[styles.grabBar, { backgroundColor: t.line }]} />
      </Pressable>
      <View style={[styles.head, { borderBottomColor: t.line }]}>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: t.text }, dir]}>{tr('quran.translation')}</Text>
            <Text style={[styles.range, { color: t.textDim }, dir]} numberOfLines={1}>
              {range}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('common.close')}
            hitSlop={8}
            onPress={onClose}>
            <Ionicons name={tall ? 'chevron-down' : 'close'} size={22} color={t.textDim} />
          </Pressable>
        </View>
        <View style={styles.chips}>
          <TranslationChips withAyah withWords />
        </View>
      </View>
      <ScrollView key={pages.join('-')} contentContainerStyle={styles.list}>
        {ayahs.map((ref, i) => {
          const text = ayahText(ref);
          return (
            <View
              key={`${ref.surah}:${ref.ayah}`}
              style={[styles.row, i > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <View style={[styles.num, { borderColor: t.goldDeep }]}>
                <Text style={[styles.numText, { color: t.gold }]}>{`${ref.surah}:${ref.ayah}`}</Text>
              </View>
              <View style={styles.flex}>
                {byWord ? (
                  <WordByWord ayah={ref} langs={wordLangs(langs, lang)} size={22} />
                ) : picked.includes('ayah') && text ? (
                  <ArabicBlock size={20}>
                    {text.ar}
                    <AyahMark n={ref.ayah} />
                  </ArabicBlock>
                ) : null}
                <TranslationLines ayah={ref} langs={langs} />
                <View style={styles.linkRow}>
                  <TafsirLink ayah={ref} />
                </View>
              </View>
            </View>
          );
        })}
        <Text style={[styles.foot, { color: t.textDim, lineHeight: lineFor(lang, font.xs) }, dir]}>{tr(IS_PUBLIC_EDITION ? 'quran.sourcePublic' : 'quran.source')}</Text>
        {byWord ? (
          <Text style={[styles.foot, { color: t.textDim, lineHeight: lineFor(lang, font.xs) }, dir]}>{tr(IS_PUBLIC_EDITION ? 'quran.wordsSourcePublic' : 'quran.wordsSource')}</Text>
        ) : null}
        <Text style={[styles.foot, { color: t.textDim, lineHeight: lineFor(lang, font.xs) }, dir]}>{tr('quran.records')}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  flex: { flex: 1, minWidth: 0 },
  grab: { alignSelf: 'center', paddingVertical: space.sm, paddingHorizontal: space.xl },
  grabBar: { width: 40, height: 4, borderRadius: 2 },
  head: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { fontSize: font.md, fontWeight: '700' },
  range: { fontSize: font.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  num: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1, alignSelf: 'flex-start', marginTop: 4 },
  numText: { fontFamily: fonts.mono, fontSize: font.xs, fontWeight: '700' },
  linkRow: { paddingTop: space.xs },
  foot: { fontSize: font.xs, paddingTop: space.md },
});
