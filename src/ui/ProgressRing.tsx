import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Polygon, Stop } from 'react-native-svg';

import { starPoints } from '@/lib/art';
import { useTheme } from '@/theme';

import { useSweep } from './motion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * A ring that sweeps round to its figure — the day's pages on Today, and each
 * category's share of its target on its card.
 *
 * Only a picture of a number the screen also prints, so it hides from a screen
 * reader; the figure in the middle is the readable part.
 */
export function ProgressRing({
  size,
  stroke,
  progress,
  color,
  children,
}: {
  size: number;
  stroke: number;
  /** 0–1; clamped. */
  progress: number;
  color: string;
  children?: ReactNode;
}) {
  const t = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = useSweep(Math.max(0, Math.min(1, progress)));
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - p.value),
    // A round cap on an empty ring is a stray dot.
    strokeOpacity: p.value > 0.001 ? 1 : 0,
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={styles.turned} accessibilityElementsHidden importantForAccessibility="no">
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.line} strokeWidth={stroke} />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arc}
        />
      </Svg>
      <View style={styles.middle}>{children}</View>
    </View>
  );
}

/**
 * The big orbit at the top of Tracking: how far through the range, as a
 * gold-to-green arc with a star riding at the place you have reached.
 *
 * The star is carried round on its own turning layer rather than recomputed
 * each frame, so the sweep costs one rotation.
 */
export function ProgressOrbit({
  size = 200,
  progress,
  track,
  children,
}: {
  size?: number;
  progress: number;
  /** The empty part of the ring — the hero's own line colour. */
  track: string;
  children?: ReactNode;
}) {
  const t = useTheme();
  // Night: a plain thick ring in the section's colour, with nothing riding it.
  const stroke = t.dark ? 10 : 6;
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  const p = useSweep(Math.max(0, Math.min(1, progress)), 1400);
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - p.value),
    strokeOpacity: p.value > 0.001 ? 1 : 0,
  }));
  const riding = useAnimatedStyle(() => ({ transform: [{ rotate: `${p.value * 360}deg` }] }));
  const mid = size / 2;

  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} style={styles.turned}>
        <Defs>
          <LinearGradient id="orbit" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={t.sky.gold} />
            <Stop offset="1" stopColor={t.sky.leaf} />
          </LinearGradient>
        </Defs>
        <Circle cx={mid} cy={mid} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {t.dark ? null : <Circle
          cx={mid}
          cy={mid}
          r={r - 14}
          fill="none"
          stroke={t.sky.gold}
          strokeOpacity={0.35}
          strokeWidth={1}
          strokeDasharray="2 5"
        />}
        <AnimatedCircle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          stroke="url(#orbit)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arc}
        />
      </Svg>
      {t.dark ? null : <Animated.View style={[StyleSheet.absoluteFill, riding]}>
        <Svg width={size} height={size}>
          <Polygon points={starPoints(mid, mid - r, 9)} fill={t.sky.gold} />
          <Polygon points={starPoints(mid, mid - r, 4.5)} fill="#FFF3C9" />
        </Svg>
      </Animated.View>}
      <View style={styles.middle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  turned: { transform: [{ rotate: '-90deg' }] },
  middle: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
});
