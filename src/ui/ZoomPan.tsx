import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** Far enough to read a single tajwid mark on a spread; beyond this it is mush. */
const MAX_SCALE = 5;

/** Pinching back to roughly 1 should settle at exactly 1, not 1.004. */
const SNAP_BACK_BELOW = 1.01;

type Props = {
  /** The size of what is being zoomed — a single page, or a whole spread. */
  width: number;
  height: number;
  /**
   * Changing this drops the zoom. The caller passes whatever identifies the
   * content, so recycling this view onto another page cannot leave it at 3x on
   * something the user has not pinched.
   */
  resetKey: string | number;
  /**
   * Raised when the content zooms in or back out. The reader uses it to stop the
   * pager paging, so a drag moves the page instead of turning it.
   */
  onZoomChange?: (zoomed: boolean) => void;
  children: ReactNode;
};

/**
 * Pinch-to-zoom over whatever is inside it — **one thing, transformed as one
 * thing.**
 *
 * That is the whole reason this is not part of `MushafPage`. It used to be, and
 * in dual-page mode that gave each leaf its own pinch: two fingers landing on
 * the right-hand page scaled *only* that page, about *its* own centre, so it
 * grew sideways over its neighbour while the neighbour stayed at 1. A spread
 * that overlaps itself is not a zoomed spread. Wrapping the pair means a pinch
 * scales the spread the way a magnifying glass over paper would — both leaves,
 * together, keeping the gutter between them.
 *
 * **The pan gesture is enabled only while zoomed in, and that is the other half
 * of the trick.** An always-on pan claims every swipe, and in single-page mode
 * the page covers the full width — so the pager never sees one and page turning
 * stops working. A pinch needs two fingers and can never contend with a
 * one-finger swipe, so it is safe to leave on. At scale 1 there is no live
 * one-finger gesture here at all. Once zoomed, pan takes the finger *and* the
 * reader disables paging, so the two can never fight over the same drag.
 *
 * Do not add a one-finger gesture that is live at scale 1 without composing it
 * against the pager (`simultaneousWithExternalGesture`, or RNGH's own FlatList).
 */
export function ZoomPan({ width, height, resetKey, onZoomChange, children }: Props) {
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  const report = useCallback(
    (next: boolean) => {
      setZoomed(next);
      onZoomChange?.(next);
    },
    [onZoomChange],
  );

  // Rotating, switching single/dual or recycling this cell onto another page all
  // invalidate the transform — content left at 3x on a box that just changed
  // shape is stranded off its own edges.
  useEffect(() => {
    scale.value = 1;
    startScale.value = 1;
    x.value = 0;
    y.value = 0;
    report(false);
  }, [width, height, resetKey, report, scale, startScale, x, y]);

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.value = scale.value;
    })
    .onUpdate((e) => {
      const next = Math.min(Math.max(startScale.value * e.scale, 1), MAX_SCALE);
      scale.value = next;
      // Zooming out has to pull the content back inside its own bounds, or it
      // strands off-centre with empty space along one edge.
      const limX = ((next - 1) * width) / 2;
      const limY = ((next - 1) * height) / 2;
      x.value = Math.min(Math.max(x.value, -limX), limX);
      y.value = Math.min(Math.max(y.value, -limY), limY);
    })
    .onEnd(() => {
      if (scale.value <= SNAP_BACK_BELOW) {
        scale.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
        runOnJS(report)(false);
      } else {
        runOnJS(report)(true);
      }
    });

  const pan = Gesture.Pan()
    .enabled(zoomed)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((e) => {
      const limX = ((scale.value - 1) * width) / 2;
      const limY = ((scale.value - 1) * height) / 2;
      x.value = Math.min(Math.max(startX.value + e.translationX, -limX), limX);
      y.value = Math.min(Math.max(startY.value + e.translationY, -limY), limY);
    });

  const gesture = Gesture.Simultaneous(pinch, pan);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, zoomStyle]}>{children}</Animated.View>
    </GestureDetector>
  );
}
