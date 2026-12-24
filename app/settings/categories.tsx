import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Link, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  activeCategoriesQuery,
  allRangesQuery,
  moveCategory,
  rangesByCategory,
} from '@/db/categories';
import { Text } from '@/ui/AppText';
import { type Category, type CategoryRange } from '@/db/schema';
import { spansSize } from '@/lib/bookmark';
import { describeRanges, spansOf } from '@/lib/range';
import { useT } from '@/state/langPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { type IconName } from '@/ui/categoryOptions';
import { Body, Button, Empty, IconButton, Name, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

export default function CategoriesScreen() {
  const router = useRouter();
  const tr = useT();
  const { data: active } = useLiveQuery(activeCategoriesQuery);
  // One query for every category's ranges rather than one per row — see
  // `allRangesQuery`. Grouped here, so each row is handed only its own.
  const { data: rangeRows, updatedAt: rangesLoadedAt } = useLiveQuery(allRangesQuery);
  const ranges = rangesByCategory(rangeRows);
  // `[]` is what this query returns before it has run *and* for a category
  // tracking the whole mushaf, so the rows alone cannot tell the two apart —
  // and every row would say "the whole mushaf" for a frame. See the same note
  // in the reader.
  const rangesLoaded = rangesLoadedAt !== undefined;

  return (
    <Screen>
      <Body dim>{tr('categories.intro')}</Body>

      <SectionHeader>{tr('categories.yours')}</SectionHeader>
      {active?.length ? (
        <View style={styles.list}>
          {active.map((c, i) => (
            <LedgerRow
              key={c.id}
              category={c}
              ranges={rangesLoaded ? (ranges.get(c.id) ?? []) : null}
              onEdit={() => router.push(`/settings/category/${c.id}`)}
              onUp={i > 0 ? () => moveCategory(c.id, -1) : undefined}
              onDown={i < active.length - 1 ? () => moveCategory(c.id, 1) : undefined}
            />
          ))}
        </View>
      ) : (
        <Empty>{tr('categories.empty')}</Empty>
      )}

      <View style={styles.add}>
        <Link href="/settings/category/new" asChild>
          <Button label={tr('common.addCategory')} icon="add" onPress={() => {}} />
        </Link>
      </View>

    </Screen>
  );
}

/**
 * One entry in the register: a colour rule on the leading edge, the name it was
 * given — in whichever script that was — and the category's facts on a quiet
 * line below.
 */
function LedgerRow({
  category,
  ranges,
  onEdit,
  onUp,
  onDown,
}: {
  category: Category;
  /** Null until the ranges have loaded — not the same as none. */
  ranges: readonly CategoryRange[] | null;
  onEdit: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  /**
   * Only things the user can actually change from the editor.
   *
   * This line used to advertise `countsTowardStrength` and `rotation` — columns
   * left over from the model before bookmarks, neither of which any screen can
   * edit. Describing a setting that cannot be reached is worse than not
   * describing it. (`dailyGoal` is editable again, but on Tracking, where the
   * finish date it changes is on screen beside it.)
   */
  const facts = [
    // Named, not spanned. A category covering Al-Baqarah and juz 30 reads as
    // both — a page span from the first to the last would be a range it does
    // not track.
    ranges === null
      ? ''
      : ranges.length
        ? `${describeRanges(ranges, tr)} · ${tr('categories.trackedPages', {
            count: spansSize(spansOf(ranges)),
          })}`
        : tr('categories.wholeMushaf'),
    category.bookmarkPage === null
      ? tr('categories.notStarted')
      : tr('categories.atPage', { page: category.bookmarkPage }),
  ].filter(Boolean);

  return (
    <View style={[styles.row, panel(t)]}>
      <View style={[styles.rule, { backgroundColor: category.color }]} />

      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Ionicons name={category.icon as IconName} size={18} color={category.color} />
          <View style={styles.rowNames}>
            <Name tone={t.textDim}>{category.name}</Name>
          </View>
        </View>

        <Text style={[styles.facts, { color: t.textDim }]}>{facts.join(' · ')}</Text>
      </View>

      <View style={styles.actions}>
        <IconButton icon="chevron-up" label={tr('categories.upA11y', { name: category.name })} onPress={onUp ?? (() => {})} disabled={!onUp} />
        <IconButton icon="chevron-down" label={tr('categories.downA11y', { name: category.name })} onPress={onDown ?? (() => {})} disabled={!onDown} />
        <IconButton icon="create-outline" label={tr('categories.editA11y', { name: category.name })} onPress={onEdit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingRight: space.sm,
    overflow: 'hidden',
  },
  rule: { width: 4, alignSelf: 'stretch' },
  rowBody: { flex: 1, paddingVertical: space.md, gap: space.xs },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowNames: { flex: 1 },
  facts: { fontSize: font.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  add: { marginTop: space.lg },
});
