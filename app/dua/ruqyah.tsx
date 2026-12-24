import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useSettings } from '@/db/settings';
import { DAILY_SESSIONS, SESSIONS, type SessionKey } from '@/lib/duaContent';
import { countsKey, itemsDone, nextUnfinished, parseCounts, parseTargets, TARGETS_KEY } from '@/lib/duaRoutine';
import { formatLastRead } from '@/lib/lastRead';
import { lastKey, parseMeta } from '@/lib/readThrough';
import { useToday } from '@/state/devClock';
import { useLang, useT, useWording } from '@/state/langPrefs';
import { font, fonts, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { pick } from '@/ui/dua';
import { SectionHeader } from '@/ui/kit';
import { NavRow } from '@/ui/NavRow';
import { Screen } from '@/ui/Screen';

/**
 * The ruqyah routines: the four sessions and the three pages that go with them.
 * Moved here from the top of the Library tab, where Ruqyah is now one box among
 * several. Counts are read live from settings, as they were.
 */
export default function RuqyahScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const today = useToday();
  const targets = parseTargets(settings.get(TARGETS_KEY));
  const wording = useWording();

  const sessionRow = (key: SessionKey) => {
    const s = SESSIONS[key];
    const counts = parseCounts(settings.get(countsKey(key)), s.daily, today);
    const done = itemsDone(counts, targets, key, s);
    const total = s.items.length;
    return (
      <NavRow
        key={key}
        icon={s.icon}
        title={pick(s.short ?? s.name, lang)}
        tag={lang === 'en' ? s.tag : undefined}
        sub={(() => {
          const base = `${pick(s.when, lang)} · ${tr('dua.minutes', { n: s.mins })}`;
          // Daily and half-read today: say where it stopped, which is where it opens.
          if (s.daily) {
            const upcoming = done > 0 && done < total ? nextUnfinished(counts, targets, key, s) : undefined;
            return upcoming ? `${base} · ${tr('dua.stoppedAt', { item: pick(upcoming.t, lang) })}` : base;
          }
          // Read through, not daily: say when it was last read, and where it stopped.
          const meta = parseMeta(settings.get(lastKey(countsKey(key))));
          if (!meta) return base;
          const when = formatLastRead(meta.at, wording) ?? '';
          return meta.done >= meta.total
            ? tr('read.lastFinished', { when })
            : tr('read.lastStopped', { when, item: pick(s.items.find((it) => it.id === meta.stoppedAt)?.t ?? s.items[0].t, lang) });
        })()}
        detail={
          s.daily ? (
            done === total ? (
              <View style={[styles.donePill, { backgroundColor: t.leaf }]}>
                <Text style={[styles.donePillText, { color: t.onLeaf }]}>{tr('dua.done')}</Text>
              </View>
            ) : (
              <Text style={[styles.count, { color: t.textDim }]}>{`${done}/${total}`}</Text>
            )
          ) : null
        }
        onPress={() => router.push({ pathname: '/dua/[routine]', params: { routine: key } })}
      />
    );
  };

  return (
    <Screen>
      <SectionHeader>{tr('dua.ruqyahSection')}</SectionHeader>
      <View style={styles.list}>{DAILY_SESSIONS.map(sessionRow)}</View>
      <View style={[styles.list, styles.gap]}>{sessionRow('ill')}</View>
      <View style={[styles.list, styles.gap]}>
        <NavRow
          icon="eye-outline"
          title={tr('dua.pleases')}
          sub={tr('dua.pleasesSub')}
          onPress={() => router.push('/dua/pleases')}
        />
        <NavRow
          icon="ban-outline"
          tone={t.ember}
          title={tr('dua.breakers')}
          sub={tr('dua.breakersSub')}
          onPress={() => router.push('/dua/breakers')}
        />
        <NavRow
          icon="book-outline"
          title={tr('dua.about')}
          sub={tr('dua.aboutSub')}
          onPress={() => router.push('/dua/about')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  gap: { marginTop: space.sm },
  count: { fontSize: font.sm, fontFamily: fonts.mono },
  donePill: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  donePillText: { fontSize: font.xs, fontWeight: '700' },
});
