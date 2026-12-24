import { useIsFocused, useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import {
  cancelAnimation,
  Easing,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/**
 * A value that runs 0 → 1 over `ms`, forever, for the ornaments that move — the
 * comet round its badge, the twinkling stars, the swinging lamp.
 *
 * **Runs only while its screen is the one in front.** Three tabs of looping
 * animation kept alive behind the reader would be a battery cost for nothing
 * anyone can see, so a screen that loses focus stops its loops and starts them
 * again when it comes back. **And not at all under Reduce motion**: the value
 * stays at `rest`, so every ornament has a still pose to fall back to.
 *
 * The motion rule this replaces — one piece of motion in the whole app — was
 * lifted at his request on 2026-10-02. None of it touches the mushaf page.
 */
export function useLoop(ms: number, { reverse = false, rest = 0 } = {}): SharedValue<number> {
  const v = useSharedValue(rest);
  const focused = useIsFocused();
  const reduce = useReducedMotion();

  /*
   * Stopped on the blur *event* as well as by the effect below. Since
   * 2026-10-16 the tabs freeze on blur (`freezeOnBlur`), and a frozen screen
   * does not re-render — so `focused` turning false may never reach the effect,
   * and a loop left running on the UI thread would cost frames behind the
   * reader. The listener acts without a render.
   */
  useOnBlur(() => {
    cancelAnimation(v);
    v.value = rest;
  });
  useOnFocus(() => {
    if (reduce) return;
    cancelAnimation(v);
    v.value = 0;
    v.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, reverse);
  });

  useEffect(() => {
    if (!focused || reduce) {
      cancelAnimation(v);
      v.value = rest;
      return;
    }
    v.value = 0;
    v.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, reverse);
    return () => cancelAnimation(v);
  }, [focused, reduce, ms, reverse, rest, v]);

  return v;
}

/**
 * A value that eases 0 → `to` once, when the screen first shows it and again
 * whenever `to` changes — the rings sweeping round to their figure. Jumps
 * straight there under Reduce motion.
 */
export function useSweep(to: number, ms = 1100): SharedValue<number> {
  const v = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    v.value = reduce ? to : withTiming(to, { duration: ms, easing: Easing.out(Easing.cubic) });
  }, [to, ms, reduce, v]);
  return v;
}

/**
 * Runs `stop` the moment the screen loses focus — imperatively, from the
 * navigation event, so it works on a screen that has been frozen and will not
 * re-render until it is back in front. Outside a navigator it does nothing.
 */
export function useOnBlur(stop: () => void): void {
  useNavEvent('blur', stop);
}

/** The other half: runs `start` when the screen comes back in front. */
export function useOnFocus(start: () => void): void {
  useNavEvent('focus', start);
}

function useNavEvent(event: 'blur' | 'focus', run: () => void): void {
  const navigation = useNavigation();
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    try {
      return navigation.addListener(event, () => latest.current());
    } catch {
      return undefined;
    }
  }, [navigation, event]);
}
