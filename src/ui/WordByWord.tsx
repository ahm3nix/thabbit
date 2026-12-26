import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { wordsOf, type WordLang } from '@/lib/words';
import { ayahText, type AyahRef } from '@/quran/text';
import { surahWords } from '@/quran/words';
import { font, fonts, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark } from '@/ui/dua';

/** One ayah with the meaning of each word beneath it, running right to left. */
export function WordByWord({ ayah, langs, size = 24 }: { ayah: AyahRef; langs: readonly WordLang[]; size?: number }) {
  const t = useTheme();
  const text = ayahText(ayah);
  const words = useMemo(
    () => (text ? wordsOf(text.ar, surahWords(ayah.surah), ayah.ayah) : undefined),
    [text, ayah.surah, ayah.ayah],
  );
  if (!text) return null;
  if (!words) {
    return (
      <ArabicBlock size={size}>
        {text.ar}
        <AyahMark n={ayah.ayah} />
      </ArabicBlock>
    );
  }
  return (
    <View style={styles.row}>
      {words.map((w, i) => (
        <View
          key={i}
          accessible
          accessibilityLabel={[w.ar, ...langs.map((l) => w[l])].join(', ')}
          style={styles.word}>
          <Text style={[styles.ar, { color: t.gold, fontSize: size, lineHeight: Math.round(size * 1.8) }]}>
            {w.ar}
            {i === words.length - 1 ? <AyahMark n={ayah.ayah} /> : null}
          </Text>
          {langs.map((l) => (
            <Text
              key={l}
              style={[
                styles.meaning,
                { color: t.text },
                l === 'ur' && styles.ur,
              ]}>
              {w[l]}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', columnGap: space.md, rowGap: space.sm },
  word: { alignItems: 'center', maxWidth: 130 },
  ar: { fontFamily: fonts.arabicBold, textAlign: 'center', writingDirection: 'rtl' },
  ur: { ...urduText(font.sm), writingDirection: 'rtl' },
  meaning: { fontSize: font.xs, textAlign: 'center' },
});
