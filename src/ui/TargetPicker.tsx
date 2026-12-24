import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { earnsByLine } from '@/lib/credit';
import {
  isWholePages,
  LINES_PER_PAGE,
  roundTarget,
  splitTarget,
  targetFromInput,
  targetInLines,
  type TargetUnit,
} from '@/lib/target';
import { useFeature } from '@/state/featurePrefs';
import { useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Body, Button, Chip, Label, NumberPad, Sheet } from '@/ui/kit';

/**
 * The daily target, typed rather than chosen.
 *
 * Six chips and a half-page stepper covered the common answers and nothing
 * else. Reported on device: *"i cannot choose 0.1 like 1.5 … please make thing
 * that i manually add pages lines"* — a tenth of a page is a real target for
 * someone holding a long range down beside a full day, and a page and a half is
 * what most people who read "about a page and a half" would actually say.
 *
 * **Two units, one stored number.** Pages are what the app records and what it
 * keeps; lines are the unit a target is often *set* in — a teacher gives eight
 * lines a day, not 0.53 pages — so the pad takes either and converts on the way
 * in. Fifteen lines to a page, said on the sheet so the conversion is never a
 * silent one; see `src/lib/target.ts`.
 */
export function TargetPicker({
  visible,
  value,
  max,
  onClose,
  onSave,
}: {
  visible: boolean;
  /** The target as it stands, in pages a day. 0 when none is set. */
  value: number;
  /** The longest target worth allowing: the range's own length. */
  max: number;
  onClose: () => void;
  onSave: (pages: number) => void;
}) {
  const t = useTheme();
  const tr = useT();
  // With tasmee' on, a lines target records only what is revealed — see `recordDwell`.
  const byReveal = useFeature('tasmee');
  const [unit, setUnit] = useState<TargetUnit>('pages');
  const [draft, setDraft] = useState('');

  /*
   * Reseeded on the way in, so a sheet closed halfway leaves nothing behind and
   * reopening shows what is actually stored. An unset target opens empty rather
   * than at "0" — nothing typed yet is a different state from a chosen zero,
   * and the Clear button below is how zero is chosen.
   */
  useEffect(() => {
    if (!visible) return;
    setUnit('pages');
    setDraft(value > 0 ? String(value) : '');
  }, [visible, value]);

  /** Switching unit converts what is already typed rather than dropping it. */
  const switchTo = (next: TargetUnit) => {
    if (next === unit) return;
    const pages = targetFromInput(draft, unit);
    setUnit(next);
    if (pages === null || pages === 0) return setDraft('');
    setDraft(next === 'lines' ? String(targetInLines(pages)) : String(pages));
  };

  const typed = targetFromInput(draft, unit);
  const capped = typed === null ? null : roundTarget(Math.min(typed, max));

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Label>{tr('target.heading')}</Label>

      <View style={styles.chips}>
        <Chip
          label={tr('target.unitPages')}
          selected={unit === 'pages'}
          onPress={() => switchTo('pages')}
        />
        <Chip
          label={tr('target.unitLines')}
          selected={unit === 'lines'}
          onPress={() => switchTo('lines')}
        />
      </View>

      <NumberPad
        value={draft}
        onChange={setDraft}
        // A target is a rate, so the pad takes a point — but only in pages.
        // There is no such thing as half a line to anyone reading one.
        decimal={unit === 'pages'}
        maxDigits={4}
        placeholder={unit === 'pages' ? tr('target.padPages') : tr('target.padLines')}
      />

      {/* What the number means, in the unit that was not typed. Printed while
          typing rather than after saving, because the whole difficulty with a
          fractional target is not knowing what you have asked for. */}
      {capped !== null && capped > 0 ? (
        <Text style={[styles.gloss, { color: t.text }]}>
          {tr('target.means', {
            amount:
              unit === 'pages'
                ? tr('common.lines', { count: targetInLines(capped) })
                : targetLabel(capped, tr),
          })}
        </Text>
      ) : null}

      {/* What a target under a page actually does, said where it is set.
          Reading a page then takes days, and the page is recorded on the day it
          is finished rather than the first evening — the whole of the change
          `src/lib/credit.ts` describes, in one line. */}
      {capped !== null && earnsByLine(capped) ? (
        <Body dim>
          {byReveal ? tr('target.linesByReveal') : tr('target.pageTakesDays', { count: Math.ceil(1 / capped) })}
        </Body>
      ) : null}

      <Body dim>{tr('target.linesPerPage', { count: LINES_PER_PAGE })}</Body>
      {/* Only when it bites. A silent clamp is the app changing the answer. */}
      {typed !== null && typed > max ? <Body dim>{tr('target.capped', { count: max })}</Body> : null}

      <Button
        label={tr('common.done')}
        icon="checkmark-outline"
        disabled={capped === null || capped <= 0}
        onPress={() => {
          if (capped === null || capped <= 0) return;
          onSave(capped);
          onClose();
        }}
      />
      <Button
        label={tr('tracking.noTarget')}
        variant="ghost"
        onPress={() => {
          onSave(0);
          onClose();
        }}
      />
    </Sheet>
  );
}

/**
 * A daily target said the way someone would say it out loud.
 *
 * Whole pages stay pages. Anything else is read back as pages *and lines*,
 * because "1.53 pages a day" is a sum the reader is invited to check rather than
 * an amount they can go and read — the same objection `describeRate` makes to
 * printing "0.6 a day". Under a page it is lines alone.
 *
 * Exported because the plan card has to say the number back in exactly the
 * words the sheet used to take it in, or the reader has been handed two
 * descriptions of one target.
 */
export function targetLabel(target: number, tr: ReturnType<typeof useT>): string {
  if (isWholePages(target)) return tr('common.pages', { count: target });
  const { pages, lines } = splitTarget(target);
  if (pages === 0) return tr('common.lines', { count: lines });
  if (lines === 0) return tr('common.pages', { count: pages });
  return tr('target.pagesAndLines', {
    pages: tr('common.pages', { count: pages }),
    lines: tr('common.lines', { count: lines }),
  });
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  gloss: { fontSize: font.md, fontWeight: '700' },
});
