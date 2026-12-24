import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { prayerConfigFrom } from '@/db/prayer';
import { useSettings } from '@/db/settings';
import { qiblaBearing, turnBy } from '@/lib/qibla';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { QiblaDial, useCompass, useFacingHaptic } from '@/ui/Compass';
import { Button, Card } from '@/ui/kit';

const DIAL = 104;

/**
 * The qibla on Today, under the prayer times — asked for on 2026-10-16:
 * "qibla compass also comes in main page, maybe on Today".
 *
 * A small live dial while Today is in front, and nothing running behind it
 * otherwise. Today never asks for permission on its own: if location has not
 * been allowed, the card says the bearing in degrees and offers a button.
 * Tapping the card opens the full compass.
 */
export function QiblaCard() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const focused = useIsFocused();
  const settings = useSettings();
  const config = prayerConfigFrom((k) => settings.get(k));
  const bearing = useMemo(
    () => (config ? qiblaBearing(config.place.lat, config.place.lng) : null),
    [config?.place.lat, config?.place.lng],
  );
  const [ask, setAsk] = useState(false);
  const { status, heading } = useCompass(focused && bearing !== null, { ask });
  const facing = useFacingHaptic(heading, bearing);
  if (bearing === null) return null;

  const degrees = Math.round(bearing);
  const turn = heading === null ? 0 : Math.round(turnBy(heading, bearing));
  const live = status === 'live';

  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/qibla')} style={({ pressed }) => pressed && styles.pressed}>
      <Card>
        <View style={styles.row}>
          {live ? (
            <QiblaDial size={DIAL} bearing={bearing} heading={heading} />
          ) : (
            <View style={[styles.still, { borderColor: t.line }]}>
              <Ionicons name="compass-outline" size={44} color={t.gold} />
            </View>
          )}
          <View style={styles.text}>
            <Text style={[styles.title, { color: t.text }, dir]}>{tr('qibla.title')}</Text>
            <Text style={[styles.sub, { color: t.gold }]}>{tr('qibla.bearing', { degrees })}</Text>
            {live ? (
              <Text style={[styles.turn, { color: facing ? t.leaf : t.text }, dir]}>
                {facing
                  ? tr('qibla.facing')
                  : turn > 0
                    ? tr('qibla.turnRight', { degrees: turn })
                    : tr('qibla.turnLeft', { degrees: -turn })}
              </Text>
            ) : status === 'nosensor' ? (
              <Text style={[styles.sub, { color: t.textDim }, dir]}>{tr('qibla.noSensor')}</Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.textDim} />
        </View>
        {status === 'denied' ? (
          <Button label={tr('qibla.showCompass')} icon="compass-outline" variant="ghost" onPress={() => setAsk(true)} />
        ) : null}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  still: { width: DIAL, height: DIAL, borderRadius: DIAL / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: font.md, fontWeight: '700' },
  sub: { fontSize: font.sm },
  turn: { fontSize: font.md, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
