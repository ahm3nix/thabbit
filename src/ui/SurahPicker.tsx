import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { hapticSelect } from '@/lib/haptics';
import { SURAHS, ayahCount } from '@/lib/mushafNav';
import { useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';

import { Arabic, Button } from './kit';

/** The 114, as a sheet. Opened from anywhere that needs one naming an ayah. */
export function SurahPicker({
  visible,
  current,
  onPick,
  onClose,
}: {
  visible: boolean;
  current?: number | null;
  onPick: (surahId: number) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.fill, { backgroundColor: t.bg }]}>
        <View style={styles.header}>
          <Text style={[styles.heading, { color: t.text }]}>{tr('log.whichSurah')}</Text>
          <Button label={tr('common.close')} variant="ghost" onPress={onClose} />
        </View>
        <FlatList
          data={SURAHS}
          keyExtractor={(s) => String(s.id)}
          initialNumToRender={20}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('log.surahRowA11y', { name: item.name, count: ayahCount(item.id) })}
              accessibilityState={{ selected: item.id === current }}
              onPress={() => {
                hapticSelect();
                onPick(item.id);
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: t.line },
                (pressed || item.id === current) && { backgroundColor: t.surfaceAlt },
              ]}>
              <Text style={[styles.num, { color: t.textDim }]}>{item.id}</Text>
              <View style={styles.main}>
                <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.meta, { color: t.textDim }]}>
                  {tr('log.surahMeta', { count: ayahCount(item.id), page: item.page })}
                </Text>
              </View>
              <Arabic size={font.lg}>{item.nameAr}</Arabic>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    padding: space.lg,
  },
  heading: { fontSize: font.xl, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  num: { fontSize: font.xs, width: 26, fontWeight: '700' },
  main: { flex: 1, gap: 2 },
  name: { fontSize: font.md },
  meta: { fontSize: font.xs },
});
