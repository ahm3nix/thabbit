import { StyleSheet, View } from 'react-native';

/**
 * The hizb rosette — the eight-pointed mark that sits in a mushaf's own margin
 * every quarter-hizb.
 *
 * Two squares, one turned 45°, which is how the eight-point star is constructed
 * in girih to begin with: the ornament is generated from the grid rather than
 * drawn. That makes it two Views and no SVG dependency, and it is the reason
 * this shape rather than a decorative one — it is already the notation this book
 * uses to mark your place.
 *
 * It appears in exactly two places. Interrupting a section rule, where it stands
 * in for the illuminated band above a surah heading; and at the end of a
 * progress bar, where it fills solid when the range is finished. Everything else
 * in the app is left plain so that these two read.
 */
export function Rosette({
  size = 10,
  color,
  filled = false,
}: {
  size?: number;
  color: string;
  filled?: boolean;
}) {
  const leaf = {
    position: 'absolute' as const,
    width: size,
    height: size,
    borderWidth: filled ? 0 : StyleSheet.hairlineWidth,
    borderColor: color,
    backgroundColor: filled ? color : 'transparent',
  };

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size }]}>
      <View style={leaf} />
      <View style={[leaf, styles.turned]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  turned: { transform: [{ rotate: '45deg' }] },
});
