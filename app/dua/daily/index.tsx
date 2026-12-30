import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { deleteSettingsWhere, useSettings } from '@/db/settings';
import { DAILY_SECTIONS, dailySection } from '@/lib/dailyDuas';
import { formatLastRead } from '@/lib/lastRead';
import { dailyReadKey, latestDaily } from '@/lib/libraryRead';
import { lastKey, parseMeta } from '@/lib/readThrough';
import { useLang, useT, useWording } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { pick } from '@/ui/dua';
import { Body } from '@/ui/kit';
import { NavRow } from '@/ui/NavRow';
import { LastReadRow, StartAgainAll } from '@/ui/readThrough';
import { Screen } from '@/ui/Screen';

/** One icon per section; a section the map does not know gets the book. */
const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  forgiven: 'sparkles-outline',
  makingDua: 'hand-right-outline',
  toilet: 'water-outline',
  sleep: 'bed-outline',
  home: 'home-outline',
  masjid: 'business-outline',
  wudu: 'hand-left-outline',
  adhan: 'megaphone-outline',
  food: 'restaurant-outline',
  inPrayer: 'person-outline',
  afterPrayer: 'repeat-outline',
  witr: 'moon-outline',
  funeral: 'people-outline',
  worry: 'sad-outline',
  debt: 'wallet-outline',
  istikhara: 'compass-outline',
  travel: 'car-outline',
  rain: 'rainy-outline',
  sneeze: 'happy-outline',
  sick: 'medkit-outline',
  anger: 'flame-outline',
  clothes: 'shirt-outline',
  loss: 'cloud-outline',
  quran: 'book-outline',
  parents: 'heart-outline',
};

/**
 * Daily du'as: a door per section, each opening on its own page — "sections to tap", his pick
 * of three layouts on 2026-11-29, after the one long page read as having no sections at all.
 */
export default function DailyDuasScreen() {
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const t = useTheme();
  const wording = useWording();
  const settings = useSettings();
  const last = latestDaily((k) => settings.get(k));
  const lastSection = last ? dailySection(last.section) : undefined;
  const lastItem = last?.meta.stoppedAt ? lastSection?.items[Number(last.meta.stoppedAt) - 1] : undefined;
  return (
    <Screen>
      <View style={styles.list}>
        <Body dim>{tr('daily.intro')}</Body>
        {last && lastSection ? (
          <LastReadRow
            name={pick(lastSection.t, lang)}
            line={
              last.meta.done >= last.meta.total
                ? tr('asma.partFinished', { when: formatLastRead(last.meta.at, wording) ?? '' })
                : tr('read.lastStopped', {
                    when: formatLastRead(last.meta.at, wording) ?? '',
                    item: lastItem ? pick(lastItem.t, lang) : '—',
                  })
            }
            onPress={() => router.push({ pathname: '/dua/daily/[id]', params: { id: lastSection.id } })}
          />
        ) : null}
        {DAILY_SECTIONS.map((sec) => {
          const meta = parseMeta(settings.get(lastKey(dailyReadKey(sec.id))));
          return (
          <NavRow
            key={sec.id}
            detail={
              !meta ? undefined : meta.done >= meta.total ? (
                <Ionicons name="checkmark-circle" size={20} color={t.leaf} />
              ) : (
                <Text style={{ color: t.leaf, fontSize: font.sm }}>{`${meta.done}/${meta.total}`}</Text>
              )
            }
            icon={ICON[sec.id] ?? 'book-outline'}
            title={pick(sec.t, lang)}
            sub={tr('daily.count', { count: sec.items.length }) + (sec.guide ? ` · ${tr('daily.guide')}` : '')}
            onPress={() => router.push({ pathname: '/dua/daily/[id]', params: { id: sec.id } })}
          />
          );
        })}
        <StartAgainAll
          body={tr('lib.resetDaily')}
          onReset={() => void deleteSettingsWhere((k) => k.startsWith('daily_read_'))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm, paddingTop: space.sm },
});
