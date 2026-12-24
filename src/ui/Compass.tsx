import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { hapticSaved } from '@/lib/haptics';
import { easeHeading, isFacing, turnBy } from '@/lib/qibla';
import { useTheme } from '@/theme';

import { useOnBlur, useOnFocus } from './motion';

/** No reading at all after this long means the phone has no compass to give. */
const NO_SENSOR_MS = 4000;

export type CompassStatus = 'starting' | 'live' | 'denied' | 'nosensor' | 'idle';

/**
 * The phone's heading, while `active` — shared by the Qibla screen and the
 * small card on Today.
 *
 * **Location permission is asked first.** expo-location's Android heading
 * watcher sends nothing at all without it — not an error, just silence (see
 * `startHeadingUpdate` in its LocationModule) — and someone who chose their
 * city from the list may never have granted it.
 *
 * `ask: false` never shows the permission prompt: Today opens without asking
 * for anything, and the card offers a button instead.
 */
export function useCompass(active: boolean, { ask = true }: { ask?: boolean } = {}) {
  const [status, setStatus] = useState<CompassStatus>(active ? 'starting' : 'idle');
  const [heading, setHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  /** The live subscription, so a blur can stop it without waiting for a render. */
  const subRef = useRef<{ remove: () => void } | null>(null);
  useOnBlur(() => {
    subRef.current?.remove();
    subRef.current = null;
  });
  // Back in front: start again. A frozen screen never saw `active` go false,
  // so the effect below would not run again on its own.
  const [round, setRound] = useState(0);
  useOnFocus(() => setRound((n) => n + 1));

  useEffect(() => {
    if (!active) {
      setStatus('idle');
      return;
    }
    let live = true;
    let sub: { remove: () => void } | null = null;
    let eased: number | null = null;
    setStatus('starting');
    const silent = setTimeout(() => live && eased === null && setStatus('nosensor'), NO_SENSOR_MS);
    void (async () => {
      try {
        const Location = await import('expo-location');
        const perm = ask
          ? await Location.requestForegroundPermissionsAsync()
          : await Location.getForegroundPermissionsAsync();
        if (!live) return;
        if (!perm.granted) {
          clearTimeout(silent);
          setStatus('denied');
          return;
        }
        sub = await Location.watchHeadingAsync((h) => {
          if (!live) return;
          // True north when the phone knows where it is, magnetic otherwise —
          // a degree or two apart in most of the Muslim world.
          const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          if (!Number.isFinite(raw)) return;
          eased = easeHeading(eased, raw);
          setHeading(eased);
          setAccuracy(h.accuracy);
          setStatus('live');
        });
        if (!live) sub.remove();
        else subRef.current = sub;
      } catch {
        if (live) setStatus('nosensor');
      }
    })();
    return () => {
      live = false;
      clearTimeout(silent);
      sub?.remove();
      subRef.current = null;
    };
  }, [active, ask, round]);

  return { status, heading, accuracy };
}

/** A small buzz the moment the phone comes round to the qibla. */
export function useFacingHaptic(heading: number | null, bearing: number | null): boolean {
  const facing = heading !== null && bearing !== null && isFacing(heading, bearing);
  const was = useRef(false);
  useEffect(() => {
    if (facing && !was.current) void hapticSaved();
    was.current = facing;
  }, [facing]);
  return facing;
}

/**
 * The dial: it turns so its north stays on north, the Ka'bah marked on it in
 * gold at the bearing, and the phone's own direction fixed at the top in green.
 * Gold is what is fixed and green is what is yours.
 */
export function QiblaDial({ size, bearing, heading }: { size: number; bearing: number; heading: number | null }) {
  const t = useTheme();
  const r = size / 2;
  const k = size / 280;
  // Kept as a running total rather than an angle, so crossing north turns it
  // a few degrees and not a whole lap the other way.
  const spin = useRef(new Animated.Value(0)).current;
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (heading === null) return;
    const target = -heading;
    shown.current = shown.current === null ? target : shown.current + turnBy(shown.current, target);
    Animated.timing(spin, {
      toValue: shown.current,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [heading, spin]);
  const rotate = spin.interpolate({ inputRange: [-3600, 3600], outputRange: ['-3600deg', '3600deg'] });

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={size} height={size}>
          <Circle cx={r} cy={r} r={r - 2} stroke={t.line} strokeWidth={2} fill={t.surface} />
          {Array.from({ length: 72 }, (_, i) => {
            const major = i % 18 === 0;
            return (
              <Line
                key={i}
                x1={r}
                y1={6 * k}
                x2={r}
                y2={(major ? 22 : i % 2 === 0 ? 14 : 10) * k}
                stroke={major ? t.text : t.textDim}
                strokeWidth={major ? 2 : 1}
                transform={`rotate(${i * 5} ${r} ${r})`}
              />
            );
          })}
          {(['N', 'E', 'S', 'W'] as const).map((c, i) => (
            <SvgText
              key={c}
              x={r}
              y={42 * k}
              fill={c === 'N' ? t.ember : t.textDim}
              fontSize={Math.max(10, 16 * k)}
              fontWeight="700"
              textAnchor="middle"
              transform={`rotate(${i * 90} ${r} ${r})`}>
              {c}
            </SvgText>
          ))}
          <G transform={`rotate(${bearing} ${r} ${r})`}>
            <Line x1={r} y1={r} x2={r} y2={58 * k} stroke={t.gold} strokeWidth={3} strokeLinecap="round" />
            <Rect x={r - 11 * k} y={30 * k} width={22 * k} height={22 * k} rx={3} fill={t.gold} />
            <Rect x={r - 11 * k} y={36 * k} width={22 * k} height={3 * k} fill={t.onGold} />
          </G>
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Path d={`M ${r} 0 L ${r - 9 * k} ${16 * k} L ${r + 9 * k} ${16 * k} Z`} fill={t.leaf} />
        <Line x1={r} y1={16 * k} x2={r} y2={r} stroke={t.leaf} strokeWidth={2} strokeDasharray="4 5" />
        <Circle cx={r} cy={r} r={6 * k} fill={t.leaf} />
      </Svg>
    </View>
  );
}
