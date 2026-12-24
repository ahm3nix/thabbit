import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { createFolderIn, setFavourite, toggleFolderAt } from '@/db/favourites';
import { useSettings } from '@/db/settings';
import { FAV_KINDS, favKey, MAX_NAME, parseFolderIds, parseFolders, type FavKind } from '@/lib/favourites';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import type { AyahRef } from '@/quran/text';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Chip } from '@/ui/kit';

/** The star in the ayah popup's header. */
export function FavouriteStar({ ayah }: { ayah: AyahRef }) {
  const t = useTheme();
  const tr = useT();
  const settings = useSettings();
  const on = settings.has(favKey(ayah));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr(on ? 'fav.remove' : 'fav.add')}
      accessibilityState={{ selected: on }}
      hitSlop={8}
      onPress={() => {
        if (on) hapticSelect();
        else void hapticSaved();
        void setFavourite(ayah, !on);
      }}>
      <Ionicons name={on ? 'star' : 'star-outline'} size={22} color={t.gold} />
    </Pressable>
  );
}

/**
 * The categories a starred ayah or hadith is filed in, as chips, plus one to
 * make a new category and file it there in the same tap. Only shown once it is
 * starred. `starKey` is its star's settings row; `kind` picks whose categories.
 */
export function FavouriteFolders({
  starKey,
  kind = 'ayah',
  onOpenAll,
  bare = false,
}: {
  starKey: string;
  kind?: FavKind;
  onOpenAll?: () => void;
  /** Inside a sheet that has its own title: no heading, no "View all", no rule above. */
  bare?: boolean;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [refused, setRefused] = useState(false);
  const value = settings.get(starKey);
  if (value === undefined) return null;
  const inFolders = parseFolderIds(value);
  const folders = parseFolders(settings.get(FAV_KINDS[kind].foldersKey));

  const add = async () => {
    const id = await createFolderIn(kind, name, starKey);
    if (id === null) {
      setRefused(true);
      return;
    }
    void hapticSaved();
    setAdding(false);
    setName('');
    setRefused(false);
  };

  return (
    <View style={[bare ? styles.bareBox : styles.box, { borderColor: t.line }]}>
      {bare ? null : <View style={styles.head}>
        <Text style={[styles.label, { color: t.textDim }, dir]}>{tr('fav.categories')}</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => {
            onOpenAll?.();
            router.push(kind === 'hadith' ? '/favourite-hadith' : '/favourites');
          }}>
          <Text style={[styles.link, { color: t.gold }]}>{tr('fav.viewAll')}</Text>
        </Pressable>
      </View>}
      <View style={styles.chips}>
        {folders.map((f) => (
          <Chip
            key={f.id}
            label={f.name}
            selected={inFolders.includes(f.id)}
            color={t.gold}
            onPress={() => {
              hapticSelect();
              void toggleFolderAt(starKey, f.id);
            }}
          />
        ))}
        {!adding ? (
          <Chip label={tr('fav.newCategory')} icon="add" selected={false} color={t.gold} onPress={() => setAdding(true)} />
        ) : null}
      </View>
      {adding ? (
        <View style={styles.addRow}>
          <TextInput
            autoFocus
            value={name}
            maxLength={MAX_NAME}
            onChangeText={(v) => {
              setName(v);
              setRefused(false);
            }}
            onSubmitEditing={() => void add()}
            placeholder={tr('fav.namePlaceholder')}
            placeholderTextColor={t.textDim}
            style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.surface }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr('common.save')} hitSlop={6} onPress={() => void add()}>
            <Ionicons name="checkmark-circle" size={28} color={t.leaf} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('common.cancel')}
            hitSlop={6}
            onPress={() => {
              setAdding(false);
              setRefused(false);
            }}>
            <Ionicons name="close-circle-outline" size={28} color={t.textDim} />
          </Pressable>
        </View>
      ) : null}
      {refused ? <Text style={[styles.refused, { color: t.ember }, dir]}>{tr('fav.nameRefused')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: space.sm },
  bareBox: { gap: space.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: font.sm, fontWeight: '600' },
  link: { fontSize: font.sm, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: font.md,
  },
  refused: { fontSize: font.sm },
});
