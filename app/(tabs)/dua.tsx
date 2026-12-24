import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { syncRemindersFromDb } from '@/db/reminders';
import { putSetting, useSettings } from '@/db/settings';
import { DAILY_SESSIONS, SESSIONS, type SessionKey } from '@/lib/duaContent';
import {
  countsKey,
  DEFAULT_REMIND,
  itemsDone,
  parseCounts,
  parseTargets,
  remindKey,
  TARGETS_KEY,
} from '@/lib/duaRoutine';
import { latestRead } from '@/lib/asmaParts';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { localeTag } from '@/lib/i18n';
import {
  displayReminderTime,
  formatReminderTime,
  parseReminderTime,
  type ReminderTime,
} from '@/lib/reminderTime';
import { ensurePermission } from '@/lib/reminders';
import { ayahText } from '@/quran/text';
import { useToday } from '@/state/devClock';
import { formatLastRead } from '@/lib/lastRead';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, fonts, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { partLabel } from '@/ui/asma';
import { pick } from '@/ui/dua';
import { Arabic, Body, Button, Card, Label, SectionHeader, Sheet } from '@/ui/kit';
import { NotificationsBlocked } from '@/ui/NotificationsBlocked';
import { HeroSky } from '@/ui/HeroSky';
import { Medal } from '@/ui/Medal';
import { ReminderRow } from '@/ui/ReminderRow';
import { Screen } from '@/ui/Screen';

/**
 * The Library tab: a box each for Ruqyah, Asma ul Husna, Hadith, the two
 * favourites and Qur'anic Subjects, and a reminder for each daily ruqyah routine.
 *
 * Reads the live settings map, so a count made on a routine's own screen is
 * here when you come back to it.
 */
export default function DuaTab() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const today = useToday();
  const targets = parseTargets(settings.get(TARGETS_KEY));
  // The reminder that was asked for when Android said no, so it can finish turning on once allowed.
  const [blocked, setBlocked] = useState<{ key: SessionKey; time: ReminderTime } | null>(null);
  const dir = useTextDir();
  const wording = useWording();
  // Asma ul Husna says what was read last, as the ruqyah list does (2026-10-21).
  const asmaLast = latestRead((k) => settings.get(k));
  const asmaSub = asmaLast
    ? tr('dua.asmaLast', { when: formatLastRead(asmaLast.meta.at, wording) ?? '', part: partLabel(asmaLast.part, lang) })
    : tr('dua.asmaSub');

  return (
    <Screen>
      {/* Ta-Ha 114's closing words, cut from the bundled text at its pause mark
          rather than typed in, so they are the mushaf's own. */}
      <HeroSky compact>
        <Arabic size={26} color={t.sky.gold}>
          {LIBRARY_AYAH}
        </Arabic>
        <Text style={[styles.heroRef, { color: t.sky.textDim }]}>{tr('dua.heroRef')}</Text>
      </HeroSky>

      <View style={styles.tiles}>
        <LibraryTile
          wide
          word="رقية"
          title={tr('nav.ruqyah')}
          sub={tr('dua.ruqyahBoxSub')}
          onPress={() => router.push('/dua/ruqyah')}
        />
        {/* The daily du'as, cut from the hadith books (2026-11-28). */}
        <LibraryTile
          wide
          word="أدعية"
          title={tr('nav.dailyDuas')}
          sub={tr('daily.boxSub')}
          onPress={() => router.push('/dua/daily')}
        />
        <View style={styles.tileRow}>
          <LibraryTile word="٩٩" title={tr('nav.asma')} sub={asmaSub} onPress={() => router.push('/dua/asma')} />
          <LibraryTile word="حديث" title={tr('nav.hadith')} sub={tr('hadith.sub')} onPress={() => router.push('/hadith')} />
        </View>
        <View style={styles.tileRow}>
          <LibraryTile word="آيات" title={tr('nav.favourites')} sub={tr('fav.sub')} onPress={() => router.push('/favourites')} />
          <LibraryTile
            word="أحاديث"
            title={tr('nav.favHadith')}
            sub={tr('favHadith.sub')}
            onPress={() => router.push('/favourite-hadith')}
          />
        </View>
        {/* The printed subject index, written out (2026-10-21). */}
        <LibraryTile
          wide
          word="مواضيع"
          title={tr('nav.subjects')}
          sub={tr(IS_PUBLIC_EDITION ? 'subjects.subPublic' : 'subjects.sub')}
          onPress={() => router.push('/subjects')}
        />
      </View>

      {/* The adhkar reminders lived here until 2026-10-16 — "why you put
          reminder in library, it should be in reminder". They are in Settings →
          Reminders with every other reminder, once. */}
    </Screen>
  );
}

/** The words of Ta-Ha 114 after its last pause mark: «وَقُل رَّبِّ زِدْنِى عِلْمًا». */
const LIBRARY_AYAH = (ayahText({ surah: 20, ayah: 114 })?.ar ?? '').split('ۖ').pop()?.trim() ?? '';

/**
 * One of Library's doors: the Comet badge with an Arabic word in it, a title,
 * a line under it. Two to a row, except Ruqyah, which is used daily and gets
 * the whole width.
 */
function LibraryTile({
  word,
  title,
  sub,
  wide = false,
  onPress,
}: {
  word: string;
  title: string;
  sub: string;
  wide?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        wide ? styles.tileWide : styles.tileHalf,
        t.dark
          ? { ...panel(t), boxShadow: t.shadow }
          : {
              backgroundColor: t.surface,
              borderColor: t.line,
              boxShadow: t.shadow,
              experimental_backgroundImage: `linear-gradient(160deg, ${t.gold}14 0%, ${t.surface} 70%)`,
            },
        pressed && styles.pressed,
      ]}>
      <Medal size={50} word={word} />
      <View style={styles.tileText}>
        <Text style={[styles.rowTitle, { color: t.text }, dir]}>{title}</Text>
        <Text style={[styles.rowSub, { color: t.textDim }, dir]}>{sub}</Text>
      </View>
      {wide ? <Ionicons name="chevron-forward" size={18} color={t.textDim} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  heroRef: { fontSize: font.xs },
  tiles: { gap: space.sm, marginTop: space.lg },
  tileRow: { flexDirection: 'row', gap: space.sm },
  tile: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.xl, padding: space.md, gap: space.sm },
  tileWide: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tileHalf: { flex: 1 },
  tileText: { flex: 1, minWidth: 0, gap: 2 },
  gap: { marginTop: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: font.md, fontWeight: '600' },
  rowSub: { fontSize: font.sm },
  count: { fontSize: font.sm, fontFamily: fonts.mono },
  donePill: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  donePillText: { fontSize: font.xs, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  remRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  remText: { flex: 1 },
  remName: { fontSize: font.md, fontWeight: '600' },
  remTime: { fontSize: font.sm, fontFamily: fonts.mono },
});
