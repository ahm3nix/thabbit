import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { activeCategoriesQuery } from '@/db/categories';
import { useSettings } from '@/db/settings';
import { LANG_NAME } from '@/lib/i18n';
import { useDevClock } from '@/state/devClock';
import { APP_NAME, IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { SHOWN_FEATURES, useFeature, useFeaturePrefs } from '@/state/featurePrefs';
import { parseTranslation, TRANSLATION_KEY } from '@/lib/translation';
import { useThemeMode } from '@/state/themePrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Body, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { trKeyLabel } from '@/ui/TranslationChips';
import { useInstalledPacks } from '@/db/langPacks';

/** The theme names, as catalogue keys — the detail line has to translate too. */
const THEME_NAME = {
  system: 'theme.system',
  light: 'theme.light',
  dark: 'theme.dark',
} as const;

export default function SettingsScreen() {
  const router = useRouter();
  const tr = useT();
  const lang = useLang();
  const { data: active } = useLiveQuery(activeCategoriesQuery);
  const settings = useSettings();
  const dayOffset = useDevClock((s) => s.dayOffset);
  const themeMode = useThemeMode();
  const features = useFeaturePrefs((s) => s.features);
  const featuresOn = SHOWN_FEATURES.filter((f) => features[f]).length;
  const translationOn = useFeature('translation');
  const packs = useInstalledPacks();
  const trDetail = parseTranslation(settings.get(TRANSLATION_KEY), lang)
    .map((k) => trKeyLabel(k, tr, packs))
    .join(' · ');

  return (
    <Screen>
      <SectionHeader>{tr('settings.tracking')}</SectionHeader>
      <View style={styles.list}>
        <SettingsRow
          icon="pricetags-outline"
          label={tr('nav.categories')}
          detail={active ? tr('settings.activeCount', { count: active.length }) : ''}
          onPress={() => router.push('/settings/categories')}
        />
      </View>

      <SectionHeader>{tr('settings.device')}</SectionHeader>
      <View style={styles.list}>
        <SettingsRow
          icon="contrast-outline"
          label={tr('nav.theme')}
          detail={tr(THEME_NAME[themeMode])}
          onPress={() => router.push('/settings/theme')}
        />
        <SettingsRow
          icon="language-outline"
          label={tr('nav.language')}
          detail={LANG_NAME[lang]}
          onPress={() => router.push('/settings/language')}
        />
        {translationOn ? (
          <SettingsRow
            icon="book-outline"
            label={tr('nav.translation')}
            detail={trDetail}
            onPress={() => router.push('/settings/translation')}
          />
        ) : null}
        <SettingsRow
          icon="notifications-outline"
          label={tr('nav.reminder')}
          detail={tr('settings.reminderDetail')}
          onPress={() => router.push('/settings/reminder')}
        />
        {/* Above Backup and below the reminder: the extras are what the app
            *does*, and the two rows under them are what it keeps. */}
        <SettingsRow
          icon="sparkles-outline"
          label={tr('nav.features')}
          detail={tr('settings.featuresDetail', { on: featuresOn, total: SHOWN_FEATURES.length })}
          onPress={() => router.push('/settings/features')}
        />
        <SettingsRow
          icon="save-outline"
          label={tr('nav.backup')}
          detail={tr('settings.backupDetail')}
          onPress={() => router.push('/settings/backup')}
        />
        <SettingsRow
          icon="trash-outline"
          label={tr('nav.reset')}
          detail={tr('settings.resetDetail')}
          onPress={() => router.push('/settings/reset')}
        />
      </View>

      {__DEV__ ? (
        <>
          <SectionHeader>{tr('settings.developer')}</SectionHeader>
          <View style={styles.list}>
            <SettingsRow
              icon="construct-outline"
              label={tr('nav.dev')}
              detail={
              dayOffset === 0
                ? tr('settings.devDetail')
                : tr('settings.devClock', { offset: `${dayOffset > 0 ? '+' : ''}${dayOffset}` })
            }
              onPress={() => router.push('/settings/dev')}
            />
          </View>
        </>
      ) : null}

      {/* Its own section, below the developer tools rather than inside Device:
          this is not a setting. Nothing on the page changes anything — it is
          the hadith the app is named after, and who made it. */}
      <View style={[styles.list, styles.aboutBlock]}>
        <SettingsRow
          icon="moon-outline"
          label={tr('nav.about', { app: APP_NAME[lang] })}
          detail={tr('settings.aboutDetail')}
          onPress={() => router.push('/settings/about')}
        />
        <SettingsRow
          icon="library-outline"
          label={tr('nav.sources')}
          detail={tr('settings.sourcesDetail')}
          onPress={() => router.push('/settings/sources')}
        />
      </View>

      <Body dim>{tr(IS_PUBLIC_EDITION ? 'settings.offlinePublic' : 'settings.offline')}</Body>
    </Screen>
  );
}

function SettingsRow({
  icon,
  label,
  detail,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        panel(t),
        pressed && styles.pressed,
      ]}>
      <Ionicons name={icon} size={20} color={t.leaf} />
      <Text style={[styles.label, { color: t.text }, dir]}>{label}</Text>
      {detail ? <Text style={[styles.detail, { color: t.textDim }, dir]}>{detail}</Text> : null}
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  // Stands alone, with no section header of its own, so it needs the air a
  // header would otherwise have put above it.
  aboutBlock: { marginTop: space.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  // The detail is held to its share and wraps there: with the label at flex 1 a long detail ("where every text in the app comes from")
  // took the whole row and squeezed "Sources" to one letter a line.
  label: { flexGrow: 1, flexShrink: 1, fontSize: font.md, fontWeight: '600' },
  detail: { maxWidth: '42%', fontSize: font.sm },
  pressed: { opacity: 0.6 },
});
