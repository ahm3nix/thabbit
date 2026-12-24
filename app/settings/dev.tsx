import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { clearHistory, seedSyntheticHistory } from '@/db/devSeed';
import { addDays } from '@/lib/dates';
import { hapticSaved } from '@/lib/haptics';
import { useDevClock, useToday } from '@/state/devClock';
import { font, space, useTheme } from '@/theme';
import { Body, Button, Card, Chip, Label, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * The guard, and the reason it is here rather than on the link.
 *
 * The row in Settings that points here has always been wrapped in `__DEV__`, and
 * that was mistaken for the feature being dev-only. It is not: expo-router builds
 * its routes from the file system, so `app/settings/dev.tsx` is a URL —
 * `taahud://settings/dev` — in *every* build, reachable from any other app on the
 * phone or from a link in a browser. The APK's manifest exports MainActivity for
 * the `taahud` scheme, and the release bundle carries this route's name. Hiding
 * the link hid the door, not the room.
 *
 * What was behind it: a date override that changes the day every write is stamped
 * with, and a seed button that replaced every review the user had logged. So the
 * check belongs on the screen itself, where the route resolves, and not on the
 * navigation that leads to it.
 *
 * Removing the `Stack.Screen` entry in `app/_layout.tsx` would *not* do this job —
 * that line only sets the title of a route the file system has already created.
 */
export default function DevSettings() {
  if (!__DEV__) return <Redirect href="/settings" />;
  return <DevTools />;
}

/**
 * Developer tools. Page decay, due dates and streaks are invisible until days
 * pass, so without these two levers none of it can be checked on a device in one
 * sitting.
 */
function DevTools() {
  const t = useTheme();
  const today = useToday();
  const { dayOffset, shift, reset } = useDevClock();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function seed() {
    setBusy(true);
    setStatus(null);
    try {
      const r = await seedSyntheticHistory();
      await hapticSaved();
      setStatus(
        `Wrote ${r.reviews} reviews across ${r.days} days, over ${r.pages} distinct pages.`,
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Seeding failed.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Seeding replaces every review and page strength, which is exactly what
   * clearing does — so it is asked the same way. It used to fire straight off
   * the tap, with the warning only in the paragraph above it.
   */
  function confirmSeed() {
    Alert.alert(
      'Replace all history with synthetic data?',
      'Every review and page strength you have logged will be deleted and replaced with six months of generated revision.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replace', style: 'destructive', onPress: seed },
      ],
    );
  }

  function confirmClear() {
    Alert.alert(
      'Clear all history?',
      'Removes every review and page strength. Your categories and settings stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            await clearHistory();
            setBusy(false);
            setStatus('History cleared.');
          },
        },
      ],
    );
  }

  return (
    <Screen>
      <SectionHeader>Date override</SectionHeader>
      <Card>
        <View style={styles.rowBetween}>
          <Label>App thinks today is</Label>
          <Text style={[styles.date, { color: dayOffset === 0 ? t.text : t.amber }]}>{today}</Text>
        </View>
        <Body dim>
          {dayOffset === 0
            ? 'Running on the real date.'
            : `Shifted ${dayOffset > 0 ? '+' : ''}${dayOffset} days. Anything logged now is stamped with this date.`}
        </Body>
        <View style={styles.chips}>
          {[1, 7, 30, 90].map((n) => (
            <Chip key={n} label={`+${n}d`} selected={false} onPress={() => shift(n)} />
          ))}
          <Chip label="-1d" selected={false} onPress={() => shift(-1)} />
          <Chip label="Reset" selected={dayOffset === 0} onPress={reset} />
        </View>
        <Body dim>
          Jump forward and check the Wall fades toward red and the due count climbs. The offset isn't
          saved, so restarting the app puts it back.
        </Body>
      </Card>

      <SectionHeader>Synthetic history</SectionHeader>
      <Card>
        <Body dim>
          Writes about six months of plausible revision across your categories, so the wall, the
          pace and the activity counts have realistic data to show. Deterministic — the same run
          every time. This replaces existing reviews and page strengths.
        </Body>
        <Button label="Seed 180 days" variant="danger" onPress={confirmSeed} disabled={busy} />
        <Button label="Clear all history" variant="danger" onPress={confirmClear} disabled={busy} />
      </Card>

      {status ? <Text style={[styles.status, { color: t.leaf }]}>{status}</Text> : null}

      <Body dim>
        Seeded reviews are dated relative to whatever the date override says, so seed first, then
        jump the clock.
      </Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  date: { fontSize: font.lg, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  status: { fontSize: font.sm, fontWeight: '600', marginTop: space.lg, lineHeight: font.lg },
});
