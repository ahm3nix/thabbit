import { Ionicons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';

import { starPoints } from '@/lib/art';
import { fonts, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

import { useLoop } from './motion';

/**
 * The Comet badge — chosen from twenty-six in the browser preview, 2026-10-02.
 *
 * A soft circle holds the icon (or an Arabic word); round it, a five-point star
 * trails a fading golden tail, once every five seconds. The circle takes the
 * tone — gold for what is fixed, green for the user's own counts — and the
 * comet is always gold.
 *
 * **The gold is the theme's** (`t.comet`), never a fixed hex. The first cut
 * drew it in the night gold `#F0C75E`, which vanished on the light theme's
 * frost; then in brass, which read as brown and faded — "not solid gold"
 * (2026-10-16). By day it is now a deep gold, nearly solid along the arc.
 */
export function Medal({
  size = 40,
  tone = 'gold',
  icon,
  glyph,
  word,
}: {
  size?: number;
  tone?: 'gold' | 'leaf';
  /** An Ionicons name, drawn at 42% of the badge. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** A drawn icon of the caller's own, given the colour it should take. */
  glyph?: (color: string, size: number) => ReactNode;
  /** An Arabic word in place of the icon, set in Amiri. */
  word?: string;
}) {
  const t = useTheme();
  const ink = tone === 'leaf' ? t.leaf : t.gold;
  const spin = useLoop(5000);
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  const inner = Math.round(size * 0.42);
  // A long word steps down so it stays inside the circle — مواضيع was cut off
  // at the four-letter size (2026-10-22). Letters only: harakat take no width.
  const letters = word ? word.replace(/[\u064B-\u0652\u0670]/g, '').length : 0;
  const wordScale = letters <= 4 ? 0.3 : letters === 5 ? 0.25 : 0.21;

  const middle = word ? (
    <Text
      style={[styles.word, { color: ink, fontSize: Math.round(size * wordScale), lineHeight: Math.round(size * 0.46) }]}
      numberOfLines={1}>
      {word}
    </Text>
  ) : glyph ? (
    glyph(ink, inner)
  ) : icon ? (
    <Ionicons name={icon} size={inner} color={ink} />
  ) : null;

  // Night: a still tile of the section's colour, no comet (2026-12-22).
  if (t.dark) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.box,
          { width: size, height: size, borderRadius: size * 0.32, borderWidth: 1, borderColor: `${ink}40`, backgroundColor: `${ink}24` },
        ]}>
        {middle}
      </View>
    );
  }

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <Circle cx={24} cy={24} r={17} fill={ink} fillOpacity={0.11} stroke={ink} strokeOpacity={0.45} strokeWidth={1} />
        <Circle cx={24} cy={24} r={21} fill="none" stroke={ink} strokeOpacity={0.18} strokeWidth={1} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, turning]}>
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Defs>
            {/* Across the arc's own box: clear at its tail, solid at the star. */}
            <LinearGradient id="tail" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={t.comet.arc} stopOpacity={t.comet.solid ? 0.55 : 0} />
              <Stop offset="0.7" stopColor={t.comet.arc} stopOpacity={t.comet.solid ? 0.9 : 0.6} />
              <Stop offset="1" stopColor={t.comet.arc} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Path
            d="M3 24A21 21 0 0 1 45 24"
            fill="none"
            stroke="url(#tail)"
            strokeWidth={t.comet.solid ? 3 : 2.6}
            strokeLinecap="round"
          />
          <Polygon points={starPoints(45, 24, t.comet.solid ? 3.8 : 3.4)} fill={t.comet.star} />
        </Svg>
      </Animated.View>
      {middle}
    </View>
  );
}

/**
 * A sprout — the streak's mark, in place of the fire he did not like. Two leaves
 * on a stem: something that grows a little each day you keep at it.
 */
export function SproutGlyph(color: string, size: number) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 21v-9M12 12C12 8 9 6 5 6c0 4 3 6 7 6zM12 10c0-3.5 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5zM8 21h8"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  // Explicit, so AppText's Urdu fallback leaves the Arabic word in Amiri.
  word: { fontFamily: fonts.arabic, marginTop: 2 },
});
