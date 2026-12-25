import { memo, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { archPath, crescentPath, seededRandom, skyline, starPoints } from '@/lib/art';
import { panel, space, useTheme, type Theme } from '@/theme';

const SKYLINE = skyline();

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
 * **Nothing here moves.** Until 2026-12-24 the day header had nine motions
 * (twinkle, meteors, fireflies and so on). On his phone they kept the UI thread
 * 72% busy with nobody touching it, and he asked for the movement to go. The
 * drawing is the same, held still.
 */
export function HeroSky({
  children,
  compact = false,
  framed = false,
}: {
  children: ReactNode;
  compact?: boolean;
  /**
   * A panel within the page rather than the head of it: inside the gutters,
   * rounded all round. Tracking's orbit sits below the category chips, where a
   * bleed to the edges would look like a second screen starting.
   */
  framed?: boolean;
}) {
  const t = useTheme();
  // The glass redesign's night header: a plainer panel (2026-12-22).
  const glass = t.dark;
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
      {box ? <Sky t={t} w={box.w} h={box.h} compact={compact} /> : null}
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

/** The day header's drawing: emerald sky, stars, arch, hanging star, lit masjid and moon. */
const Sky = memo(function Sky({ t, w, h, compact }: { t: Theme; w: number; h: number; compact: boolean }) {
  const sky = t.sky;
  const gold = sky.gold;
  const stars = useMemo(() => {
    const r = seededRandom(7);
    return Array.from({ length: 70 }, () => ({
      x: r() * w,
      y: r() * h * (compact ? 1 : 0.8),
      r: 0.4 + r() * r() * 1.3,
      o: 0.3 + r() * 0.6,
      bright: r() < 0.3,
    }));
  }, [w, h, compact]);

  const aw = Math.min(320, w * 0.86);
  const x0 = (w - aw) / 2;
  const top = 12;
  const ah = h - 40 - top;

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
          <RadialGradient id="band" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#9BE8C3" stopOpacity={0.14} />
            <Stop offset="1" stopColor="#9BE8C3" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#sky)" />
        {compact ? null : <Rect x={0} y={h - 110} width={w} height={110} fill="url(#horizon)" />}
        <Ellipse cx={w * 0.5} cy={h * 0.4} rx={w * 0.7} ry={h * 0.18} fill="url(#band)" />
        {stars.map((s, i) =>
          s.bright ? (
            <G key={i}>
              <Circle cx={s.x} cy={s.y} r={s.r * 3.2 + 1} fill={gold} fillOpacity={0.14} />
              <Circle cx={s.x} cy={s.y} r={s.r + 0.6} fill={gold} fillOpacity={0.85} />
            </G>
          ) : (
            <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#FFF6DA" fillOpacity={s.o} />
          ),
        )}
        {compact ? null : (
          <>
            <Path d={archPath(x0, top, aw, ah)} fill="none" stroke={gold} strokeOpacity={0.22} strokeWidth={5} />
            <Path d={archPath(x0, top, aw, ah)} fill="none" stroke={gold} strokeWidth={1.4} />
            <Path d={archPath(x0, top, aw, ah, 14)} fill="none" stroke={gold} strokeOpacity={0.55} strokeWidth={0.7} />
            {/* The star hanging from the arch's apex. */}
            <Line x1={w / 2} y1={13} x2={w / 2} y2={35} stroke={gold} strokeOpacity={0.7} strokeWidth={0.8} />
            <Polygon points={starPoints(w / 2, 42, 11)} fill={gold} fillOpacity={0.35} />
            <Polygon points={starPoints(w / 2, 42, 5.5)} fill={gold} />
          </>
        )}
      </Svg>

      {compact ? null : (
        <Svg width={w} height={70} viewBox="0 0 400 70" preserveAspectRatio="xMidYMax slice" style={styles.skyline}>
          {/* The rim light: the same silhouette a pixel up, in gold, under the fill. */}
          <Path d={SKYLINE.path} fill={gold} fillOpacity={0.55} transform="translate(0 -1)" />
          <Path d={SKYLINE.path} fill={sky.skyline} />
          {SKYLINE.windows.map((win, i) => (
            <Rect key={i} x={win.x} y={win.y} width={win.w} height={win.h} rx={2.5} fill={gold} fillOpacity={0.8} />
          ))}
        </Svg>
      )}

      <Svg width={70} height={70} style={styles.moon}>
        <Defs>
          <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={gold} stopOpacity={0.3} />
            <Stop offset="1" stopColor={gold} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={35} cy={35} r={35} fill="url(#halo)" />
        <G transform="translate(15 15) scale(0.8333)">
          <Path d={crescentPath(22, 25, 19, 15.5, 7.5, -38)} fill={gold} />
          <Polygon points={starPoints(36, 13.5, 4.6, -60)} fill={gold} />
        </G>
      </Svg>
    </View>
  );
});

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
  moon: { position: 'absolute', top: -1, right: 7 },
});
