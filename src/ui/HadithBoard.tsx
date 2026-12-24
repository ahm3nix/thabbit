import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { numAtOrd, useHadithRead } from '@/db/hadithBooks';
import { clearHadithRange, markHadithRange, markHadithRead, removeHadithRead } from '@/db/hadithTrack';
import { BOOK_NAME, chaptersOf, chapterTitle, isBook, isDbBook, type Chapter } from '@/lib/hadith';
import {
  boardItems,
  boardRows,
  placeKey,
  rowKey,
  rowOf,
  type BoardItem,
  type BoardRow,
  type Place,
} from '@/lib/hadithTrack';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { CategorySwitch } from '@/ui/CategorySwitch';
import { HadithCategoryCard, useHadithTracking, useOpenPlace, type HadithStanding } from '@/ui/HadithCategoryCard';
import { Button, Empty, IconButton, Sheet } from '@/ui/kit';

/**
 * A hadith category's board — the Qur'an wall's counterpart, asked for on
 * 2026-10-28: "just like Quran there is no board for Hadith tracking". One row
 * per chapter, a box per hadith; tap one to open it, mark it read, or take a
 * stray read off — which is what a hadith counted by accident had no way to be.
 *
 * Drawn in two places: its own screen (`app/hadith/board/[id].tsx`, a FlatList)
 * and the Hadith side of Tracking (`HadithTracking`, inside the tab's scroll).
 * Both fold the same way — see `boardItems` — so Bukhari whole is 97 one-line
 * chapters until one is opened, not 7,589 boxes to scroll past.
 */
export function useHadithBoard(standing: HadithStanding | undefined) {
  const spans = standing?.spans;
  const rows = useMemo(() => (spans ? boardRows(spans) : []), [spans]);
  // Looked up once: `chaptersOf` builds its list afresh on every call.
  const chapters = useMemo(() => {
    const m = new Map<string, Chapter>();
    for (const b of new Set(rows.map((r) => r.book))) {
      if (isDbBook(b)) for (const c of chaptersOf(b)) m.set(`${b}:${c.ch}`, c);
    }
    return m;
  }, [rows]);
  const read = standing?.readOn ?? EMPTY;
  const nextKey = standing?.next ? placeKey(standing.next) : null;

  const books = useMemo(() => [...new Set(rows.map((r) => r.book))], [rows]);
  const [closedBooks, setClosedBooks] = useState<ReadonlySet<string>>(NONE);
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(NONE);

  // Every book starts closed (his ask, 2026-11-23: books opened in full were
  // confusing). Inside, chapters are folded except the one Continue is in —
  // set once per category, so a read that moves Continue on does not snap the
  // board shut around it.
  const seeded = useRef<number | null>(null);
  const id = standing?.category.id ?? null;
  const nextRow = rowOf(rows, standing?.next ?? null);
  useEffect(() => {
    if (id === null || !rows.length || seeded.current === id) return;
    seeded.current = id;
    setClosedBooks(new Set(rows.map((r) => r.book)));
    setOpenRows(nextRow ? new Set([rowKey(nextRow)]) : NONE);
  }, [id, rows, nextRow]);

  const items = useMemo(() => boardItems(rows, read, closedBooks, openRows), [rows, read, closedBooks, openRows]);

  const toggleRow = useCallback((key: string) => setOpenRows((s) => flip(s, key)), []);
  const toggleBook = useCallback((book: string) => setClosedBooks((s) => flip(s, book)), []);
  // A closed book hides its chapters, so "open" means a book is showing.
  const anyOpen = books.some((b) => !closedBooks.has(b));
  const setAll = useCallback(
    (open: boolean) => {
      setClosedBooks(open ? NONE : new Set(rows.map((r) => r.book)));
      setOpenRows(open ? new Set(rows.filter((r) => r.ch !== null).map(rowKey)) : NONE);
    },
    [rows],
  );
  const foldable = rows.some((r) => r.ch !== null);

  return { items, chapters, read, nextKey, toggleRow, toggleBook, setAll, anyOpen, foldable };
}

export type HadithBoardState = ReturnType<typeof useHadithBoard>;

const EMPTY: ReadonlyMap<string, string> = new Map();
const NONE: ReadonlySet<string> = new Set();

function flip(s: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(s);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export const boardItemKey = (item: BoardItem): string => (item.kind === 'book' ? `book:${item.book}` : rowKey(item.row));

function rowTitle(row: BoardRow, chapter: Chapter | undefined, lang: ReturnType<typeof useLang>): string {
  return chapter ? `${chapter.ch}. ${chapterTitle(chapter, lang)}` : `${row.fromOrd}–${row.toOrd}`;
}

/** The count, the key to the colours, the hint, and opening or closing every chapter at once. */
export function BoardHeader({ standing, board }: { standing: HadithStanding; board: HadithBoardState }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <View style={styles.head}>
      <View style={styles.headTop}>
        <Text style={[styles.meta, styles.flex, { color: t.textDim }, dir]}>
          {tr('htrack.progress', { done: standing.done, total: standing.total })}
        </Text>
        {board.foldable ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hapticSelect();
              board.setAll(!board.anyOpen);
            }}
            style={({ pressed }) => [styles.allBtn, { borderColor: t.line }, pressed && styles.pressed]}>
            <Ionicons name={board.anyOpen ? 'contract-outline' : 'expand-outline'} size={14} color={t.text} />
            <Text style={[styles.allText, { color: t.text }]}>{tr(board.anyOpen ? 'htrack.closeAll' : 'htrack.openAll')}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.legend}>
        <View style={[styles.key, { backgroundColor: t.leaf }]} />
        <Text style={[styles.meta, { color: t.textDim }]}>{tr('htrack.boardRead')}</Text>
        <View style={[styles.key, { backgroundColor: `${t.leaf}${t.dark ? '66' : '4D'}`, borderColor: t.gold, borderWidth: 2 }]} />
        <Text style={[styles.meta, { color: t.textDim }]}>{tr('htrack.boardNext')}</Text>
      </View>
      <Text style={[styles.meta, { color: t.textDim }, dir]}>{tr('htrack.boardHint')}</Text>
    </View>
  );
}

/** One line of the board: a book's heading, or a chapter — folded or with its boxes. */
export function BoardItemView({
  item,
  board,
  onPick,
  onPickRow,
}: {
  item: BoardItem;
  board: HadithBoardState;
  onPick: (p: Place) => void;
  onPickRow: (r: BoardRow) => void;
}) {
  const lang = useLang();
  if (item.kind === 'book') {
    return <BookHead book={item.book} done={item.done} total={item.total} open={item.open} onToggle={board.toggleBook} />;
  }
  const { row } = item;
  return (
    <BoardRowView
      row={row}
      done={item.done}
      open={item.open}
      chapter={row.ch != null ? board.chapters.get(`${row.book}:${row.ch}`) : undefined}
      lang={lang}
      read={board.read}
      nextKey={board.nextKey}
      onPick={onPick}
      onPickRow={onPickRow}
      onToggle={board.toggleRow}
    />
  );
}

const BookHead = memo(function BookHead({
  book,
  done,
  total,
  open,
  onToggle,
}: {
  book: string;
  done: number;
  total: number;
  open: boolean;
  onToggle: (book: string) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => {
        hapticSelect();
        onToggle(book);
      }}
      style={({ pressed }) => [styles.bookHead, pressed && styles.pressed]}>
      <Text style={[styles.book, { color: t.gold }, dir]} numberOfLines={1}>
        {isBook(book) ? tr(BOOK_NAME[book].key) : book}
      </Text>
      <Text style={[styles.meta, { color: done === total ? t.leaf : t.textDim }]}>{`${done}/${total}`}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.gold} />
    </Pressable>
  );
});

/** A box and the gap after it, across and down — the grid `onPress` reads a tap back through. */
const BOX_W = 12;
const BOX_H = 16;
const GAP = 3;

/**
 * A chapter's row. Folded, it is its name, its count and a thin bar. Open, the
 * boxes are plain Views under **one** Pressable, with the box worked out from
 * where the tap landed: a Pressable per box was 7,589 of them for Bukhari
 * whole, and scrolling the board stuttered (2026-10-28, "its glitching like
 * hanging not smooth").
 */
const BoardRowView = memo(function BoardRowView({
  row,
  done,
  open,
  chapter,
  lang,
  read,
  nextKey,
  onPick,
  onPickRow,
  onToggle,
}: {
  row: BoardRow;
  done: number;
  open: boolean;
  chapter: Chapter | undefined;
  lang: ReturnType<typeof useLang>;
  read: ReadonlyMap<string, string>;
  nextKey: string | null;
  onPick: (p: Place) => void;
  onPickRow: (r: BoardRow) => void;
  onToggle: (key: string) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [width, setWidth] = useState(0);
  const count = row.toOrd - row.fromOrd + 1;
  const unread = `${t.leaf}${t.dark ? '66' : '4D'}`;
  const perLine = Math.max(1, Math.floor((width + GAP) / (BOX_W + GAP)));
  const foldable = row.ch !== null;
  const title = rowTitle(row, chapter, lang);

  const boxes = [];
  if (open) {
    for (let o = row.fromOrd; o <= row.toOrd; o++) {
      const k = `${row.book}:${o}`;
      boxes.push(
        <View
          key={o}
          style={[styles.box, { backgroundColor: read.has(k) ? t.leaf : unread }, k === nextKey && { borderColor: t.gold, borderWidth: 2 }]}
        />,
      );
    }
  }

  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        {/* The name folds the row; ⋯ is the whole chapter at once. */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={foldable ? { expanded: open } : undefined}
          disabled={!foldable}
          onPress={() => {
            hapticSelect();
            onToggle(rowKey(row));
          }}
          style={({ pressed }) => [styles.rowName, pressed && styles.pressed]}>
          {foldable ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={t.textDim} /> : null}
          <Text style={[styles.chapter, { color: t.text }, dir]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.meta, { color: done === count ? t.leaf : t.textDim }]}>{`${done}/${count}`}</Text>
        </Pressable>
        <IconButton
          icon="ellipsis-horizontal"
          label={`${tr('htrack.wholeChapter')}: ${title}`}
          onPress={() => {
            hapticSelect();
            onPickRow(row);
          }}
        />
      </View>
      {open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            const col = Math.floor(e.nativeEvent.locationX / (BOX_W + GAP));
            const line = Math.floor(e.nativeEvent.locationY / (BOX_H + GAP));
            if (col >= perLine) return;
            const i = line * perLine + col;
            if (i < 0 || i >= count) return;
            hapticSelect();
            onPick({ book: row.book, ord: row.fromOrd + i });
          }}>
          {/* Not a touch target itself, so the tap's position is the Pressable's. */}
          <View style={styles.boxes} pointerEvents="none">
            {boxes}
          </View>
        </Pressable>
      ) : (
        <View style={[styles.bar, { backgroundColor: unread }]}>
          <View style={[styles.barFill, { backgroundColor: t.leaf, width: `${(done / count) * 100}%` }]} />
        </View>
      )}
    </View>
  );
});

/** The two sheets a board opens: one box, or a whole chapter. */
export function BoardSheets({
  standing,
  board,
  picked,
  pickedRow,
  onClosePicked,
  onClosePickedRow,
}: {
  standing: HadithStanding;
  board: HadithBoardState;
  picked: Place | null;
  pickedRow: BoardRow | null;
  onClosePicked: () => void;
  onClosePickedRow: () => void;
}) {
  const lang = useLang();
  return (
    <>
      <RowSheet
        row={pickedRow}
        title={pickedRow ? rowTitle(pickedRow, pickedRow.ch != null ? board.chapters.get(`${pickedRow.book}:${pickedRow.ch}`) : undefined, lang) : ''}
        categoryId={standing.category.id}
        done={pickedRow ? countRead(pickedRow, board.read) : 0}
        onClose={onClosePickedRow}
      />
      <BoxSheet
        place={picked}
        categoryId={standing.category.id}
        readOn={picked ? (board.read.get(placeKey(picked)) ?? null) : null}
        onClose={onClosePicked}
      />
    </>
  );
}

function countRead(row: BoardRow, read: ReadonlyMap<string, string>): number {
  let done = 0;
  for (let o = row.fromOrd; o <= row.toOrd; o++) if (read.has(`${row.book}:${o}`)) done++;
  return done;
}

/** A whole row: mark every hadith of it read, or take its reads off. */
function RowSheet({
  row,
  title,
  categoryId,
  done,
  onClose,
}: {
  row: BoardRow | null;
  title: string;
  categoryId: number;
  done: number;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [confirming, setConfirming] = useState(false);
  const key = row ? `${row.book}:${row.fromOrd}` : '';
  useEffect(() => setConfirming(false), [key]);
  if (!row) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const count = row.toOrd - row.fromOrd + 1;
  return (
    <Sheet visible onClose={onClose}>
      <Text style={[styles.title, { color: t.text }, dir]}>{title}</Text>
      <Text style={[styles.meta, { color: t.textDim }, dir]}>{tr('htrack.progress', { done, total: count })}</Text>
      {done < count ? (
        <Button
          label={tr('htrack.boardMarkAll', { count: count - done })}
          icon="checkmark-done-outline"
          onPress={() => {
            void hapticSaved();
            void markHadithRange(categoryId, row.book, row.fromOrd, row.toOrd);
            onClose();
          }}
        />
      ) : null}
      {done > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!confirming) {
              hapticSelect();
              setConfirming(true);
              return;
            }
            void clearHadithRange(categoryId, row.book, row.fromOrd, row.toOrd);
            onClose();
          }}
          style={({ pressed }) => [
            styles.remove,
            { borderColor: t.ember, backgroundColor: confirming ? `${t.ember}22` : 'transparent' },
            pressed && styles.pressed,
          ]}>
          <Ionicons name="close-circle-outline" size={18} color={t.ember} />
          <Text style={[styles.removeText, { color: t.ember }]}>
            {confirming ? tr('pageSheet.removeConfirm') : tr('htrack.boardClearAll', { count: done })}
          </Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}

/** What one box is, and the three things that can be done with it. */
function BoxSheet({
  place,
  categoryId,
  readOn,
  onClose,
}: {
  place: Place | null;
  categoryId: number;
  readOn: string | null;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const open = useOpenPlace();
  const [confirming, setConfirming] = useState(false);
  const key = place ? placeKey(place) : '';
  useEffect(() => setConfirming(false), [key]);
  const { data: num } = useHadithRead(
    () => (place && isDbBook(place.book) ? numAtOrd(place.book, place.ord) : Promise.resolve(place ? String(place.ord) : null)),
    key,
  );

  if (!place) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const bookName = isBook(place.book) ? tr(BOOK_NAME[place.book].key) : place.book;
  const read = readOn !== null;

  return (
    <Sheet visible onClose={onClose}>
      <View style={styles.sheetHead}>
        <Text style={[styles.title, { color: t.text }, dir]}>{`${bookName} ${num ?? '…'}`}</Text>
        <View style={[styles.status, read ? { backgroundColor: t.leaf, borderColor: t.leaf } : { borderColor: t.line }]}>
          <Text style={[styles.statusText, { color: read ? t.onLeaf : t.text }]}>
            {read ? tr('pageSheet.loggedOn', { date: readOn }) : tr('pageSheet.notRead')}
          </Text>
        </View>
      </View>
      <Button
        label={tr('htrack.boardOpen')}
        icon="book-outline"
        onPress={() => {
          onClose();
          void open(place);
        }}
      />
      {!read ? (
        <Button
          label={tr('htrack.boardMark')}
          icon="add-circle-outline"
          variant="ghost"
          onPress={() => {
            void hapticSaved();
            void markHadithRead(categoryId, place);
            onClose();
          }}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!confirming) {
              hapticSelect();
              setConfirming(true);
              return;
            }
            void removeHadithRead(categoryId, place);
            onClose();
          }}
          style={({ pressed }) => [
            styles.remove,
            { borderColor: t.ember, backgroundColor: confirming ? `${t.ember}22` : 'transparent' },
            pressed && styles.pressed,
          ]}>
          <Ionicons name="close-circle-outline" size={18} color={t.ember} />
          <Text style={[styles.removeText, { color: t.ember }]}>
            {confirming ? tr('pageSheet.removeConfirm') : tr('htrack.boardRemove')}
          </Text>
        </Pressable>
      )}
    </Sheet>
  );
}

/**
 * The Hadith side of Tracking (2026-10-28: "add hadith tracking to tracking
 * just like Quran"): the hadith categories as the Qur'an's are — a strip to
 * pick one, its card, and its board — under a third segment of the switch.
 *
 * Drawn inside the tab's ScrollView rather than a FlatList: folded, even
 * Bukhari whole is under a hundred short rows.
 */
export function HadithTracking() {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const all = useHadithTracking();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = all.find((s) => s.category.id === selectedId) ?? all[0];
  const board = useHadithBoard(selected);
  const [picked, setPicked] = useState<Place | null>(null);
  const [pickedRow, setPickedRow] = useState<BoardRow | null>(null);
  // A hadith category has no colour of its own; green is what is the user's.
  const chips = useMemo(() => all.map((s) => ({ id: s.category.id, name: s.category.name, color: t.leaf })), [all, t.leaf]);

  if (!selected) {
    return (
      <View style={styles.empty}>
        <Empty>{tr('htrack.noneYet')}</Empty>
        <Button
          label={tr('htrack.new')}
          icon="add-outline"
          onPress={() => router.push({ pathname: '/hadith/category/[id]', params: { id: 'new' } })}
        />
      </View>
    );
  }

  return (
    <View style={styles.tracking}>
      {all.length > 1 ? <CategorySwitch items={chips} selectedId={selected.category.id} onSelect={setSelectedId} /> : null}
      <HadithCategoryCard s={selected} board={false} />
      <BoardHeader standing={selected} board={board} />
      <View>
        {board.items.map((item) => (
          <BoardItemView key={boardItemKey(item)} item={item} board={board} onPick={setPicked} onPickRow={setPickedRow} />
        ))}
      </View>
      {!board.items.length ? <Empty>{tr('htrack.noSpans')}</Empty> : null}
      <BoardSheets
        standing={selected}
        board={board}
        picked={picked}
        pickedRow={pickedRow}
        onClosePicked={() => setPicked(null)}
        onClosePickedRow={() => setPickedRow(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tracking: { gap: space.md, paddingTop: space.md },
  empty: { gap: space.md, paddingTop: space.lg },
  head: { gap: space.xs, paddingVertical: space.md },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  allBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
  },
  allText: { fontSize: font.xs, fontWeight: '700' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  key: { width: 12, height: 14, borderRadius: 2, marginStart: space.sm },
  meta: { fontSize: font.sm, fontVariant: ['tabular-nums'] },
  bookHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.md, paddingBottom: space.xs },
  book: { flex: 1, fontSize: font.md, fontWeight: '700' },
  row: { paddingVertical: space.xs, gap: space.xs },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  rowName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  chapter: { flex: 1, fontSize: font.sm, fontWeight: '600' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  box: { width: BOX_W, height: BOX_H, borderRadius: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { flex: 1, fontSize: font.lg, fontWeight: '700' },
  status: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 3 },
  statusText: { fontSize: font.xs, fontWeight: '700' },
  remove: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.md,
  },
  removeText: { fontSize: font.md, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
