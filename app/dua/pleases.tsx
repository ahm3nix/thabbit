import { StyleSheet, View } from 'react-native';

import { phraseOf, PLEASES, PLEASES_AR, PLEASES_QURAN } from '@/lib/duaContent';
import { ayahText } from '@/quran/text';
import { useLang } from '@/state/langPrefs';
import { font, space } from '@/theme';
import { ArabicBlock, pick, RichText } from '@/ui/dua';
import { Card, Label } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/** The phrase of al-Kahf 18:39, cut from the bundled text so it is never retyped. */
function quranPhrase(): string | undefined {
  return phraseOf(ayahText({ surah: PLEASES_QURAN.surah, ayah: PLEASES_QURAN.ayah })?.ar, PLEASES_QURAN);
}

/**
 * What to say when something pleases you, so that you are not the one giving
 * the eye. What is narrated is the act of praying for blessing, so the
 * wording on top is an example, and the page says so.
 */
export default function PleasesScreen() {
  const lang = useLang();
  const phrase = quranPhrase();
  return (
    <Screen>
      <View style={styles.list}>
        <Card>
          <ArabicBlock size={28}>{PLEASES_AR}</ArabicBlock>
          <RichText dim size={font.sm}>{pick(PLEASES.act, lang)}</RichText>
        </Card>
        {phrase ? (
          <Card>
            <Label>{pick(PLEASES.quran, lang)}</Label>
            <ArabicBlock size={28}>{phrase}</ArabicBlock>
            <RichText>{pick(PLEASES.body, lang)}</RichText>
            <RichText dim size={font.md}>{pick(PLEASES.teach, lang)}</RichText>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.sm },
});
