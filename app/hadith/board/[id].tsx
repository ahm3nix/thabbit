import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList } from 'react-native';

import type { BoardRow, Place } from '@/lib/hadithTrack';
import { useT } from '@/state/langPrefs';
import { useHadithTracking } from '@/ui/HadithCategoryCard';
import { BoardHeader, BoardItemView, BoardSheets, boardItemKey, useHadithBoard } from '@/ui/HadithBoard';
import { Empty } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * A hadith category's board on a screen of its own, opened from the grid icon
 * on its card. The board itself — folding, boxes, sheets — is `HadithBoard`,
 * shared with the Hadith side of Tracking.
 *
 * A FlatList of rows, not the screen's ScrollView: with every chapter opened,
 * Bukhari whole is 7,589 boxes, and only the rows on screen need drawing.
 */
export default function HadithBoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useT();
  const standing = useHadithTracking().find((s) => s.category.id === Number(id));
  const board = useHadithBoard(standing);
  const [picked, setPicked] = useState<Place | null>(null);
  const [pickedRow, setPickedRow] = useState<BoardRow | null>(null);

  if (!standing) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('htrack.board') }} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title: standing.category.name }} />
      <FlatList
        data={board.items}
        keyExtractor={boardItemKey}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        ListHeaderComponent={<BoardHeader standing={standing} board={board} />}
        ListEmptyComponent={<Empty>{tr('htrack.noSpans')}</Empty>}
        renderItem={({ item }) => <BoardItemView item={item} board={board} onPick={setPicked} onPickRow={setPickedRow} />}
      />
      <BoardSheets
        standing={standing}
        board={board}
        picked={picked}
        pickedRow={pickedRow}
        onClosePicked={() => setPicked(null)}
        onClosePickedRow={() => setPickedRow(null)}
      />
    </Screen>
  );
}
