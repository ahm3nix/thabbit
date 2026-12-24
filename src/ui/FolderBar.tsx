import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { createFolderIn, deleteFolder, renameFolder } from '@/db/favourites';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { MAX_NAME, type FavKind, type Folder } from '@/lib/favourites';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Button, Chip } from '@/ui/kit';

/** 'all', 'none' (starred but in no category), or a category's id. */
export type FolderFilter = 'all' | 'none' | number;

/**
 * The top of a favourites screen: a chip per category to filter by, "No
 * category" when anything is unsorted, "+ New category", and — with one picked —
 * rename and delete. Shared by the ayah and the hadith favourites, which keep
 * separate categories (`kind`); it was the ayah screen's own until 2026-10-27.
 */
export function FolderBar({
  kind,
  folders,
  active,
  onFilter,
  hasUnsorted,
  deleteHint,
}: {
  kind: FavKind;
  folders: readonly Folder[];
  active: FolderFilter;
  onFilter: (f: FolderFilter) => void;
  hasUnsorted: boolean;
  /** What happens to the category's contents, said under the delete button. */
  deleteHint: string;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [editing, setEditing] = useState<'new' | 'rename' | null>(null);
  const [name, setName] = useState('');
  const [refused, setRefused] = useState(false);

  const submit = async () => {
    const ok =
      editing === 'new'
        ? (await createFolderIn(kind, name)) !== null
        : typeof active === 'number' && (await renameFolder(active, name, kind));
    if (!ok) {
      setRefused(true);
      return;
    }
    void hapticSaved();
    setEditing(null);
    setName('');
    setRefused(false);
  };

  return (
    <>
      <View style={styles.chips}>
        <Chip label={tr('fav.all')} selected={active === 'all'} color={t.gold} onPress={() => onFilter('all')} />
        {folders.map((f) => (
          <Chip key={f.id} label={f.name} selected={active === f.id} color={t.gold} onPress={() => onFilter(f.id)} />
        ))}
        {hasUnsorted && folders.length ? (
          <Chip label={tr('fav.unsorted')} selected={active === 'none'} color={t.gold} onPress={() => onFilter('none')} />
        ) : null}
        <Chip
          label={tr('fav.newCategory')}
          icon="add"
          selected={false}
          color={t.gold}
          onPress={() => {
            setEditing('new');
            setName('');
            setRefused(false);
          }}
        />
      </View>

      {editing ? (
        <View style={styles.addRow}>
          <TextInput
            autoFocus
            value={name}
            maxLength={MAX_NAME}
            onChangeText={(v) => {
              setName(v);
              setRefused(false);
            }}
            onSubmitEditing={() => void submit()}
            placeholder={tr('fav.namePlaceholder')}
            placeholderTextColor={t.textDim}
            style={[styles.input, { color: t.text, borderColor: t.line, backgroundColor: t.surface }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr('common.save')} hitSlop={6} onPress={() => void submit()}>
            <Ionicons name="checkmark-circle" size={28} color={t.leaf} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('common.cancel')} hitSlop={6} onPress={() => setEditing(null)}>
            <Ionicons name="close-circle-outline" size={28} color={t.textDim} />
          </Pressable>
        </View>
      ) : null}
      {refused ? <Text style={[styles.refused, { color: t.ember }, dir]}>{tr('fav.nameRefused')}</Text> : null}

      {typeof active === 'number' && !editing ? (
        <View style={styles.actions}>
          <Button
            label={tr('fav.rename')}
            icon="create-outline"
            variant="ghost"
            onPress={() => {
              setEditing('rename');
              setName(folders.find((f) => f.id === active)?.name ?? '');
            }}
          />
          <Button
            label={tr('fav.deleteCategory')}
            icon="trash-outline"
            variant="ghost"
            onPress={() => {
              hapticSelect();
              onFilter('all');
              void deleteFolder(active, kind);
            }}
          />
        </View>
      ) : null}
      {typeof active === 'number' && !editing ? <Body dim>{deleteHint}</Body> : null}
    </>
  );
}

/** A category deleted elsewhere falls back to All rather than an empty screen. */
export function liveFilter(filter: FolderFilter, folders: readonly Folder[]): FolderFilter {
  return typeof filter === 'number' && !folders.some((f) => f.id === filter) ? 'all' : filter;
}

/** Whether a starred thing in `inFolders` shows under the filter. */
export function inFilter(filter: FolderFilter, inFolders: readonly number[]): boolean {
  return filter === 'all' ? true : filter === 'none' ? inFolders.length === 0 : inFolders.includes(filter);
}

const styles = StyleSheet.create({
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
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
});
