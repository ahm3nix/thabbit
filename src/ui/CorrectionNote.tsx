import { StyleSheet, View } from 'react-native';

import type { Correction } from '@/lib/corrections';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

/**
 * The app's own note under a text whose publisher allows no change to it: the text above stays
 * as it came, and its typing mistakes are put right here.
 */
export function CorrectionNote({ items }: { items: Correction[] }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  if (!items.length) return null;
  return (
    <View style={[styles.note, { borderTopColor: t.goldDeep }]}>
      <Text style={[styles.small, { color: t.textDim }, dir]}>{tr('corrections.title')}</Text>
      {items.map((x, i) => {
        const latin = /^[\u0000-\u024f\u2000-\u206f]*$/.test(x.old);
        return (
          <Text
            key={i}
            selectable
            style={[
              latin ? styles.latin : [lang === 'ur' ? urduText(font.md) : styles.arabic, styles.rtl],
              { color: t.text },
            ]}>
            <Text style={{ color: t.textDim }}>{x.old}</Text>
            {latin ? '  →  ' : '  ←  '}
            {x.right}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: space.md, paddingTop: space.sm, gap: space.xs },
  small: { fontSize: font.sm },
  latin: { fontSize: font.md, textAlign: 'left', writingDirection: 'ltr' },
  arabic: { fontSize: font.md, lineHeight: font.md + 12 },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
});
