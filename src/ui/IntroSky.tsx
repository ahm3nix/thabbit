import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { seededRandom, skyline } from '@/lib/art';
import { type Theme } from '@/theme';

const SKYLINE = skyline();

/**
 * The title card's sky — "Night sky", his pick of five in the browser preview
 * on 2026-10-03, when he asked for the plain black card to look like more.
 *
 * The header's own sky, full screen: the nebula drifting, stars twinkling, a
 * green glow on the horizon and the masjid along the foot, lit. By day it is
 * the header's emerald, as Today's is.
 *
 * Its own loops rather than `useLoop`: the card is drawn by `Boot`, before the
 * navigator exists, and `useLoop` asks the navigator whether its screen is in
 * front. Reduce motion is still honoured — the sky is then simply still.
 */
export function IntroSky({ t }: { t: Theme }) {
  const { width: w, height: h } = useWindowDimensions();
  const sky = t.sky;
  const reduce = useReducedMotion();
  const twinkle = useSharedValue(0);
  const drift = useSharedValue(0);
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) });
    if (reduce) return;
    twinkle.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
    drift.value = withRepeat(withTiming(1, { duration: 14000, easing: Easing.linear }), -1, false);
    return () => {
      cancelAnimation(twinkle);
      cancelAnimation(drift);
    };
  }, [reduce, twinkle, drift, shown]);

  const stars = useMemo(() => {
    const r = seededRandom(23);
    return Array.from({ length: 70 }, () => ({
      x: r() * w,
      y: r() * h * 0.82,
      r: 0.5 + r() * r() * 1.4,
      g: Math.floor(r() * 3),
    }));
  }, [w, h]);

  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  const skyH = Math.min(110, w * 0.26);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]} pointerEvents="none">
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="isky" cx="50%" cy="0%" rx="120%" ry="80%" fx="50%" fy="0%">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.55" stopColor={sky.mid} />
            <Stop offset="1" stopColor={sky.bottom} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#isky)" />
      </Svg>

      {sky.kind === 'nebula' ? (
        <>
          <Cloud drift={drift} phase={0} w={w} h={h} cx={w * 0.15} cy={h * 0.24} rx={w * 0.6} ry={h * 0.22} color="#9450D2" opacity={0.5} />
          <Cloud drift={drift} phase={0.35} w={w} h={h} cx={w * 0.9} cy={h * 0.12} rx={w * 0.55} ry={h * 0.22} color="#1F9FC4" opacity={0.42} />
          <Cloud drift={drift} phase={0.7} w={w} h={h} cx={w * 0.5} cy={h * 0.55} rx={w * 0.5} ry={h * 0.16} color="#C93F66" opacity={0.28} />
        </>
      ) : (
        <Cloud drift={drift} phase={0} w={w} h={h} cx={w * 0.5} cy={h * 0.35} rx={w * 0.5} ry={h * 0.14} color="#9BE8C3" opacity={0.16} />
      )}

      {[0, 1, 2].map((g) => (
        <Twinkle key={g} value={twinkle} phase={g / 3} w={w} h={h}>
          {stars
            .filter((s) => s.g === g)
            .map((s, i) => (
              <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={sky.gold} />
            ))}
        </Twinkle>
      ))}

      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        {/* Defined here, in the drawing that uses it: from another Svg it is not found, and the band came out black. */}
        <Defs>
          <RadialGradient id="ihorizon" cx="50%" cy="100%" r="60%">
            <Stop offset="0" stopColor={sky.leaf} stopOpacity={0.35} />
            <Stop offset="1" stopColor={sky.leaf} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={h - 200} width={w} height={200} fill="url(#ihorizon)" />
      </Svg>
      <View style={[styles.skyline, { width: w, height: skyH }]}>
        <Svg width={w} height={skyH} viewBox="0 0 400 70" preserveAspectRatio="xMidYMax slice">
          <Path d={SKYLINE.path} fill={sky.gold} fillOpacity={0.55} transform="translate(0 -1)" />
          <Path d={SKYLINE.path} fill={sky.skyline} />
          {SKYLINE.windows.map((win, i) => (
            <Rect key={i} x={win.x} y={win.y} width={win.w} height={win.h} rx={2.5} fill={sky.gold} fillOpacity={0.85} />
          ))}
        </Svg>
      </View>
    </Animated.View>
  );
}

function wave(v: number, phase: number): number {
  'worklet';
  return Math.sin(2 * Math.PI * (v + phase));
}

function Twinkle({
  value,
  phase,
  w,
  h,
  children,
}: {
  value: SharedValue<number>;
  phase: number;
  w: number;
  h: number;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => ({ opacity: 0.15 + 0.85 * (0.5 + 0.5 * wave(value.value, phase)) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={w} height={h}>{children}</Svg>
    </Animated.View>
  );
}

function Cloud({
  drift,
  phase,
  w,
  h,
  cx,
  cy,
  rx,
  ry,
  color,
  opacity,
}: {
  drift: SharedValue<number>;
  phase: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  color: string;
  opacity: number;
}) {
  const id = `icloud${Math.round(phase * 100)}`;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: wave(drift.value, phase) * w * 0.1 },
      { translateY: wave(drift.value, phase + 0.25) * h * 0.04 },
      { scale: 1 + 0.12 * wave(drift.value, phase + 0.5) },
    ],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={w} height={h}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  skyline: { position: 'absolute', left: 0, bottom: 0 },
});
