import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useInstalledPacks } from '@/db/langPacks';
import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { type Key } from '@/lib/i18n';
import { isPackKey, packId, packKey, quranPackLabel, type Installed, type PackKey } from '@/lib/langPacks';
import {
  parseTranslation,
  serializeTranslation,
  shownTranslations,
  toggleTranslation,
  TRANSLATION_KEY,
  TRANSLATION_LAST_KEY,
  type BaseKey,
  type TrKey,
} from '@/lib/translation';
import { WORDS_KEY } from '@/lib/words';
import { HAS_WORDS } from '@/quran/words';
import { useLang, useT } from '@/state/langPrefs';
import { space, useTheme } from '@/theme';
import { Chip } from '@/ui/kit';

const LABEL: Record<BaseKey, Key> = { ayah: 'quran.trAyah', ar: 'quran.trAr', en: 'quran.trEn', ur: 'quran.trUr' };

/** A switched-on key as its chip names it. A pack no longer on the phone names its id. */
export function trKeyLabel(k: TrKey, tr: (key: Key) => string, installed: Installed): string {
  if (!isPackKey(k)) return tr(LABEL[k]);
  const pack = installed.quran.find((p) => p.id === packId(k));
  return pack ? quranPackLabel(pack, installed.quran) : packId(k);
}

/**
 * The Qur'an's translation buttons — one row, the same in the reader, the
 * ayah popup, the ruqyah routines, the 99 Names and Settings.
 *
 * Asked for on 2026-10-09: "ruqya and 99 names of Allah the translation should
 * use logic just like Quran have". Before this each screen drew its own row of
 * chips, three of them slightly different. They already shared one setting
 * (`quran_translation`); now they share the control as well, including the
 * downloaded languages and the way to get more.
 *
 * The last translation switched on is remembered for the tafsir, as before.
 * `withAyah` shows the Ayah chip, for the places where the ayah itself can be
 * hidden; `needsOne` keeps at least one translation on, for the places that
 * show only translations.
 */
export function TranslationChips({
  withAyah = false,
  needsOne = false,
  withWords = false,
  onLeave,
}: {
  withAyah?: boolean;
  needsOne?: boolean;
  /** Adds Word by word, where the ayah is drawn with it. Only the personal app has the meanings. */
  withWords?: boolean;
  /** Called before going to the downloads, so a popup can close itself first. */
  onLeave?: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const installed = useInstalledPacks();
  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);

  const keys: TrKey[] = [
    ...((withAyah ? ['ayah', 'ar', 'en', 'ur'] : ['ar', 'en', 'ur']) as BaseKey[]),
    ...installed.quran.map((p) => packKey(p.id)),
  ];
  // A pick whose pack has gone (deleted, or a restored backup on a new phone)
  // still gets a chip, so it can be switched off.
  for (const k of picked) if (isPackKey(k) && !keys.includes(k)) keys.push(k as PackKey);

  const toggle = (k: TrKey) => {
    const next = toggleTranslation(picked, k);
    if (!next) return;
    if (needsOne && !shownTranslations(next).length) return;
    hapticSelect();
    void putSetting(TRANSLATION_KEY, serializeTranslation(next));
    if (!picked.includes(k) && (k === 'ar' || k === 'en' || k === 'ur')) void putSetting(TRANSLATION_LAST_KEY, k);
  };

  return (
    <View style={styles.chips}>
      {keys.map((k) => (
        <Chip key={k} label={trKeyLabel(k, tr, installed)} selected={picked.includes(k)} color={t.gold} onPress={() => toggle(k)} />
      ))}
      {withWords && HAS_WORDS ? (
        <Chip
          label={tr('quran.words')}
          selected={settings.get(WORDS_KEY) === '1'}
          color={t.gold}
          onPress={() => {
            hapticSelect();
            void putSetting(WORDS_KEY, settings.get(WORDS_KEY) === '1' ? '0' : '1');
          }}
        />
      ) : null}
      <Chip
        label={tr('packs.more')}
        icon="download-outline"
        selected={false}
        onPress={() => {
          hapticSelect();
          onLeave?.();
          router.push('/settings/languages');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
