import { StyleSheet, View } from 'react-native';

import { ABOUT, RUQYAH_SOURCES } from '@/lib/duaContent';
import { useLang, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, pick, RichText } from '@/ui/dua';
import { Card, Label, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/** Why the routine is called what it is, and where every item in it comes from. */
export default function AboutRuqyahScreen() {
  const t = useTheme();
  const lang = useLang();
  const dir = useTextDir();
  return (
    <Screen>
      <View style={styles.top}>
        <Card>
          <ArabicBlock size={34} center>
            الرُّقْيَة الْمَأْثُورَة
          </ArabicBlock>
          <View style={styles.center}>
            <Label>{pick(ABOUT.sub, lang)}</Label>
          </View>
        </Card>
      </View>

      <SectionHeader>{pick(ABOUT.why, lang)}</SectionHeader>
      <Card>
        {(ABOUT.body[lang] ?? ABOUT.body.en).map((p, i) => (
          <RichText key={i}>{p}</RichText>
        ))}
      </Card>
      <View style={styles.note}>
        <RichText dim size={font.sm}>{pick(ABOUT.every, lang)}</RichText>
      </View>

      <SectionHeader>{pick(ABOUT.whereFrom, lang)}</SectionHeader>
      <Card>
        {RUQYAH_SOURCES.map((r, i) => {
          const [what, where] = r[lang] ?? r.en;
          return (
            <View key={i} style={[styles.row, i > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.what, { color: t.text }, dir]}>{what}</Text>
              <RichText dim size={font.sm}>{where}</RichText>
            </View>
          );
        })}
      </Card>
      <View style={styles.note}>
        <RichText dim size={font.sm}>{pick(ABOUT.closing, lang)}</RichText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: space.sm },
  center: { alignItems: 'center' },
  note: { marginTop: space.md },
  row: { gap: 2, paddingVertical: space.sm },
  what: { fontSize: font.sm, fontWeight: '600' },
});
