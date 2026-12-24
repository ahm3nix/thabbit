import { useRouter, type Href } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { hadeethCategories, useCollection } from '@/db/hadeethEnc';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body } from '@/ui/kit';
import { NavRow } from '@/ui/NavRow';
import { Screen } from '@/ui/Screen';

/** The HadeethEnc collection in the public build: its own categories, read by topic. */
export default function CollectionScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const { data, failed } = useCollection(hadeethCategories, 'cats');
  return (
    <Screen>
      <Body dim>{tr('collection.intro')}</Body>
      {failed ? <Body dim>{tr('collection.failed')}</Body> : null}
      {!data && !failed ? <ActivityIndicator style={styles.gap} /> : null}
      <View style={styles.list}>
        {data?.map((c) => (
          <NavRow
            key={c.id}
            icon="library-outline"
            title={c.title[lang] || c.title.en}
            sub={tr('collection.count', { count: c.count })}
            onPress={() => router.push(`/hadith/collection/list/${c.id}` as Href)}
          />
        ))}
      </View>
      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr('collection.source')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: space.lg },
  list: { gap: space.sm, paddingTop: space.md },
  source: { fontSize: font.xs, marginTop: space.lg },
});
