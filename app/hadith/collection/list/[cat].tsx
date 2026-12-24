import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { hadeethInCategory, useCollection } from '@/db/hadeethEnc';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body } from '@/ui/kit';

/** One category of the HadeethEnc collection: each hadith by its own title. */
export default function CollectionListScreen() {
  const { cat } = useLocalSearchParams<{ cat: string }>();
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const { data, failed } = useCollection(() => hadeethInCategory(Number(cat), lang), `${cat}:${lang}`);
  if (failed) return <Body dim>{tr('collection.failed')}</Body>;
  if (!data) return <ActivityIndicator style={styles.gap} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(h) => String(h.id)}
      contentContainerStyle={styles.pad}
      ItemSeparatorComponent={() => <View style={[styles.line, { backgroundColor: t.line }]} />}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/hadith/collection/${item.id}` as Href)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Text numberOfLines={3} style={[styles.title, { color: t.text }, lang === 'ur' ? urduText(font.md) : null, dir]}>
            {item.title}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: space.lg },
  pad: { padding: space.md },
  row: { paddingVertical: space.md },
  title: { fontSize: font.md },
  line: { height: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
