import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { useFinishOnboarding } from '@/db/useDatabase';
import { useGenderAnswer } from '@/state/genderPrefs';
import { useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Body, Button, Card } from '@/ui/kit';
import { GenderQuestion } from '@/ui/GenderPicker';
import { Screen } from '@/ui/Screen';

/**
 * First run.
 *
 * It used to be a wall of 604 tiles asking which pages the user already had by
 * heart. Nothing ever read the answer — no forecast, no schedule and no page on
 * the wall was ever measured against it — so a question that cost a new user
 * several minutes bought them nothing, and it is gone.
 *
 * What is left is the one thing a first launch owes someone: what this app
 * expects of them. Three lines, because the model is genuinely small — two
 * fixed sides, categories they name themselves, and reading that records itself
 * — and then the way in.
 */
export default function Onboarding() {
  const router = useRouter();
  const t = useTheme();
  const tr = useT();
  const finish = useFinishOnboarding();
  // Asked first, and Begin waits for it: it sets the reminders' voice. See genderPrefs.
  const gender = useGenderAnswer();

  // Order matters: the flag has to be in React state before we navigate, or
  // Today's redirect reads the stale value and sends us straight back here.
  async function done() {
    await finish();
    router.replace('/');
  }

  return (
    // No header on this screen, so it owns the status bar's inset itself —
    // without it the greeting is drawn across the clock and the battery.
    <Screen topInset>
      <View style={styles.header}>
        <Text style={[styles.salutation, { color: t.leaf }]}>{tr('onboarding.salaam')}</Text>
        <Text style={[styles.heading, { color: t.text }]}>{tr('onboarding.heading')}</Text>
        <Body dim>{tr('onboarding.body')}</Body>
      </View>

      <Card>
        <GenderQuestion />
      </Card>

      <Card>
        <Point text={tr('onboarding.pointSides')} />
        <Point text={tr('onboarding.pointCategories')} />
        <Point text={tr('onboarding.pointAuto')} />
      </Card>

      <View style={styles.actions}>
        <Button label={tr('onboarding.begin')} onPress={done} disabled={gender === null} />
      </View>
    </Screen>
  );
}

/** One line of the model, marked by the app's own colour rather than a bullet. */
function Point({ text }: { text: string }) {
  const t = useTheme();
  return (
    <View style={styles.point}>
      <View style={[styles.dot, { backgroundColor: t.leaf }]} />
      <Body dim>{text}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: space.lg, gap: space.sm, marginBottom: space.lg },
  salutation: { fontSize: font.lg, fontWeight: '600', textAlign: 'right' },
  heading: { fontSize: font.xl, fontWeight: '700' },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  // Sits on the first line's optical centre rather than its top edge.
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  actions: { gap: space.md, marginTop: space.xl },
});
