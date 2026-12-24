import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { VISIONS, type Category } from '@/db/schema';
import { hapticSelect } from '@/lib/haptics';
import { useT } from '@/state/langPrefs';
import { VISION_LABEL } from '@/state/visionPrefs';
import { font, radius, space, useTheme } from '@/theme';

import { Body, Button, Chip, Label } from './kit';

/**
 * "Which category?", grouped by Seeing and Memory.
 *
 * Shared by the log sheet and the reader, which ask the same question for
 * different reasons — one before saving an ayah, one to decide where the pages
 * you read get filed. Grouping by vision is not decoration: the same name
 * commonly exists on both sides, so an ungrouped list would show two identical
 * chips.
 */
export function CategoryList({
  categories,
  selectedId,
  onSelect,
}: {
  categories: Category[];
  selectedId?: number | null;
  onSelect: (category: Category) => void;
}) {
  const tr = useT();
  if (!categories.length) return <Body dim>{tr('picker.noCategories')}</Body>;

  return (
    <>
      {VISIONS.map((v) => {
        const forVision = categories.filter((c) => c.vision === v);
        if (!forVision.length) return null;
        return (
          <View key={v} style={styles.group}>
            <Label>{tr(VISION_LABEL[v])}</Label>
            <View style={styles.chips}>
              {forVision.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  color={c.color}
                  selected={c.id === selectedId}
                  onPress={() => {
                    hapticSelect();
                    onSelect(c);
                  }}
                />
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

/**
 * The same list as a sheet, for the reader — where the question is asked
 * mid-reading and must not take the page away.
 */
export function CategoryPicker({
  visible,
  categories,
  selectedId,
  onSelect,
  onStopRecording,
  onClose,
}: {
  visible: boolean;
  categories: Category[];
  selectedId?: number | null;
  onSelect: (category: Category) => void;
  /** Offered only where recording can be turned off again — the reader. */
  onStopRecording?: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.close')}
        style={styles.backdrop}
        onPress={onClose}
      />
      <View style={[styles.sheet, { backgroundColor: t.bar, borderColor: t.line }]}>
        {/* Two different questions wearing the same sheet. Opened from the chip
            it is "change this"; opened on its own, because nothing is recording
            yet, it has to say why it is there and what happens if it is
            dismissed — a sheet that appears unbidden and explains nothing is
            read as a bug. */}
        <Text style={[styles.heading, { color: t.text }]}>
          {tr(selectedId == null ? 'picker.whereHeading' : 'picker.recordingHeading')}
        </Text>
        <Body dim>{tr(selectedId == null ? 'picker.whereBody' : 'picker.recordingBody')}</Body>
        <ScrollView contentContainerStyle={styles.list}>
          <CategoryList
            categories={categories}
            selectedId={selectedId}
            onSelect={(c) => {
              onSelect(c);
              onClose();
            }}
          />
        </ScrollView>
        {/* Only worth showing when there is something to turn off. */}
        {onStopRecording && selectedId != null ? (
          <Button
            label={tr('picker.stop')}
            icon="eye-off-outline"
            variant="ghost"
            onPress={() => {
              hapticSelect();
              onStopRecording();
              onClose();
            }}
          />
        ) : null}
        <Button label={tr('common.done')} variant="ghost" onPress={onClose} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#00000088' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '70%',
    gap: space.md,
    padding: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  heading: { fontSize: font.xl, fontWeight: '700' },
  list: { gap: space.md, paddingVertical: space.sm },
});
