import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { type Vision } from '@/db/schema';
import { hapticSelect } from '@/lib/haptics';
import { VISIONS } from '@/db/schema';
import { useLang, useT } from '@/state/langPrefs';
import { VISION_ICON, VISION_LABEL, VISION_LABEL_AR } from '@/state/visionPrefs';
import { font, panel, picked, radius, space, useTheme } from '@/theme';
import { Arabic } from './kit';

/**
 * The two main categories, side by side at the top of the screen.
 *
 * Seeing and Memory are the only fixed categories in the app; everything under
 * them is the user's own. They are a switch rather than a filter chip because
 * you are always in exactly one of them — there is no "both" to fall back to.
 *
 * Gold rather than green: these two are part of the frame the app puts around
 * the Qur'an, not part of what the user has done. Green is reserved for that.
 */
export function VisionSwitch({
  value,
  onChange,
  hadith,
  onHadith,
}: {
  value: Vision;
  onChange: (v: Vision) => void;
  /**
   * Tracking's third side, hadith (2026-10-28: "add hadith tracking to
   * tracking just like Quran"). Only Tracking passes these; picking Hadith
   * leaves the saved Seeing/Memory side as it was.
   */
  hadith?: boolean;
  onHadith?: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const arabicUi = useLang() === 'ar';
  const on = picked(t, t.gold, t.onGold);
  const round = t.dark ? { borderRadius: radius.pill } : null;
  return (
    <View style={[styles.track, { backgroundColor: t.surfaceAlt, borderColor: t.line }, t.dark && { ...panel(t), borderRadius: radius.pill }]}>
      {VISIONS.map((v) => {
        const active = v === value && !hadith;
        return (
          <Pressable
            key={v}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tr(VISION_LABEL[v])}
            onPress={() => {
              if (!active) {
                onChange(v);
                hapticSelect();
              }
            }}
            style={({ pressed }) => [
              styles.half,
              onHadith && styles.third,
              round,
              active && { backgroundColor: on.fill },
              pressed && !active && { backgroundColor: t.surface },
            ]}>
            <Ionicons
              name={VISION_ICON[v]}
              size={16}
              color={active ? (t.dark ? t.gold : on.ink) : t.textDim}
            />
            <Text style={[styles.label, onHadith && styles.labelThird, { color: active ? on.ink : t.textDim }]} numberOfLines={1}>
              {tr(VISION_LABEL[v])}
            </Text>
            {/* The Arabic term is shown beside the English label because these
                are the words these two sides are actually called by. In an
                Arabic interface the label *is* that word, so showing it twice
                would just be repetition. */}
            {arabicUi ? null : (
              <Arabic size={onHadith ? font.sm : font.md} color={active ? on.ink : t.textDim}>
                {VISION_LABEL_AR[v]}
              </Arabic>
            )}
          </Pressable>
        );
      })}
      {onHadith ? (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: !!hadith }}
          accessibilityLabel={tr('htrack.todaySection')}
          onPress={() => {
            if (!hadith) {
              onHadith();
              hapticSelect();
            }
          }}
          style={({ pressed }) => [
            styles.half,
            styles.third,
            round,
            hadith && { backgroundColor: on.fill },
            pressed && !hadith && { backgroundColor: t.surface },
          ]}>
          <Ionicons name="book-outline" size={16} color={hadith ? (t.dark ? t.gold : on.ink) : t.textDim} />
          <Text style={[styles.label, styles.labelThird, { color: hadith ? on.ink : t.textDim }]} numberOfLines={1}>{tr('htrack.todaySection')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  half: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    borderRadius: radius.md - 2,
  },
  // Three to a row on Tracking: the same parts, closer together.
  third: { gap: space.xs, paddingHorizontal: 2 },
  label: { fontSize: font.sm, fontWeight: '700', letterSpacing: 0.4 },
  labelThird: { fontSize: font.xs },
});
