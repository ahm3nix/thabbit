import { memo, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { archLength, archPath, crescentPath, seededRandom, skyline, starPoints } from '@/lib/art';
import { panel, space, useTheme, type Theme } from '@/theme';

import { useLoop, useSweep } from './motion';

const SKYLINE = skyline();
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);

/**
 * The header the redesign is built around — settled in the browser preview,
 * 2026-10-02, over four rounds of his comments.
 *
 * A sky of its own (a violet-and-teal nebula by night, deep emerald by day, so
 * the header stays dark-ground on the light theme), a mihrab arch framing
 * whatever the screen puts in it, a five-point star hanging from the apex, a
 * masjid skyline with lit windows along the foot, the Pakistan crescent and
 * star in the corner, twinkling stars and the odd shooting star.
 *
 * `compact` drops the arch, lamp and skyline — Library's and Tracking's headers,
 * which hold a line of text or the progress orbit rather than the date.
 *
 * Everything moving here goes through `useLoop`, so it stops when the tab is
 * not in front and never runs under Reduce motion.
 *
 * **All nine motions, at his pick (2026-10-03).** The first version moved too
 * softly to notice — "there is no motion" — so the preview offered nine and he
 * took every one: a bright twinkle, a meteor shower, a glowing moon, a glint
 * along the arch, a wide-swinging lamp, flickering windows, drifting clouds,
 * fireflies, and depth on scroll.
 */
export function HeroSky({
  children,
  compact = false,
  framed = false,
  scrollY,
  scenery = false,
}: {
  children: ReactNode;
  compact?: boolean;
  /**
   * A panel within the page rather than the head of it: inside the gutters,
   * rounded all round. Tracking's orbit sits below the category chips, where a
   * bleed to the edges would look like a second screen starting.
   */
  framed?: boolean;
  /** The page's scroll, for the depth effect. Only Today's header has one. */
  scrollY?: SharedValue<number>;
  /** Keep the moving sky at night too: the public reader's sideways page, his pick of 2026-10-29. */
  scenery?: boolean;
}) {
  const t = useTheme();
  // The glass redesign's night header: a still panel. Everything that moved is
  // the day theme's alone (2026-12-22).
  const glass = t.dark && !scenery;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!box || Math.abs(box.w - width) > 1 || Math.abs(box.h - height) > 1) setBox({ w: width, h: height });
  };

  if (glass) {
    return (
      <View onLayout={onLayout} style={[panel(t), styles.glass, { boxShadow: t.shadow }]}>
        {box ? <StillSky t={t} w={box.w} h={box.h} compact={compact} /> : null}
        <View style={[styles.content, compact ? styles.contentCompact : styles.contentGlass]}>{children}</View>
      </View>
    );
  }

  return (
    <View
      onLayout={onLayout}
      style={[
        framed ? styles.framed : styles.hero,
        { borderColor: `${t.sky.gold}59` },
        compact ? styles.compact : styles.full,
      ]}>
      {box ? <Sky t={t} w={box.w} h={box.h} compact={compact} scrollY={scrollY} /> : null}
      <View style={[styles.content, compact ? styles.contentCompact : styles.contentFull]}>{children}</View>
    </View>
  );
}

/** The night header's quiet drawing: a faint masjid along the foot and a thin moon. No motion. */
const StillSky = memo(function StillSky({ t, w, h, compact }: { t: Theme; w: number; h: number; compact: boolean }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {compact ? null : (
        <Svg width={w} height={70} viewBox="0 0 400 70" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', left: 0, top: h - 71 }}>
          <Path d={SKYLINE.path} fill="#FFFFFF" fillOpacity={0.07} />
        </Svg>
      )}
      <Svg width={34} height={34} viewBox="0 0 48 48" style={styles.stillMoon}>
        <Path d={crescentPath(22, 25, 19, 15.5, 7.5, -38)} fill={t.sky.gold} fillOpacity={0.85} />
        <Polygon points={starPoints(36, 13.5, 4.6, -60)} fill={t.sky.gold} fillOpacity={0.85} />
      </Svg>
    </View>
  );
});

const Sky = memo(function Sky({
  t,
  w,
  h,
  compact,
  scrollY,
}: {
  t: Theme;
  w: number;
  h: number;
  compact: boolean;
  scrollY?: SharedValue<number>;
}) {
  const sky = t.sky;
  const stars = useMemo(() => {
    const r = seededRandom(sky.kind === 'nebula' ? 11 : 7);
    const n = sky.kind === 'nebula' ? 34 : 70;
    return Array.from({ length: n }, () => ({
      x: r() * w,
      y: r() * h * (compact ? 1 : 0.8),
      r: 0.4 + r() * r() * 1.3,
      o: 0.3 + r() * 0.6,
      g: Math.floor(r() * 4),
    }));
  }, [w, h, compact, sky.kind]);

  const twinkle = useLoop(3200);
  const shown = useSweep(1, 1400);

  // Depth on scroll: the far sky sinks more slowly than the page scrolls past
  // it, the skyline rises a little, the moon lags most. Only Today passes a
  // scroll value; elsewhere these stay put.
  const still = useSharedValue(0);
  const y = scrollY ?? still;
  const far = useAnimatedStyle(() => ({ transform: [{ translateY: clampY(y.value, h) * 0.45 }] }));
  const near = useAnimatedStyle(() => ({ transform: [{ translateY: -clampY(y.value, h) * 0.12 }] }));
  const moonDepth = useAnimatedStyle(() => ({ transform: [{ translateY: clampY(y.value, h) * 0.6 }] }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="sky" cx="50%" cy="0%" rx="90%" ry="120%" fx="50%" fy="0%">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.55" stopColor={sky.mid} />
            <Stop offset="1" stopColor={sky.bottom} />
          </RadialGradient>
          <RadialGradient id="horizon" cx="50%" cy="100%" r="60%">
            <Stop offset="0" stopColor={sky.leaf} stopOpacity={0.32} />
            <Stop offset="1" stopColor={sky.leaf} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#sky)" />
        {compact ? null : <Rect x={0} y={h - 110} width={w} height={110} fill="url(#horizon)" />}
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, far]}>
        <Clouds w={w} h={h} kind={sky.kind} />
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          {stars
            .filter((s) => s.g === 0)
            .map((s, i) => (
              <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#FFF6DA" fillOpacity={s.o} />
            ))}
        </Svg>
        {[1, 2, 3].map((g) => (
          <Twinkle key={g} phase={g / 3} value={twinkle} w={w} h={h}>
            {stars
              .filter((s) => s.g === g)
              .map((s, i) => (
                <G key={i}>
                  {/* A halo, so the brightest moment reads as a glint rather than a dot. */}
                  <Circle cx={s.x} cy={s.y} r={s.r * 3.2 + 1} fill={sky.gold} fillOpacity={0.18} />
                  <Circle cx={s.x} cy={s.y} r={s.r + 0.6} fill={sky.gold} />
                </G>
              ))}
          </Twinkle>
        ))}
      </Animated.View>

      <MeteorShower w={w} gold={sky.gold} />

      {compact ? null : (
        <>
          <Fireflies w={w} h={h} gold={sky.gold} />
          <ArchLayer w={w} h={h} gold={sky.gold} shown={shown} />
          <Lamp x={w / 2} gold={sky.gold} />
          <Animated.View style={[styles.skyline, { width: w, height: 70 }, near]}>
            <Svg width={w} height={70} viewBox="0 0 400 70" preserveAspectRatio="xMidYMax slice">
              {/* The rim light: the same silhouette a pixel up, in gold, under the fill. */}
              <Path d={SKYLINE.path} fill={sky.gold} fillOpacity={0.55} transform="translate(0 -1)" />
              <Path d={SKYLINE.path} fill={sky.skyline} />
            </Svg>
            <Windows w={w} gold={sky.gold} />
          </Animated.View>
        </>
      )}

      <Animated.View style={[styles.moon, moonDepth]}>
        <Moon gold={sky.gold} />
      </Animated.View>
    </View>
  );
});

function clampY(v: number, h: number): number {
  'worklet';
  return Math.min(Math.max(v, 0), h);
}

/** 0..1 → a smooth -1..1 swing, with a phase so layers do not move together. */
function wave(v: number, phase: number): number {
  'worklet';
  return Math.sin(2 * Math.PI * (v + phase));
}

function frac(v: number): number {
  'worklet';
  return v - Math.floor(v);
}

function Twinkle({
  phase,
  value,
  w,
  h,
  children,
}: {
  phase: number;
  value: SharedValue<number>;
  w: number;
  h: number;
  children: ReactNode;
}) {
  // From almost nothing to full, so the twinkle can be seen from arm's length
  // — the 0.25–0.9 it ran at first was reported as "no motion".
  const style = useAnimatedStyle(() => ({ opacity: 0.05 + 0.95 * (0.5 + 0.5 * wave(value.value, phase)) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={w} height={h}>{children}</Svg>
    </Animated.View>
  );
}

/**
 * The nebula, drifting: each cloud its own layer, wandering a slow ellipse and
 * swelling as it goes. By day, the one pale band does the same.
 */
function Clouds({ w, h, kind }: { w: number; h: number; kind: 'nebula' | 'emerald' }) {
  const drift = useLoop(16000);
  if (kind !== 'nebula') {
    return <Cloud drift={drift} phase={0} w={w} h={h} cx={w * 0.5} cy={h * 0.4} rx={w * 0.7} ry={h * 0.18} color="#9BE8C3" opacity={0.14} />;
  }
  return (
    <>
      <Cloud drift={drift} phase={0} w={w} h={h} cx={w * 0.2} cy={h * 0.3} rx={w * 0.38} ry={h * 0.32} color="#9450D2" opacity={0.5} />
      <Cloud drift={drift} phase={0.35} w={w} h={h} cx={w * 0.82} cy={h * 0.18} rx={w * 0.34} ry={h * 0.34} color="#1F9FC4" opacity={0.42} />
      <Cloud drift={drift} phase={0.7} w={w} h={h} cx={w * 0.55} cy={h * 0.62} rx={w * 0.3} ry={h * 0.26} color="#C93F66" opacity={0.3} />
    </>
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
  const id = `cloud${Math.round(phase * 100)}`;
  const style = useAnimatedStyle(() => ({
    opacity: 0.65 + 0.35 * wave(drift.value, phase + 0.25),
    transform: [
      { translateX: wave(drift.value, phase) * w * 0.12 },
      { translateY: wave(drift.value, phase + 0.25) * h * 0.08 },
      { scale: 1 + 0.15 * wave(drift.value, phase + 0.5) },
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

function ArchLayer({ w, h, gold, shown }: { w: number; h: number; gold: string; shown: SharedValue<number> }) {
  const aw = Math.min(320, w * 0.86);
  const x0 = (w - aw) / 2;
  const top = 12;
  const ah = h - 40 - top;
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  const d = archPath(x0, top, aw, ah);
  const len = archLength(aw, ah);
  // A gold glint running up one side, over the apex and down the other.
  const run = useLoop(4500);
  const glint = useAnimatedProps(() => ({ strokeDashoffset: len * 1.08 * (1 - run.value) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Svg width={w} height={h}>
        <Path d={d} fill="none" stroke={gold} strokeOpacity={0.22} strokeWidth={5} />
        <Path d={d} fill="none" stroke={gold} strokeWidth={1.4} />
        <Path d={archPath(x0, top, aw, ah, 14)} fill="none" stroke={gold} strokeOpacity={0.55} strokeWidth={0.7} />
        <AnimatedPath
          d={d}
          fill="none"
          stroke={gold}
          strokeOpacity={0.45}
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={[len * 0.08, len]}
          animatedProps={glint}
        />
        <AnimatedPath
          d={d}
          fill="none"
          stroke="#FFF3C9"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeDasharray={[len * 0.08, len]}
          animatedProps={glint}
        />
      </Svg>
    </Animated.View>
  );
}

/** The star hanging from the arch's apex: a wide swing, and a glow that breathes. */
function Lamp({ x, gold }: { x: number; gold: string }) {
  const swing = useLoop(3400, { reverse: true, rest: 0.5 });
  const pulse = useLoop(1700, { reverse: true, rest: 0.5 });
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-13 + 26 * Easing.inOut(Easing.sin)(swing.value)}deg` }],
  }));
  const glow = useAnimatedProps(() => ({ fillOpacity: 0.12 + 0.45 * pulse.value }));
  return (
    <Animated.View style={[styles.lamp, { left: x - 12 }, style]}>
      <Svg width={24} height={44}>
        <Line x1={12} y1={0} x2={12} y2={22} stroke={gold} strokeOpacity={0.7} strokeWidth={0.8} />
        <AnimatedPolygon points={starPoints(12, 29, 11)} fill={gold} animatedProps={glow} />
        <Polygon points={starPoints(12, 29, 5.5)} fill={gold} />
      </Svg>
    </Animated.View>
  );
}

/** Three shooting stars on one clock, a third of a turn apart. */
function MeteorShower({ w, gold }: { w: number; gold: string }) {
  const v = useLoop(4600);
  return (
    <>
      <Meteor v={v} offset={0} top={22} left={-100} length={90} w={w} gold={gold} />
      <Meteor v={v} offset={0.33} top={48} left={-60} length={70} w={w} gold={gold} />
      <Meteor v={v} offset={0.67} top={8} left={-140} length={110} w={w} gold={gold} />
    </>
  );
}

function Meteor({
  v,
  offset,
  top,
  left,
  length,
  w,
  gold,
}: {
  v: SharedValue<number>;
  offset: number;
  top: number;
  left: number;
  length: number;
  w: number;
  gold: string;
}) {
  const style = useAnimatedStyle(() => {
    const f = frac(v.value + offset);
    const p = f < 0.72 ? 0 : (f - 0.72) / 0.28;
    const opacity = f < 0.72 ? 0 : p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
    return {
      opacity,
      transform: [{ translateX: p * (w * 1.3) }, { translateY: p * w * 0.36 }, { rotate: '16deg' }],
    };
  });
  const id = `trail${Math.round(offset * 100)}`;
  return (
    <Animated.View style={[styles.shoot, { top, left, width: length }, style]}>
      <Svg width={length} height={2}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={gold} stopOpacity={0} />
            <Stop offset="1" stopColor={gold} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={length} height={2} rx={1} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const MOTES = Array.from({ length: 14 }, (_, k) => ({
  left: ((k * 29) % 92) + 4,
  phase: k / 14,
  dx: (k % 2 ? 1 : -1) * (6 + (k % 4) * 4),
  size: 2 + (k % 3) * 0.6,
}));

/** Gold specks rising out of the masjid and fading as they go. */
function Fireflies({ w, h, gold }: { w: number; h: number; gold: string }) {
  const v = useLoop(6500);
  return (
    <>
      {MOTES.map((m, i) => (
        <Mote key={i} v={v} m={m} x={(m.left / 100) * w} h={h} gold={gold} />
      ))}
    </>
  );
}

function Mote({
  v,
  m,
  x,
  h,
  gold,
}: {
  v: SharedValue<number>;
  m: (typeof MOTES)[number];
  x: number;
  h: number;
  gold: string;
}) {
  const style = useAnimatedStyle(() => {
    const f = frac(v.value + m.phase);
    return {
      opacity: f < 0.15 ? (f / 0.15) * 0.9 : (0.9 * (1 - f)) / 0.85,
      transform: [{ translateX: f * m.dx }, { translateY: -f * Math.min(170, h * 0.6) }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.mote,
        {
          left: x,
          width: m.size,
          height: m.size,
          borderRadius: m.size,
          backgroundColor: gold,
          boxShadow: `0 0 6px ${gold}`,
        },
        style,
      ]}
    />
  );
}

/** The skyline's lit windows, in three sets that flicker out of step. */
function Windows({ w, gold }: { w: number; gold: string }) {
  const v = useLoop(2600);
  return (
    <>
      {[0, 1, 2].map((g) => (
        <WindowSet key={g} v={v} set={g} w={w} gold={gold} />
      ))}
    </>
  );
}

function WindowSet({ v, set, w, gold }: { v: SharedValue<number>; set: number; w: number; gold: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + 0.55 * (0.5 + 0.5 * wave(v.value * (set === 1 ? 2 : 1), set / 3)),
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={w} height={70} viewBox="0 0 400 70" preserveAspectRatio="xMidYMax slice">
        {SKYLINE.windows
          .filter((_, i) => i % 3 === set)
          .map((win, i) => (
            <Rect key={i} x={win.x} y={win.y} width={win.w} height={win.h} rx={2.5} fill={gold} fillOpacity={0.9} />
          ))}
      </Svg>
    </Animated.View>
  );
}

/** The crescent and star, breathing a halo and rocking a little. */
function Moon({ gold }: { gold: string }) {
  const v = useLoop(3400, { reverse: true });
  const body = useAnimatedStyle(() => {
    const e = Easing.inOut(Easing.sin)(v.value);
    return { transform: [{ rotate: `${7 * e}deg` }, { scale: 1 + 0.09 * e }] };
  });
  const halo = useAnimatedStyle(() => ({ opacity: 0.25 + 0.6 * Easing.inOut(Easing.sin)(v.value) }));
  return (
    <View style={styles.moonBox}>
      <Animated.View style={[StyleSheet.absoluteFill, halo]}>
        <Svg width={70} height={70}>
          <Defs>
            <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={gold} stopOpacity={0.55} />
              <Stop offset="1" stopColor={gold} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={35} cy={35} r={35} fill="url(#halo)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.moonBody, body]}>
        <Svg width={40} height={40} viewBox="0 0 48 48">
          <Path d={crescentPath(22, 25, 19, 15.5, 7.5, -38)} fill={gold} />
          <Polygon points={starPoints(36, 13.5, 4.6, -60)} fill={gold} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: -space.lg,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    borderBottomWidth: 1,
    overflow: 'hidden',
  },
  framed: { borderRadius: 22, borderWidth: 1, overflow: 'hidden' },
  glass: { overflow: 'hidden', justifyContent: 'center' },
  contentGlass: { paddingTop: 26, paddingBottom: 44 },
  stillMoon: { position: 'absolute', top: 16, right: 16 },
  full: { minHeight: 260 },
  compact: { minHeight: 140 },
  content: { alignItems: 'center', gap: 4, paddingHorizontal: space.lg },
  // Clear of the lamp at the top and the skyline at the foot.
  contentFull: { paddingTop: 66, paddingBottom: 84 },
  contentCompact: { paddingVertical: 22 },
  skyline: { position: 'absolute', left: 0, bottom: 0 },
  // The halo box is 70 square; the 40px moon sits at its centre, where the
  // moon alone used to sit 14 from the top and 22 from the right.
  moon: { position: 'absolute', top: -1, right: 7 },
  moonBox: { width: 70, height: 70, alignItems: 'center', justifyContent: 'center' },
  moonBody: { width: 40, height: 40 },
  lamp: { position: 'absolute', top: 13, width: 24, height: 44, transformOrigin: 'top' },
  shoot: { position: 'absolute', height: 2 },
  mote: { position: 'absolute', bottom: 20 },
});
