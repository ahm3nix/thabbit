import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { TOTAL_JUZ, pagesOfJuz } from '@/lib/mushaf';
import { useT } from '@/state/langPrefs';
import { font, fonts, radius, space, useTheme } from '@/theme';

/**
 * The 604-page mushaf as 30 juz rows — the layout ported from the prototype
 * (`hifz-app (1).jsx:542-561`). Shared by the Mushaf Wall and the memorized
 * editor, which differ only in what each tile means.
 *
 * Tiles are plain Views at the prototype's 12x16, which renders fine at 604 of
 * them; each row is memoized so toggling one page doesn't repaint the rest.
 */
export type TileStyle = {
  fill: string;
  border?: string;
  /** Wider than a hairline — a page read outside the range is ringed in its colour. */
  borderWidth?: number;
  /** A dot in the middle of the tile — gold for a page marked Solid. */
  dot?: string;
  /**
   * How much of the page has been read in lines, 0-1, drawn as `partFill`
   * from the top down — the way the cover lifts when revealing.
   */
  part?: number;
  partFill?: string;
};

type Props = {
  tileStyle: (page: number) => TileStyle;
  onPressPage: (page: number) => void;
  /** Omit to leave long-press unhandled — the memorized editor has no reader. */
  onLongPressPage?: (page: number) => void;
  /** Omit to make juz numbers inert rather than tappable. */
  onPressJuz?: (juz: number) => void;
  /** Drawn with an amber wash — used for the juz on rotation today. */
  highlightJuz?: number;
  /** Extra text at the end of a row, e.g. "12/20". */
  rowLabel?: (juz: number) => string | undefined;
  /**
   * Rows as **juz strips**: each juz one row, its pages running right to left
   * as one strip the way the mushaf reads, rather than wrapping as a block of
   * tiles.
   *
   * The strips carried the juz's traditional name until 2026-10-03, when he
   * asked for them gone: on a phone the name was cut off and took the width
   * the boxes needed. Now the row is the juz number and tall boxes.
   */
  strips?: boolean;
  /**
   * Which juz to draw; all thirty when omitted. Tracking used to draw only the
   * juz its range touches, and on 2026-10-16 asked for the whole mushaf back:
   * "the board comes with all 30 juz".
   */
  showJuz?: (juz: number) => boolean;
  /**
   * The juz's first and last page under its number — for the Clear screen,
   * where knowing *which* pages a box is matters: "I can't see what page
   * number I am clearing", 2026-10-16.
   */
  pageNumbers?: boolean;
  /** Boxes picked for an action — an ember ring and a check. */
  selected?: ReadonlySet<number>;
  /** The colour of `selected`. */
  selectColor?: string;
};

export function JuzGrid({
  tileStyle,
  onPressPage,
  onLongPressPage,
  onPressJuz,
  highlightJuz,
  rowLabel,
  strips = false,
  showJuz,
  pageNumbers = false,
  selected,
  selectColor,
}: Props) {
  return (
    <View style={[styles.grid, strips && styles.stripGrid]}>
      {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1)
        .filter((juz) => !showJuz || showJuz(juz))
        .map((juz) => (
        <JuzRow
          key={juz}
          juz={juz}
          tileStyle={tileStyle}
          onPressPage={onPressPage}
          onLongPressPage={onLongPressPage}
          onPressJuz={onPressJuz}
          highlighted={juz === highlightJuz}
          label={rowLabel?.(juz)}
          strips={strips}
          pageNumbers={pageNumbers}
          selected={selected}
          selectColor={selectColor}
        />
        ))}
    </View>
  );
}

const JuzRow = memo(function JuzRow({
  juz,
  tileStyle,
  onPressPage,
  onLongPressPage,
  onPressJuz,
  highlighted,
  label,
  strips,
  pageNumbers,
  selected,
  selectColor,
}: {
  juz: number;
  tileStyle: (page: number) => TileStyle;
  onPressPage: (page: number) => void;
  onLongPressPage?: (page: number) => void;
  onPressJuz?: (juz: number) => void;
  highlighted?: boolean;
  label?: string;
  strips?: boolean;
  pageNumbers?: boolean;
  selected?: ReadonlySet<number>;
  selectColor?: string;
}) {
  const t = useTheme();
  const tr = useT();
  const pages = pagesOfJuz(juz);

  return (
    <View style={[styles.row, highlighted && { backgroundColor: `${t.amber}22` }]}>
      <Pressable
        accessibilityRole={onPressJuz ? 'button' : 'text'}
        accessibilityLabel={tr(onPressJuz ? 'grid.juzAllA11y' : 'grid.juzA11y', { juz })}
        disabled={!onPressJuz}
        onPress={() => onPressJuz?.(juz)}
        hitSlop={6}
        style={[styles.juzLabel, pageNumbers && styles.juzLabelWide]}>
        <Text style={[strips ? styles.stripJuzText : styles.juzText, { color: highlighted ? t.amber : t.gold }]}>
          {strips ? String(juz) : String(juz).padStart(2, '0')}
        </Text>
        {pageNumbers ? (
          <Text style={[styles.pagesText, { color: t.textDim }]}>{`${pages[0]}–${pages[pages.length - 1]}`}</Text>
        ) : null}
      </Pressable>
      {/* A hairline gutter, so thirty rows read as a numbered field rather than
          a loose grid. Juz are numbered in the mushaf itself, so the sequence is
          information rather than ornament. */}
      {strips ? null : <View style={[styles.gutter, { backgroundColor: highlighted ? t.amber : t.line }]} />}

      <View style={strips ? styles.strip : styles.tiles}>
        {pages.map((page) => {
          const { fill, border, borderWidth, dot, part, partFill } = tileStyle(page);
          const picked = selected?.has(page) ?? false;
          return (
            <Pressable
              key={page}
              accessibilityRole="button"
              accessibilityLabel={tr('common.page', { page })}
              onPress={() => onPressPage(page)}
              onLongPress={onLongPressPage ? () => onLongPressPage(page) : undefined}
              hitSlop={3}
              style={[
                strips ? styles.segment : styles.tile,
                { backgroundColor: fill, borderColor: border ?? 'transparent' },
                borderWidth ? { borderWidth } : null,
                picked ? { borderColor: selectColor ?? t.ember, borderWidth: 2 } : null,
              ]}>
              {part && partFill ? (
                <View
                  style={[styles.part, { height: `${Math.min(1, part) * 100}%`, backgroundColor: partFill }]}
                />
              ) : null}
              {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
              {picked ? <Ionicons name="checkmark" size={12} color={selectColor ?? t.ember} style={styles.check} /> : null}
            </Pressable>
          );
        })}
      </View>

      {label ? <Text style={[styles.rowLabel, { color: t.textDim }]}>{label}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  grid: { gap: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 3,
    paddingHorizontal: space.xs,
    borderRadius: radius.sm,
  },
  juzLabel: { width: 22, alignItems: 'flex-end' },
  juzLabelWide: { width: 40, alignItems: 'center' },
  pagesText: { fontSize: 8.5, fontFamily: fonts.mono },
  check: { position: 'absolute' },
  // Mono so thirty two-digit numbers form a straight column rather than a ragged
  // one — the difference between a readout and a list.
  juzText: { fontSize: font.xs, fontFamily: fonts.mono, letterSpacing: 0.5 },
  gutter: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  tiles: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  tile: { width: 12, height: 16, borderRadius: 2, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  rowLabel: { fontSize: 9, width: 34, textAlign: 'right', fontFamily: fonts.mono },
  stripGrid: { gap: space.sm },
  stripJuzText: { fontSize: font.sm, fontFamily: fonts.mono, fontWeight: '700' },
  // The mushaf reads right to left, so the first page of the juz is on the right.
  strip: { flex: 1, flexDirection: 'row-reverse', gap: 2 },
  // Twice the height they had: a box is a thing you tap now, not only look at.
  segment: {
    flex: 1,
    height: 28,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  part: { position: 'absolute', top: 0, left: 0, right: 0 },
});
