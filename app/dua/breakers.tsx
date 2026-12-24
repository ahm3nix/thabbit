import { StyleSheet, View } from 'react-native';

import { BREAKERS } from '@/lib/duaContent';
import { useLang, useTextDir } from '@/state/langPrefs';
import { font, fonts, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { localRef, pick, RichText } from '@/ui/dua';
import { Card } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/** The source line under the four, with its three subjects named in the interface language. */
const SOURCES = {
  en: 'Amulets — Aḥmad 17422. Fortune-tellers — Muslim 2230. Nushrah — Abū Dāwūd 3868.',
  ar: 'التمائم — Aḥmad 17422. العرّافون — Muslim 2230. النُّشرة — Abū Dāwūd 3868.',
  ur: 'تعویذ — Aḥmad 17422. نجومی — Muslim 2230. نُشرہ — Abū Dāwūd 3868.',
};

/** Four things that undo the ruqyah. Numbered, because the PDF numbers them. */
export default function BreakersScreen() {
  const t = useTheme();
  const lang = useLang();
  const dir = useTextDir();
  return (
    <Screen>
      <View style={styles.list}>
        {BREAKERS.map(({ h, b }, i) => (
          <Card key={i}>
            <View style={styles.head}>
              <Text style={[styles.num, { color: t.ember }]}>{i + 1}</Text>
              <Text style={[styles.title, { color: t.text }, dir]}>{pick(h, lang)}</Text>
            </View>
            <RichText>{pick(b, lang)}</RichText>
          </Card>
        ))}
        <Text style={[styles.src, { color: t.textDim }, dir]}>{localRef(SOURCES[lang], lang)}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  num: { fontFamily: fonts.mono, fontSize: font.lg, fontWeight: '700' },
  title: { flex: 1, fontSize: font.md, fontWeight: '600' },
  src: { fontSize: font.sm },
});
