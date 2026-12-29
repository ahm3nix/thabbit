import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { hadeethById, useCollection } from '@/db/hadeethEnc';
import { hadeethCorrections } from '@/lib/corrections';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { CorrectionNote } from '@/ui/CorrectionNote';
import { Body, Card, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/** One hadith of the collection, with everything the source gives for it, unchanged. */
export default function CollectionHadithScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const { data: h, failed } = useCollection(() => hadeethById(Number(id), lang), `${id}:${lang}`);
  if (failed) return <Screen><Body dim>{tr('collection.failed')}</Body></Screen>;
  if (h === undefined) return <Screen><ActivityIndicator style={styles.gap} /></Screen>;
  if (h === null) return <Screen><Body dim>{tr('collection.failed')}</Body></Screen>;

  const translation = [styles.body, { color: t.text }, lang === 'ur' ? urduText(font.md) : null, dir];
  const arabic = [styles.arabic, { color: t.gold }];
  const inAr = lang === 'ar';
  return (
    <Screen>
      <Card>
        <Text selectable style={arabic}>{h.hadeeth_ar}</Text>
        {inAr ? null : <Text selectable style={translation}>{h.hadeeth}</Text>}
        <Text style={[styles.small, { color: t.textDim }, dir]}>
          {inAr ? `${h.attribution_ar} · ${h.grade_ar}` : `${h.attribution} · ${h.grade}`}
        </Text>
      </Card>
      <SectionHeader>{tr('collection.explanation')}</SectionHeader>
      <Card>
        <Text selectable style={inAr ? arabic : translation}>{inAr ? h.explanation_ar : h.explanation}</Text>
      </Card>
      {(inAr ? h.hints_ar : h.hints)?.length ? (
        <>
          <SectionHeader>{tr('collection.hints')}</SectionHeader>
          <Card>
            <View style={styles.list}>
              {(inAr ? h.hints_ar : h.hints).map((x, i) => (
                <Text key={i} selectable style={inAr ? arabic : translation}>{x}</Text>
              ))}
            </View>
          </Card>
        </>
      ) : null}
      {(inAr ? h.words_meanings_ar : h.words_meanings)?.length ? (
        <>
          <SectionHeader>{tr('collection.words')}</SectionHeader>
          <Card>
            <View style={styles.list}>
              {(inAr ? h.words_meanings_ar : h.words_meanings)!.map((w, i) => (
                <Text key={i} selectable style={inAr ? arabic : translation}>{`${w.word}: ${w.meaning}`}</Text>
              ))}
            </View>
          </Card>
        </>
      ) : null}
      <CorrectionNote items={hadeethCorrections(Number(id), lang)} />
      <Text style={[styles.small, styles.gap, { color: t.textDim }, dir]}>{tr('collection.source')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: space.lg },
  arabic: { fontFamily: fonts.arabicBold, fontSize: font.lg, lineHeight: font.lg + 18, textAlign: 'right', writingDirection: 'rtl' },
  body: { fontSize: font.md, lineHeight: font.md + 9, marginTop: space.sm },
  small: { fontSize: font.xs, marginTop: space.sm },
  list: { gap: space.sm },
});
