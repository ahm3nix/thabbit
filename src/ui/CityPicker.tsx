import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { cityIndex, setPrayerPlace } from '@/db/prayer';
import { syncRemindersFromDb } from '@/db/reminders';
import { nearestCity, parseCoords, searchCities, type City, type CityIndex } from '@/lib/citySearch';
import { hapticSaved } from '@/lib/haptics';
import { useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Field } from '@/ui/kit';

/**
 * Choosing the prayer-time place by name, for when the phone will not give a
 * location — or will, and it is not where the person prays. Offline: the list
 * is bundled. Coordinates typed into the same box are taken as they are.
 */
export function CityPicker({ onChosen }: { onChosen?: () => void }) {
  const t = useTheme();
  const tr = useT();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<CityIndex | null>(null);

  // Split the list only once somebody starts typing.
  useEffect(() => {
    if (query.trim().length < 2 || index) return;
    let live = true;
    void cityIndex().then((i) => live && setIndex(i));
    return () => {
      live = false;
    };
  }, [query, index]);

  const coords = parseCoords(query);
  const found = index && !coords ? searchCities(index, query, 20) : [];

  async function choose(place: { lat: number; lng: number; place: string; country: string }) {
    hapticSaved();
    await setPrayerPlace(place);
    setQuery('');
    await syncRemindersFromDb();
    onChosen?.();
  }

  const row = (key: string, title: string, sub: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: t.line }, pressed && styles.pressed]}>
      <Ionicons name="location-outline" size={18} color={t.leaf} />
      <View style={styles.flex}>
        <Text style={[styles.name, { color: t.text }]}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: t.textDim }]}>{sub}</Text> : null}
      </View>
    </Pressable>
  );

  const label = (c: City) => [c.region, index?.countryName(c.country)].filter(Boolean).join(', ');

  return (
    <View style={styles.wrap}>
      <Field label={tr('prayer.city')} value={query} onChangeText={setQuery} placeholder={tr('prayer.cityPlaceholder')} maxLength={60} />
      {coords
        ? row('coords', tr('prayer.useCoords', { coords: `${coords.lat}, ${coords.lng}` }), '', () => {
            // Named after the town it falls in, when there is one, so the method defaults sensibly.
            const near = index && nearestCity(index, coords.lat, coords.lng);
            void choose({ ...coords, place: near?.name ?? '', country: near?.country ?? '' });
          })
        : found.map((c, i) =>
            row(
              `${c.name}${i}`,
              c.aliases[0] ? `${c.name} · ${c.aliases[0]}` : c.name,
              label(c),
              () => void choose({ lat: c.lat, lng: c.lng, place: c.name, country: c.country }),
            ),
          )}
      {index && !coords && query.trim().length >= 2 && found.length === 0 ? <Body dim>{tr('prayer.cityNone')}</Body> : null}
      <Text style={[styles.credit, { color: t.textDim }]}>{tr('prayer.cityCredit')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
  name: { fontSize: font.md, fontWeight: '600' },
  sub: { fontSize: font.sm },
  credit: { fontSize: font.xs },
  pressed: { opacity: 0.6 },
});
