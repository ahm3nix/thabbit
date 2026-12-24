import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { prayerConfigFrom } from '@/db/prayer';
import { useSettings } from '@/db/settings';
import { SESSIONS } from '@/lib/duaContent';
import { countsKey, itemsDone, parseCounts, parseTargets, routineFor, TARGETS_KEY } from '@/lib/duaRoutine';
import { prayerDay } from '@/lib/prayer';
import { useToday } from '@/state/devClock';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { pick } from '@/ui/dua';
import { Button, Card, SectionHeader, TallyRule } from '@/ui/kit';
import { useMinute } from '@/ui/PrayerCard';

/**
 * The ruqyah routine the time of day points at, on Today: morning from Fajr,
 * evening from Asr, sleep after Isha — or by the clock with no place set. One card, below the reading — the
 * reading is what Today is for.
 */
export function DuaCard() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const today = useToday();
  // By the day's prayers when a place is set, re-read every minute so the card
  // changes over at Asr and Isha while Today is open. See `routineFor`.
  const now = useMinute();
  const config = prayerConfigFrom((k) => settings.get(k));
  const key = routineFor(now, config ? prayerDay(config, today) : null);
  const s = SESSIONS[key];
  const counts = parseCounts(settings.get(countsKey(key)), s.daily, today);
  const done = itemsDone(counts, parseTargets(settings.get(TARGETS_KEY)), key, s);
  const total = s.items.length;
  const finished = done === total;

  return (
    <>
      <SectionHeader>{tr('tab.dua')}</SectionHeader>
      <Card>
        <View style={styles.row}>
          <Ionicons name={s.icon} size={22} color={t.leaf} />
          <View style={styles.text}>
            <Text style={[styles.name, { color: t.text }, dir]}>
              {tr('dua.ruqyahOf', { name: pick(s.name, lang) })}
            </Text>
            <Text style={[styles.sub, { color: t.textDim }, dir]}>
              {`${pick(s.when, lang)} · ${tr('dua.minutes', { n: s.mins })}`}
            </Text>
          </View>
          <Button
            label={tr(done === 0 ? 'dua.start' : finished ? 'dua.open' : 'dua.continue')}
            variant={finished ? 'ghost' : 'primary'}
            onPress={() => router.push({ pathname: '/dua/[routine]', params: { routine: key } })}
          />
        </View>
        <View style={styles.row}>
          <View style={styles.text}>
            <TallyRule progress={total ? done / total : 0} color={t.leaf} />
          </View>
          <Text style={[styles.count, { color: t.textDim }]}>{`${done}/${total}`}</Text>
        </View>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  text: { flex: 1 },
  name: { fontSize: font.md, fontWeight: '600' },
  sub: { fontSize: font.sm },
  count: { fontFamily: fonts.mono, fontSize: font.sm },
});
