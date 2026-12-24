import { useIsFocused, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { prayerConfigFrom } from '@/db/prayer';
import { useSettings } from '@/db/settings';
import { qiblaBearing, turnBy } from '@/lib/qibla';
import { useT } from '@/state/langPrefs';
import { font, fonts, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { QiblaDial, useCompass, useFacingHaptic } from '@/ui/Compass';
import { Body, Button, Card } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

const DIAL = 280;

/**
 * The qibla, as a compass.
 *
 * The bearing is worked out from the place saved for prayer times — no fresh
 * fix — with `adhan`, the same library the times come from. The phone's own
 * heading comes from `expo-location` (see `useCompass`). Without permission,
 * or on a phone with no compass, the screen still says the bearing in degrees
 * from north.
 *
 * The sensor runs only while this screen is in front. Today has a small copy
 * of the same dial, `QiblaCard`.
 */
export default function QiblaScreen() {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const focused = useIsFocused();
  const settings = useSettings();
  const config = prayerConfigFrom((k) => settings.get(k));
  const bearing = useMemo(
    () => (config ? qiblaBearing(config.place.lat, config.place.lng) : null),
    [config?.place.lat, config?.place.lng],
  );
  const { status, heading, accuracy } = useCompass(focused && bearing !== null);
  const facing = useFacingHaptic(heading, bearing);

  if (!config || bearing === null) {
    return (
      <Screen>
        <Card>
          <Body>{tr('qibla.needsPlace')}</Body>
          <Button label={tr('reminder.adhanPlace')} icon="locate-outline" onPress={() => router.push('/prayer')} />
        </Card>
      </Screen>
    );
  }

  const degrees = Math.round(bearing);
  const turn = heading === null ? 0 : Math.round(turnBy(heading, bearing));

  return (
    <Screen>
      <Card>
        <Text style={[styles.place, { color: t.text }]}>{config.place.place || tr('prayer.here')}</Text>
        <Text style={[styles.bearing, { color: t.gold }]}>{tr('qibla.bearing', { degrees })}</Text>

        {status === 'live' ? (
          <>
            <View style={styles.dialBox}>
              <QiblaDial size={DIAL} bearing={bearing} heading={heading} />
            </View>
            <Text style={[styles.turn, { color: facing ? t.leaf : t.text }]}>
              {facing
                ? tr('qibla.facing')
                : turn > 0
                  ? tr('qibla.turnRight', { degrees: turn })
                  : tr('qibla.turnLeft', { degrees: -turn })}
            </Text>
            <Body dim>{tr('qibla.flat')}</Body>
            {accuracy !== null && accuracy <= 1 ? <Body>{tr('qibla.calibrate')}</Body> : null}
          </>
        ) : status === 'denied' ? (
          <Body>{tr('qibla.denied')}</Body>
        ) : status === 'nosensor' ? (
          <Body>{tr('qibla.noSensor')}</Body>
        ) : (
          <Body dim>{tr('qibla.starting')}</Body>
        )}
      </Card>
      <Body dim>{tr('qibla.note')}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  place: { fontSize: font.lg, fontWeight: '700' },
  bearing: { fontSize: font.md, fontFamily: fonts.mono, fontWeight: '600' },
  dialBox: { width: DIAL, height: DIAL, alignSelf: 'center', marginVertical: space.lg },
  turn: { fontSize: font.lg, fontWeight: '700', textAlign: 'center' },
});
