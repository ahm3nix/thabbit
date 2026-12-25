import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { readSettingSync } from '@/db/client';
import { SETTING_GENDER, SETTING_LANGUAGE, SETTING_READER_DARK, SETTING_THEME } from '@/db/seed';
import { hydrateGender } from '@/state/genderPrefs';
import { APP_NAME } from '@/mushaf/edition';
import { hydrateLang, useLang, useT } from '@/state/langPrefs';
import { useShellTheme } from '@/lib/useShellTheme';
import { hydrateReaderDark, hydrateTheme } from '@/state/themePrefs';
import { font, fonts, SectionContext, sectionOf } from '@/theme';
import { Boot } from '@/ui/Boot';
import { HeaderSearch } from '@/ui/SearchButton';

/*
 * Before the first frame, not after migrations: the intro card is drawn in the
 * saved theme and language from its first frame, rather than starting in the
 * defaults and switching under the user. `Boot` hydrates the same three again
 * from its own read once the database is up, which is harmless.
 */
hydrateTheme(readSettingSync(SETTING_THEME));
hydrateReaderDark(readSettingSync(SETTING_READER_DARK));
hydrateLang(readSettingSync(SETTING_LANGUAGE));
hydrateGender(readSettingSync(SETTING_GENDER));

const hadithSearch = () => <HeaderSearch tab="hadith" />;

export default function RootLayout() {
  const t = useShellTheme();
  const tr = useT();
  const lang = useLang();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <Boot>
          <Stack
            // Each screen draws in the accent of the section it belongs to.
            screenLayout={({ children, route }) =>
              route.name === '(tabs)' ? (
                <>{children}</>
              ) : (
                <SectionContext.Provider value={sectionOf(route.name)}>{children}</SectionContext.Provider>
              )
            }
            screenOptions={{
              ...(t.dark ? { headerTitleStyle: { fontFamily: fonts.latinBold, fontSize: font.lg } } : {}),
              headerStyle: { backgroundColor: t.dark ? t.bar : t.bg },
              headerTintColor: t.text,
              headerShadowVisible: false,
              contentStyle: { backgroundColor: t.bg },
            }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen
              name="log"
              options={{
                // Native form sheet via react-native-screens — no reanimated or
                // third-party bottom-sheet dependency. Android allows 3 detents.
                presentation: 'formSheet',
                headerShown: false,
                sheetAllowedDetents: [0.6, 0.95],
                sheetInitialDetentIndex: 0,
                sheetCornerRadius: 20,
                sheetGrabberVisible: true,
              }}
            />
            <Stack.Screen
              name="earlier"
              options={{
                presentation: 'formSheet',
                headerShown: false,
                sheetAllowedDetents: [0.6, 0.95],
                sheetInitialDetentIndex: 0,
                sheetCornerRadius: 20,
                sheetGrabberVisible: true,
              }}
            />
            <Stack.Screen
              name="hijri"
              options={{
                presentation: 'formSheet',
                headerShown: false,
                sheetAllowedDetents: [0.5, 0.9],
                sheetInitialDetentIndex: 0,
                sheetCornerRadius: 20,
                sheetGrabberVisible: true,
              }}
            />
            {/* Titles come through `tr` so the whole navigation stack changes
                language with the rest of the app rather than staying English at
                the top of every screen. */}
            <Stack.Screen name="settings/index" options={{ title: tr('nav.settings') }} />
            <Stack.Screen name="settings/theme" options={{ title: tr('nav.theme') }} />
            <Stack.Screen name="settings/language" options={{ title: tr('nav.language') }} />
            <Stack.Screen name="settings/translation" options={{ title: tr('nav.translation') }} />
            <Stack.Screen name="settings/languages" options={{ title: tr('nav.languages') }} />
            <Stack.Screen name="settings/reminder" options={{ title: tr('nav.reminder') }} />
            <Stack.Screen name="settings/features" options={{ title: tr('nav.features') }} />
            <Stack.Screen name="settings/backup" options={{ title: tr('nav.backup') }} />
            <Stack.Screen name="settings/reset" options={{ title: tr('nav.reset') }} />
            <Stack.Screen name="settings/dev" options={{ title: tr('nav.dev') }} />
            <Stack.Screen name="hadith/collection/index" options={{ title: tr('nav.collection') }} />
            <Stack.Screen name="hadith/collection/list/[cat]" options={{ title: tr('nav.collection') }} />
            <Stack.Screen name="hadith/collection/[id]" options={{ title: tr('nav.collection') }} />
            <Stack.Screen name="settings/about" options={{ title: tr('nav.about', { app: APP_NAME[lang] }) }} />
            <Stack.Screen name="settings/sources" options={{ title: tr('nav.sources') }} />
            <Stack.Screen name="settings/licences" options={{ title: tr('nav.licences') }} />
            <Stack.Screen name="settings/categories" options={{ title: tr('nav.categories') }} />
            <Stack.Screen name="settings/category/[id]" options={{ title: tr('nav.category') }} />
            {/* The Du'a tab's pages. A routine sets its own title from the routine it shows. */}
            <Stack.Screen name="dua/[routine]" options={{ title: '' }} />
            <Stack.Screen name="dua/pleases" options={{ title: tr('nav.duaPleases') }} />
            <Stack.Screen name="dua/breakers" options={{ title: tr('nav.duaBreakers') }} />
            <Stack.Screen name="dua/about" options={{ title: tr('nav.duaAbout') }} />
            <Stack.Screen name="dua/asma" options={{ title: tr('nav.asma') }} />
            <Stack.Screen name="dua/asma-read" options={{ title: tr('asma.readTitle') }} />
            <Stack.Screen name="dua/ruqyah" options={{ title: tr('nav.ruqyah') }} />
            <Stack.Screen name="dua/daily/index" options={{ title: tr('nav.dailyDuas') }} />
            <Stack.Screen name="dua/daily/[id]" options={{ title: tr('nav.dailyDuas') }} />
            <Stack.Screen name="hadith/index" options={{ title: tr('nav.hadith'), headerRight: hadithSearch }} />
            {/* A book and a hadith set their own titles from what they show. */}
            <Stack.Screen name="hadith/[book]/index" options={{ title: '', headerRight: hadithSearch }} />
            <Stack.Screen name="hadith/[book]/chapter/[ch]" options={{ headerRight: hadithSearch }} />
            <Stack.Screen name="hadith/[book]/[n]" options={{ title: '', headerRight: hadithSearch }} />
            <Stack.Screen name="hadith/category/[id]" options={{ title: '' }} />
            <Stack.Screen name="hadith/board/[id]" options={{ title: '' }} />
            <Stack.Screen name="favourite-hadith" options={{ title: tr('nav.favHadith') }} />
            <Stack.Screen name="subjects/index" options={{ title: tr('nav.subjects') }} />
            {/* A section and a topic set their own titles from what they show. */}
            <Stack.Screen name="subjects/[section]" options={{ title: '' }} />
            <Stack.Screen name="subjects/topic/[id]" options={{ title: '' }} />
            <Stack.Screen name="tafsir/[key]" options={{ title: tr('nav.tafsir') }} />
            <Stack.Screen name="favourites" options={{ title: tr('nav.favourites') }} />
            <Stack.Screen name="prayer" options={{ title: tr('nav.prayer') }} />
            <Stack.Screen name="qibla" options={{ title: tr('qibla.title') }} />
            <Stack.Screen name="search" options={{ title: tr('nav.search') }} />
          </Stack>
        </Boot>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
