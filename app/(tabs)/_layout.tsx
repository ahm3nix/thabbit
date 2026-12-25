import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeature } from '@/state/featurePrefs';
import { useT } from '@/state/langPrefs';
import { useReaderPrefs } from '@/state/readerPrefs';
import { barGround, display, font, fonts, SECTION_ACCENT, SectionContext, sectionOf, type Section, space } from '@/theme';
import { useShellTheme } from '@/lib/useShellTheme';
import { TabInset } from '@/ui/tabInset';

export default function TabsLayout() {
  const t = useShellTheme();
  const tr = useT();
  const router = useRouter();
  // Tapping the page hides the reader's own chrome; the tab bar goes with it, so
  // a mushaf held sideways gets the whole screen. Tap again to bring both back.
  const chromeHidden = useReaderPrefs((s) => s.chromeHidden);
  const dua = useFeature('dua');

  /**
   * Transparent, because `tabBarBackground` paints it instead — that is the one
   * way to give the bar something other than a flat fill. Leaving a colour here
   * as well would lay it *over* the shading and win.
   */
  const bar = { backgroundColor: 'transparent', borderTopColor: t.line };
  const insets = useSafeAreaInsets();

  /**
   * The bar floats: a rounded panel lifted off the foot of the screen, with a
   * gold pill behind the tab you are on — the 2026-10-02 redesign.
   *
   * Not on Read. The reader lays the mushaf out between its own bars and the
   * tab bar, and a bar floating over the page would cover the bottom lines of
   * it, which is the one thing the redesign promised not to touch. Read keeps
   * the docked bar it has always had.
   */
  const floating = {
    position: 'absolute' as const,
    // start and end, not left and right: the navigator sets those two to 0.
    start: space.md,
    end: space.md,
    bottom: insets.bottom + space.sm,
    height: FLOAT_HEIGHT,
    paddingTop: space.xs,
    paddingBottom: space.xs,
    borderRadius: 22,
    borderTopWidth: 1,
    borderWidth: 1,
    borderColor: t.dark ? 'rgba(255,255,255,0.15)' : `${t.gold}4D`,
    borderTopColor: t.dark ? 'rgba(255,255,255,0.3)' : `${t.gold}4D`,
    backgroundColor: 'transparent',
    boxShadow: t.shadow,
    elevation: 0,
  };
  const floatingGround = () => (
    <View style={[StyleSheet.absoluteFill, styles.floatingGround, barGround(t)]} />
  );

  /** The colour of a tab when you are on it: its own at night, gold by day. */
  const accent = (s: Section) => (t.dark ? { tabBarActiveTintColor: SECTION_ACCENT[s] } : {});

  return (
    <TabInset.Provider value={FLOAT_HEIGHT + space.sm + space.md}>
    <Tabs
      // Each tab draws in its own accent at night. See `SECTION_ACCENT`.
      screenLayout={({ children, route }) => (
        <SectionContext.Provider value={sectionOf(route.name)}>{children}</SectionContext.Provider>
      )}
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        // A tab out of sight does not re-render. Without this, every page the
        // reader logged — one every fifteen seconds of reading — re-ran Today's,
        // Tracking's and Library's queries and redrew them behind the mushaf.
        freezeOnBlur: true,
        headerStyle: { backgroundColor: t.dark ? t.bar : t.bg },
        headerTintColor: t.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: t.bg },
        // Gold marks where you are — the frame around the work, not the work.
        tabBarActiveTintColor: t.gold,
        tabBarInactiveTintColor: t.textDim,
        tabBarLabelStyle: t.dark
          ? { fontSize: font.xs, fontFamily: fonts.latin }
          : { fontSize: font.xs, fontWeight: '600', letterSpacing: 0.6 },
        tabBarStyle: floating,
        tabBarBackground: floatingGround,
        headerTitleStyle: t.dark
          ? { fontSize: font.lg, fontFamily: fonts.latinBold, color: t.text }
          : { fontSize: font.md, ...display.eyebrow, color: t.text },
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, marginRight: space.lg }}>
            {/* Search is not here: it lives beside what it searches, in the
                reader and on the Hadith screens. See `src/ui/SearchButton.tsx`. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('nav.settings')}
              hitSlop={8}
              onPress={() => router.push('/settings')}
              style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}>
              <Ionicons name="settings-outline" size={20} color={t.textDim} />
            </Pressable>
          </View>
        ),
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: tr('tab.today'),
          ...accent('today'),
          tabBarIcon: ({ color, focused }) => <TabIcon name="sunny-outline" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="read"
        options={{
          title: tr('tab.read'),
          ...accent('read'),
          // Its own chrome sits inside the screen so the page can go full-bleed.
          headerShown: false,
          // Docked, and padded by hand: the navigator's own safe-area padding is
          // off for the floating bar, so this one has to put it back.
          tabBarStyle: chromeHidden
            ? { display: 'none' }
            : { ...bar, height: DOCKED_HEIGHT + insets.bottom, paddingBottom: insets.bottom },
          tabBarBackground: () => <View style={[StyleSheet.absoluteFill, barGround(t)]} />,
          tabBarIcon: ({ color, focused }) => <TabIcon name="book-outline" color={color} focused={focused} />,
        }}
      />
      {/*
        Tracking absorbed the Wall and Stats tabs, and then Goals as well. A
        category's range, the mushaf grid that is that range's progress bar, the
        counts, and the date it all finishes on are one thing described four
        ways; four tabs for it was the complaint.
      */}
      <Tabs.Screen
        name="tracking"
        options={{
          title: tr('tab.tracking'),
          ...accent('tracking'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="trending-up-outline" color={color} focused={focused} />
          ),
        }}
      />
      {/* Switched off in Extras, the tab is taken out of the bar rather than
          emptied — `href: null` is expo-router's way to keep the route and
          hide its button. */}
      <Tabs.Screen
        name="dua"
        options={{
          title: tr('tab.dua'),
          ...accent('dua'),
          href: dua ? undefined : null,
          tabBarIcon: ({ color, focused }) => <TabIcon name="library-outline" color={color} focused={focused} />,
        }}
      />
    </Tabs>
    </TabInset.Provider>
  );
}

const FLOAT_HEIGHT = 64;
/** react-navigation's own bar height, before the safe area. */
const DOCKED_HEIGHT = 49;

/**
 * The active tab's gold pill — behind the icon only, so the label stays where
 * it always was and the bar does not shift as you move between tabs.
 */
function TabIcon({ name, color, focused }: { name: keyof typeof Ionicons.glyphMap; color: ColorValue; focused: boolean }) {
  const t = useShellTheme();
  return (
    <View
      style={[
        styles.pill,
        focused && (t.dark ? { backgroundColor: `${String(color)}2E` } : { backgroundColor: `${t.gold}26`, boxShadow: `0px 0px 14px ${t.glowGold}` }),
      ]}>
      <Ionicons name={name} color={color} size={21} />
    </View>
  );
}

const styles = StyleSheet.create({
  floatingGround: { borderRadius: 22, overflow: 'hidden' },
  pill: { width: 52, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
