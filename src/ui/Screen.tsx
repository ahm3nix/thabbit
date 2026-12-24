import { type ReactNode, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ground, space, useTheme } from '@/theme';

import { useTabInset } from './tabInset';

type Props = {
  /** Optional so a screen can render an empty themed page while it loads. */
  children?: ReactNode;
  /** Set false for screens that own their own scrolling (e.g. long lists). */
  scroll?: boolean;
  /**
   * Set for a screen with **no navigation header above it**.
   *
   * Almost every screen here sits under a header, and that header is what holds
   * the content clear of the status bar — so padding the top inset as well
   * would push every one of them down by the height of the clock. A headerless
   * screen has nothing doing that job, and its first line lands *in* the status
   * bar: onboarding's "السلام عليكم" was drawn across the battery and the
   * signal bars, reported on device. That screen asks for it; the ones with
   * headers must not.
   */
  topInset?: boolean;
  /** Filled with the scroll offset, for a header that moves with the page (Today's). */
  scrollY?: SharedValue<number>;
  /** For a screen that moves itself on — the du'as, once one is ticked. */
  scrollRef?: Ref<Animated.ScrollView>;
};

/** Themed page container that keeps content clear of the notch and tab bar. */
export function Screen({ children, scroll = true, topInset = false, scrollY, scrollRef }: Props) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const tabInset = useTabInset();
  const onScroll = useAnimatedScrollHandler((e) => {
    if (scrollY) scrollY.value = e.contentOffset.y;
  });
  const pad = {
    paddingHorizontal: space.lg,
    // At night nothing bleeds into the header, so the first card stands clear of it.
    paddingTop: topInset ? insets.top : t.dark ? space.md : 0,
    paddingBottom: insets.bottom + space.xl + tabInset,
  };

  if (!scroll) {
    return <View style={[styles.fill, ground(t), pad]}>{children}</View>;
  }

  return (
    // The ground is on a plain view: an animated scroll view drops the glows.
    <View style={[styles.fill, ground(t)]}>
    <Animated.ScrollView
      ref={scrollRef}
      style={styles.fill}
      contentContainerStyle={pad}
      keyboardShouldPersistTaps="handled"
      onScroll={scrollY ? onScroll : undefined}
      scrollEventThrottle={scrollY ? 16 : undefined}>
      {children}
    </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
