import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import {
  countReviews,
  createCategory,
  getCategory,
  getCategoryRanges,
  removeCategory,
  setCategoryRanges,
  updateCategory,
} from '@/db/categories';
import { Text } from '@/ui/AppText';
import { syncRemindersFromDb } from '@/db/reminders';
import { type Vision } from '@/db/schema';
import { rangeSize, spansSize } from '@/lib/bookmark';
import {
  displayReminderTime,
  formatReminderTime,
  formatReminderTimes,
  parseReminderTime,
  parseReminderTimes,
  type ReminderTime,
} from '@/lib/reminderTime';
import { formatDays, parseDays, WEEK } from '@/lib/weekdays';
import { isArabicText } from '@/lib/script';
import { TOTAL_JUZ, TOTAL_PAGES, isValidPage, pagesOfJuz } from '@/lib/mushaf';
import { SURAH_COUNT, SURAHS, ayahCount, surahRangeOfPages } from '@/lib/mushafNav';
import {
  describeRange,
  juzRangeOfPages,
  resolveRange,
  spansOf,
  wholeSurahs,
  type RangeInput,
  type TrackedRange,
} from '@/lib/range';
import { localeTag } from '@/lib/i18n';
import { useLang, useT } from '@/state/langPrefs';
import { VISION_LABEL } from '@/state/visionPrefs';
import { font, radius, space, useTheme } from '@/theme';
import {
  COLOR_CHOICES,
  DEFAULT_COLOR,
  DEFAULT_ICON,
  ICON_CHOICES,
  type IconName,
} from '@/ui/categoryOptions';
import {
  Body,
  Button,
  Card,
  Chip,
  Field,
  IconButton,
  Label,
  NumberField,
  SectionHeader,
  SwitchRow,
} from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { TimeField } from '@/ui/TimeField';
import { SurahPicker } from '@/ui/SurahPicker';
import { VisionSwitch } from '@/ui/VisionSwitch';

/**
 * How the range being built is named. All four end in the same pair of page
 * numbers, because pages are what a review is made of. This is only about which
 * question is easier to answer, and people hold their revision in all four:
 * "I'm doing Yunus to Ya-Sin", "the last two juz", "Al-Baqarah 1 to 141",
 * "pages 582 to 604".
 */
type RangeMode = 'surahs' | 'ayahs' | 'juz' | 'pages';

/**
 * The half-built range: the controls, not the answer.
 *
 * Kept as its own shape because a category now holds a *list* of ranges and
 * this is the one being composed to add to it. Emptied after each add, and
 * refilled when a listed range is opened for editing.
 */
type Builder = {
  rangeMode: RangeMode;
  /** Empty means "no end given" — the start or the end of the mushaf. */
  pageFrom: string;
  pageTo: string;
  fromJuz: string;
  toJuz: string;
  /** Shared by the surah and ayah modes, so switching between them keeps the ends. */
  fromSurah: number | null;
  toSurah: number | null;
  fromAyah: string;
  toAyah: string;
};

type Draft = Builder & {
  name: string;
  color: string;
  icon: IconName;
  vision: Vision;
  /**
   * The stretches this category tracks. **Empty means the whole mushaf**, which
   * is what a category that has committed to nothing means.
   */
  ranges: TrackedRange[];
  /**
   * Which listed range the builder is currently editing, or null when it is
   * composing a new one.
   *
   * **This index is the fix for a range that vanished.** Editing used to lift
   * the range *out* of the list and into the builder, so from the moment the
   * pencil was tapped the only copy of it was whatever the controls could be
   * resolved back to — and any state where they resolved to nothing (both page
   * boxes cleared to retype them, a juz range with the Surahs chip tapped) saved
   * the category with that range gone. The user's words: "when i edit the range
   * it get deleted, it didn't get edited". Now the range stays in the list the
   * whole time, the builder is a view onto it, and an unfinished edit falls back
   * to what was already there rather than to nothing.
   */
  editing: number | null;
  /** `HH:MM`, or several comma-separated (`formatReminderTimes`), or null for none. */
  remindAt: string | null;
  /** The weekdays it is read on, 0 = Sunday; null for every day. See `categories.days`. */
  days: number[] | null;
};

/**
 * When a reminder starts if the user has never said otherwise.
 *
 * After 'isha, which is when the evening sitting usually is. Only ever a
 * starting point — the chips and the steppers are right there.
 */
const DEFAULT_REMIND_AT = '20:30';

/** The times a hafiz actually sits down: after fajr, mid-morning, after 'isha. */
const REMIND_PRESETS = ['05:30', '09:00', '17:00', '20:30'] as const;

const EMPTY_BUILDER: Builder = {
  rangeMode: 'surahs',
  pageFrom: '',
  pageTo: '',
  fromJuz: '',
  toJuz: '',
  fromSurah: null,
  toSurah: null,
  fromAyah: '',
  toAyah: '',
};

const NEW_DRAFT: Draft = {
  ...EMPTY_BUILDER,
  name: '',
  color: DEFAULT_COLOR,
  icon: DEFAULT_ICON,
  vision: 'memory',
  ranges: [],
  editing: null,
  remindAt: null,
  days: null,
};

export default function CategoryEditor() {
  const { id, vision: visionParam } = useLocalSearchParams<{ id: string; vision?: string }>();
  const isNew = id === 'new';
  const categoryId = isNew ? null : Number(id);

  const router = useRouter();
  const navigation = useNavigation();
  const t = useTheme();
  const tr = useT();
  const lang = useLang();

  // A new category opened from a side of Today belongs to that side — the user
  // was already looking at Seeing or Memory when they tapped Add.
  const [draft, setDraft] = useState<Draft>(() =>
    visionParam === 'seeing' || visionParam === 'memory'
      ? { ...NEW_DRAFT, vision: visionParam }
      : NEW_DRAFT,
  );
  const [loaded, setLoaded] = useState(isNew);
  /** The screen stays up while reminders are set, and a second tap on Save would add the category twice. */
  const saving = useRef(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  /** Which reminder time has its clock open — one at a time, or the card is all steppers. */
  const [openTime, setOpenTime] = useState<number | null>(0);

  useEffect(() => {
    navigation.setOptions({ title: tr(isNew ? 'editor.newTitle' : 'editor.editTitle') });
  }, [navigation, isNew, tr]);

  useEffect(() => {
    if (categoryId === null) return;
    let cancelled = false;
    (async () => {
      const [row, n, ranges] = await Promise.all([
        getCategory(categoryId),
        countReviews(categoryId),
        getCategoryRanges(categoryId),
      ]);
      if (cancelled || !row) return;
      setDraft(draftOf(row, ranges));
      setReviewCount(n);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [categoryId]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const trimmedName = draft.name.trim();
  const mode = draft.rangeMode;

  /**
   * The range is optional, so "blank" and "wrong" are different answers.
   *
   * Blank on both ends is the common case and means the whole mushaf. Blank on
   * one end means the other end only — "from page 500 on" is a real thing to
   * track, and so is "from Ya-Sin to the end". Ayahs are the exception: half an
   * ayah reference is not a range, it is an unfinished sentence, so that mode
   * asks for both ends outright.
   */
  const noRange =
    mode === 'surahs'
      ? draft.fromSurah === null && draft.toSurah === null
      : mode === 'juz'
        ? draft.fromJuz === '' && draft.toJuz === ''
        : mode === 'pages'
          ? draft.pageFrom === '' && draft.pageTo === ''
          : false;

  const endsOk =
    mode === 'pages'
      ? (draft.pageFrom === '' || isValidPage(Number(draft.pageFrom))) &&
        (draft.pageTo === '' || isValidPage(Number(draft.pageTo)))
      : mode === 'juz'
        ? (draft.fromJuz === '' || isJuz(Number(draft.fromJuz))) &&
          (draft.toJuz === '' || isJuz(Number(draft.toJuz)))
        : true;

  /**
   * What the user has named, in the mode they named it in. Blank ends fall to
   * the ends of the mushaf; a backwards range is turned round by `resolveRange`.
   * Null means "not enough to go on yet", never "the whole mushaf" — that is
   * `noRange`, and the two must not be confused or an unfinished ayah reference
   * would silently save as the entire Qur'an.
   */
  const rangeInput: RangeInput | null = useMemo(() => {
    if (noRange) return null;
    if (mode === 'pages') {
      return {
        mode: 'pages',
        from: draft.pageFrom === '' ? 1 : Number(draft.pageFrom),
        to: draft.pageTo === '' ? TOTAL_PAGES : Number(draft.pageTo),
      };
    }
    if (mode === 'juz') {
      return {
        mode: 'juz',
        fromJuz: draft.fromJuz === '' ? 1 : Number(draft.fromJuz),
        toJuz: draft.toJuz === '' ? TOTAL_JUZ : Number(draft.toJuz),
      };
    }
    if (mode === 'surahs') {
      return {
        mode: 'surahs',
        fromSurah: draft.fromSurah ?? 1,
        toSurah: draft.toSurah ?? SURAH_COUNT,
      };
    }
    if (draft.fromSurah === null || draft.toSurah === null) return null;
    if (draft.fromAyah === '' || draft.toAyah === '') return null;
    return {
      mode: 'ayahs',
      fromSurah: draft.fromSurah,
      fromAyah: Number(draft.fromAyah),
      toSurah: draft.toSurah,
      toAyah: Number(draft.toAyah),
    };
  }, [draft, mode, noRange]);

  const resolved = useMemo(
    () => (rangeInput && endsOk ? resolveRange(rangeInput) : null),
    [rangeInput, endsOk],
  );

  const canSave = trimmedName.length > 0 && endsOk && (noRange || resolved !== null);

  /** Why the button is dimmed. Never a dead button with nothing said. */
  const blocker = !trimmedName
    ? tr('editor.blockerName')
    : !endsOk
      ? mode === 'juz'
        ? tr('editor.blockerJuz', { total: TOTAL_JUZ })
        : tr('editor.blockerPages', { total: TOTAL_PAGES })
      : noRange || resolved !== null
        ? null
        : mode === 'ayahs'
          ? draft.fromSurah === null || draft.toSurah === null
            ? tr('editor.blockerSurahBoth')
            : draft.fromAyah === '' || draft.toAyah === ''
              ? tr('editor.blockerAyahBoth')
              : tr('editor.blockerAyahMissing')
          : tr('editor.blockerRange');

  /**
   * What would be saved right now: the ranges in the list, plus the one still
   * being built if it is finished enough to be a range.
   *
   * The second half is what stops the commonest way of losing work here. Adding
   * a range is a separate tap, so someone who picks Al-Baqarah and goes straight
   * to Save has said perfectly clearly what they want — and a strict reading
   * that only saved the list would silently drop it. The `Add` button is still
   * there, and is the only way to get to a *second* range; this is just the app
   * not pretending it did not hear the first.
   */
  const pendingRanges = useMemo(() => {
    if (draft.editing !== null) {
      // An edit in progress replaces the range it came from — and when the
      // controls do not currently amount to a range, the original stands. See
      // `editing`: this is the line that stops an edit deleting anything.
      return draft.ranges.map((r, i) => (i === draft.editing ? (resolved ?? r) : r));
    }
    return resolved ? [...draft.ranges, resolved] : draft.ranges;
  }, [draft.ranges, draft.editing, resolved]);

  /**
   * Folds the builder into the list — as a new range, or over the one being
   * edited — and empties it for the next.
   *
   * Not required: saving does the same thing (see `pendingRanges`). It is here
   * because adding a *second* range needs the builder empty, and because
   * pressing it is how the user confirms that the wording in the list is what
   * they meant.
   */
  const applyRange = () => {
    if (!resolved) return;
    setDraft((d) => ({
      ...d,
      ...EMPTY_BUILDER,
      editing: null,
      ranges:
        d.editing === null
          ? [...d.ranges, resolved]
          : d.ranges.map((r, i) => (i === d.editing ? resolved : r)),
    }));
  };

  /**
   * Removes a listed range — the only thing on this screen that does.
   *
   * The builder is emptied when the range it was editing is the one that went;
   * an index above it shifts down with it. Both are bookkeeping, and getting
   * either wrong would put the builder's contents on top of a different range.
   */
  const removeRange = (index: number) =>
    setDraft((d) => ({
      ...d,
      ...(d.editing === index ? EMPTY_BUILDER : {}),
      ranges: d.ranges.filter((_, i) => i !== index),
      editing:
        d.editing === null || d.editing === index
          ? null
          : d.editing > index
            ? d.editing - 1
            : d.editing,
    }));

  /** Opens a listed range in the builder. It stays in the list while it is
   *  being edited — see `editing`. */
  const editRange = (index: number) =>
    setDraft((d) => ({ ...d, ...builderOf(d.ranges[index]), editing: index }));

  /** Throws away what the builder holds without touching the list. */
  const discardBuilder = () => setDraft((d) => ({ ...d, ...EMPTY_BUILDER, editing: null }));

  async function save() {
    if (!canSave || saving.current) return;
    saving.current = true;
    const values = {
      name: trimmedName,
      color: draft.color,
      icon: draft.icon,
      vision: draft.vision,
      remindAt: draft.remindAt,
      days: formatDays(draft.days),
    };
    try {
      const id = categoryId ?? (await createCategory(values));
      if (categoryId !== null) await updateCategory(categoryId, values);
      // Written after the category either way, because a new one has no id to
      // hang them on until it exists.
      await setCategoryRanges(id, pendingRanges);
    } catch (e) {
      saving.current = false;
      throw e;
    }
    // The notification's words — the category's name, its daily amount — are
    // fixed at the moment it is scheduled, so a save is exactly when the
    // schedule has to be brought back into line. Awaited, because leaving the
    // screen unmounts nothing that matters here but a rejected permission
    // should not race the navigation.
    await syncRemindersFromDb();
    router.back();
  }

  /**
   * Deleting, and the one question deleting raises.
   *
   * There is no archive to fall back on any more, so a category with history
   * cannot simply be hidden — which means the pages logged under it need an
   * answer. Both answers are offered rather than one being chosen here: keeping
   * them leaves every page on the wall and every day in the streak, filed under
   * nothing; removing them takes the reading with the name. A category nobody
   * has read under raises no question at all, and gets the plain two-button
   * dialog it deserves.
   */
  function confirmRemove() {
    if (categoryId === null) return;

    const remove = (keepHistory: boolean) => async () => {
      await removeCategory(categoryId, { keepHistory });
      // A deleted category must stop ringing. `syncRemindersFromDb` reconciles
      // against the table, so this is the same call a save makes.
      await syncRemindersFromDb();
      router.back();
    };

    if (reviewCount === 0) {
      Alert.alert(
        tr('editor.deleteTitle', { name: trimmedName }),
        tr('editor.deleteConfirmBody'),
        [
          { text: tr('common.cancel'), style: 'cancel' },
          { text: tr('common.delete'), style: 'destructive', onPress: remove(true) },
        ],
      );
      return;
    }

    Alert.alert(
      tr('editor.deleteTitle', { name: trimmedName }),
      tr('editor.deleteWithHistoryBody', {
        count: tr('editor.reviews', { count: reviewCount }),
      }),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        { text: tr('editor.deleteKeepPages'), onPress: remove(true) },
        { text: tr('editor.deleteAll'), style: 'destructive', onPress: remove(false) },
      ],
    );
  }

  /** Back to tracking everything: no ranges listed, and nothing half-built. */
  function clearRange() {
    setDraft((d) => ({ ...d, ...EMPTY_BUILDER, ranges: [], editing: null }));
  }

  if (!loaded) return <Screen />;

  /** Every reminder time, earliest first; none when the switch is off. */
  const times = parseReminderTimes(draft.remindAt);
  const setTimes = (next: readonly ReminderTime[]) => set('remindAt', formatReminderTimes(next));
  const timeText = (x: ReminderTime) => displayReminderTime(x, localeTag(lang));
  const dayNames = (draft.days ?? []).map((d) => tr(`day.long.${d}` as 'day.long.5'));
  const fromEntry = SURAHS.find((s) => s.id === draft.fromSurah);
  const toEntry = SURAHS.find((s) => s.id === draft.toSurah);

  return (
    <Screen>
      <Card>
        {/* One name, in whichever script it is typed in. The field turns round
            as soon as an Arabic letter arrives, so the text is laid out the way
            it will be read rather than left running the wrong way while it is
            being written. */}
        <Field
          label={tr('editor.name')}
          value={draft.name}
          onChangeText={(v) => set('name', v)}
          placeholder={tr('editor.namePlaceholder')}
          align={isArabicText(draft.name) ? 'right' : 'left'}
        />
        <Body dim>{tr('editor.nameCall')}</Body>
      </Card>

      <SectionHeader>{tr('editor.colour')}</SectionHeader>
      <View style={styles.swatches}>
        {COLOR_CHOICES.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={tr('editor.colourA11y', { colour: c })}
            accessibilityState={{ selected: draft.color === c }}
            onPress={() => set('color', c)}
            style={[
              styles.swatch,
              { backgroundColor: c, borderColor: draft.color === c ? t.text : 'transparent' },
            ]}>
            {draft.color === c ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
          </Pressable>
        ))}
      </View>

      <SectionHeader>{tr('editor.icon')}</SectionHeader>
      <View style={styles.swatches}>
        {ICON_CHOICES.map((name) => {
          const selected = draft.icon === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={name.replace('-outline', '')}
              accessibilityState={{ selected }}
              onPress={() => set('icon', name)}
              style={[
                styles.iconChoice,
                {
                  borderColor: selected ? draft.color : t.line,
                  backgroundColor: selected ? `${draft.color}22` : 'transparent',
                },
              ]}>
              <Ionicons name={name} size={20} color={selected ? draft.color : t.textDim} />
            </Pressable>
          );
        })}
      </View>

      <SectionHeader>{tr('editor.seeingOrMemory')}</SectionHeader>
      <Card>
        <VisionSwitch value={draft.vision} onChange={(v) => set('vision', v)} />
        <Body dim>{tr('editor.sideNote', { vision: tr(VISION_LABEL[draft.vision]) })}</Body>
      </Card>

      {/*
        The ranges this category tracks, and the one being built.

        A hafiz's muraja'ah is routinely several separate pieces of the mushaf —
        Al-Baqarah, then An-Naml to Al-'Ankabut, then An-Naba' to An-Nas — and
        the editor used to allow exactly one. What that forced was either three
        categories for one piece of work, or a single range spanning the gaps,
        which puts hundreds of pages nobody is revising into the progress bar
        and the forecast.
      */}
      <SectionHeader>{tr('editor.range')}</SectionHeader>

      {/*
        What this category tracks right now — including the range the builder
        below is editing, drawn as it *would* be saved.

        Listing the one being edited is the point. The row used to disappear the
        moment the pencil was tapped, which read as a delete and, when the
        controls could not be resolved back into a range, turned out to be one.
      */}
      {pendingRanges.length ? (
        <Card>
          <Label>{tr('editor.rangesAdded', { count: pendingRanges.length })}</Label>
          {pendingRanges.map((r, i) => {
            /*
              The row the builder is holding — either the listed range being
              edited, or the new one that has not been added yet.

              The second is why this is not just `i === draft.editing`.
              `pendingRanges` shows what would be saved, which includes a
              finished-but-unadded range at the end, and that row has no entry in
              `draft.ranges` behind it: a pencil on it would look up an index
              that does not exist, and an ✕ would remove somebody else's range.
              Its ✕ empties the builder instead, which is the only thing there is
              to undo.
            */
            const unadded = draft.editing === null && i >= draft.ranges.length;
            const editing = i === draft.editing || unadded;
            return (
              <View
                key={`${r.fromPage}-${r.toPage}-${i}`}
                style={[
                  styles.rangeRowItem,
                  editing && { backgroundColor: `${draft.color}18`, borderRadius: radius.sm },
                ]}>
                <View style={[styles.rangeDot, { backgroundColor: draft.color }]} />
                <View style={styles.rangeText}>
                  <Text style={[styles.rangeName, { color: t.text }]}>{describeRange(r, tr)}</Text>
                  <Text style={[styles.rangeSub, { color: t.textDim }]}>
                    {editing ? `${tr('editor.editingNow')} · ` : ''}
                    {tr('editor.rangePages', {
                      from: r.fromPage,
                      to: r.toPage,
                      count: rangeSize({ from: r.fromPage, to: r.toPage }),
                    })}
                  </Text>
                </View>
                {editing ? null : (
                  <IconButton
                    icon="create-outline"
                    label={tr('editor.editRangeA11y', { range: describeRange(r, tr) })}
                    onPress={() => editRange(i)}
                  />
                )}
                <IconButton
                  icon="close"
                  label={tr('editor.removeRangeA11y', { range: describeRange(r, tr) })}
                  onPress={() => (unadded ? discardBuilder() : removeRange(i))}
                />
              </View>
            );
          })}
          <Body dim>
            {tr('editor.rangesTotal', { count: spansSize(spansOf(pendingRanges)) })}
          </Body>
        </Card>
      ) : null}

      <Card>
        <Body dim>{tr('editor.coversNote')}</Body>
        {/* Surahs first, and the default, because that is how the work is
            actually described — "I'm on Yunus", never "I'm on page 208". */}
        <View style={styles.quick}>
          <Chip label={tr('editor.rangeBySurahs')} selected={mode === 'surahs'} onPress={() => set('rangeMode', 'surahs')} />
          <Chip label={tr('editor.rangeByAyahs')} selected={mode === 'ayahs'} onPress={() => set('rangeMode', 'ayahs')} />
          <Chip label={tr('editor.rangeByJuz')} selected={mode === 'juz'} onPress={() => set('rangeMode', 'juz')} />
          <Chip label={tr('editor.rangeByPages')} selected={mode === 'pages'} onPress={() => set('rangeMode', 'pages')} />
        </View>

        {mode === 'surahs' ? (
          <>
            <View style={styles.rangeRow}>
              <View style={styles.rangeField}>
                <Body dim>{tr('editor.fromSurah')}</Body>
                <Button
                  label={surahLabel(draft.fromSurah) ?? tr('editor.theFirst')}
                  variant="ghost"
                  icon="list-outline"
                  onPress={() => setPicking('from')}
                />
              </View>
              <View style={styles.rangeField}>
                <Body dim>{tr('editor.toSurah')}</Body>
                <Button
                  label={surahLabel(draft.toSurah) ?? tr('editor.theLast')}
                  variant="ghost"
                  icon="list-outline"
                  onPress={() => setPicking('to')}
                />
              </View>
            </View>
            <View style={styles.quick}>
              {/* The two people reach for first: the opening juz's surahs, and
                  the one every hafiz starts with from the back. */}
              {[
                { label: tr('editor.juzAmma'), from: 78, to: 114 },
                { label: 'Al-Baqarah', from: 2, to: 2 },
              ].map((s) => (
                <Chip
                  key={s.label}
                  label={s.label}
                  selected={draft.fromSurah === s.from && draft.toSurah === s.to}
                  onPress={() => {
                    set('fromSurah', s.from);
                    set('toSurah', s.to);
                  }}
                />
              ))}
            </View>
          </>
        ) : mode === 'ayahs' ? (
          <>
            <AyahEnd
              label={tr('editor.endFrom')}
              surahName={fromEntry ? `${fromEntry.id}. ${fromEntry.name}` : null}
              ayah={draft.fromAyah}
              max={draft.fromSurah === null ? null : ayahCount(draft.fromSurah)}
              onPickSurah={() => setPicking('from')}
              onChangeAyah={(v) => set('fromAyah', v)}
            />
            <AyahEnd
              label={tr('editor.endTo')}
              surahName={toEntry ? `${toEntry.id}. ${toEntry.name}` : null}
              ayah={draft.toAyah}
              max={draft.toSurah === null ? null : ayahCount(draft.toSurah)}
              onPickSurah={() => setPicking('to')}
              onChangeAyah={(v) => set('toAyah', v)}
            />
            {/* Said once, here, because it is the one thing about ayah ranges
                that surprises people. */}
            <Body dim>{tr('editor.ayahPagesNote')}</Body>
          </>
        ) : mode === 'juz' ? (
          <>
            <View style={styles.rangeRow}>
              <View style={styles.rangeField}>
                <NumberField
                  label={tr('editor.fromJuz')}
                  value={draft.fromJuz}
                  onChange={(v) => set('fromJuz', v)}
                  placeholder="1"
                  title={tr('editor.fromWhichJuz')}
                  hint={tr('editor.juzHintFirst', { total: TOTAL_JUZ })}
                  maxDigits={2}
                />
              </View>
              <View style={styles.rangeField}>
                <NumberField
                  label={tr('editor.toJuz')}
                  value={draft.toJuz}
                  onChange={(v) => set('toJuz', v)}
                  placeholder={String(TOTAL_JUZ)}
                  title={tr('editor.toWhichJuz')}
                  hint={tr('editor.juzHintLast', { total: TOTAL_JUZ })}
                  maxDigits={2}
                />
              </View>
            </View>
            <View style={styles.quick}>
              {[
                { label: tr('editor.juzChip', { juz: 1 }), from: '1', to: '1' },
                { label: tr('editor.juzChip', { juz: 30 }), from: '30', to: '30' },
                { label: tr('editor.lastThree'), from: '28', to: '30' },
              ].map((j) => (
                <Chip
                  key={j.label}
                  label={j.label}
                  selected={draft.fromJuz === j.from && draft.toJuz === j.to}
                  onPress={() => {
                    set('fromJuz', j.from);
                    set('toJuz', j.to);
                  }}
                />
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={styles.rangeRow}>
              <View style={styles.rangeField}>
                <NumberField
                  label={tr('editor.fromPage')}
                  value={draft.pageFrom}
                  onChange={(v) => set('pageFrom', v)}
                  placeholder="1"
                  title={tr('editor.fromWhichPage')}
                  hint={tr('editor.pageHintStart', { total: TOTAL_PAGES })}
                />
              </View>
              <View style={styles.rangeField}>
                <NumberField
                  label={tr('editor.toPage')}
                  value={draft.pageTo}
                  onChange={(v) => set('pageTo', v)}
                  placeholder={String(TOTAL_PAGES)}
                  title={tr('editor.toWhichPage')}
                  hint={tr('editor.pageHintEnd', { total: TOTAL_PAGES })}
                />
              </View>
            </View>
            <View style={styles.quick}>
              {[1, 30].map((juz) => {
                const pages = pagesOfJuz(juz);
                const from = String(pages[0]);
                const to = String(pages[pages.length - 1]);
                return (
                  <Chip
                    key={juz}
                    label={tr('editor.juzChip', { juz })}
                    selected={draft.pageFrom === from && draft.pageTo === to}
                    onPress={() => {
                      set('pageFrom', from);
                      set('pageTo', to);
                    }}
                  />
                );
              })}
            </View>
          </>
        )}

        <View style={styles.quick}>
          <Chip
            label={tr('editor.wholeMushafChip')}
            selected={pendingRanges.length === 0}
            onPress={clearRange}
          />
        </View>

        {noRange ? (
          <Body dim>
            {draft.editing !== null
              ? // Emptying the controls is not a delete, and saying so here is
                // cheaper than the confusion of finding out either way.
                tr('editor.editingBlankHint')
              : draft.ranges.length
                ? tr('editor.addAnotherHint')
                : tr('editor.allPages', { total: TOTAL_PAGES })}
          </Body>
        ) : resolved ? (
          <>
            <Body dim>
              {tr('editor.resolvedLine', {
                range: describeRange(resolved, tr),
                from: resolved.fromPage,
                to: resolved.toPage,
                count: rangeSize({ from: resolved.fromPage, to: resolved.toPage }),
              })}
            </Body>
            {/* Applying is a separate tap because it is a separate decision, and
                the builder has to be emptied before a second range can be
                typed. Saving without it keeps this range either way — see
                `pendingRanges`. */}
            <Button
              label={tr(draft.editing === null ? 'editor.addRange' : 'editor.updateRange')}
              icon={draft.editing === null ? 'add-outline' : 'checkmark'}
              onPress={applyRange}
            />
          </>
        ) : blocker ? (
          <Text style={[styles.error, { color: t.ember }]}>{blocker}</Text>
        ) : null}

        {/* Narrowing a range hides pages, it never deletes them — worth saying,
            because "will I lose my progress" is the reason people don't edit. */}
        {!isNew ? (
          <Body dim>{tr('editor.neverRemoves')}</Body>
        ) : null}
      </Card>

      {/*
        The days it is read on (2026-10-24: "a category for Jumu'ah, surah
        al-Kahf, it will track on Friday"). Every day unless some are picked;
        picking all seven, or none, is every day again.
      */}
      <SectionHeader>{tr('editor.days')}</SectionHeader>
      <Card>
        <View style={styles.quick}>
          <Chip label={tr('editor.everyDay')} selected={draft.days === null} onPress={() => set('days', null)} />
          {WEEK.map((d) => (
            <Chip
              key={d}
              label={tr(`day.short.${d}` as 'day.short.5')}
              selected={draft.days?.includes(d) ?? false}
              onPress={() => {
                const now = draft.days ?? [];
                set('days', parseDays((now.includes(d) ? now.filter((x) => x !== d) : [...now, d]).join(',')));
              }}
            />
          ))}
        </View>
        <Body dim>
          {draft.days
            ? tr('editor.daysHint', { days: dayNames.join(tr('range.listSeparator')) })
            : tr('editor.everyDayHint')}
        </Body>
      </Card>

      {/*
        One switch, and times only once it is on.

        The reminder belongs to the category rather than to the app because that
        is the shape of the question: sabaq is a morning sitting and muraja'ah an
        evening one, and a single alarm saying "revise" cannot mean both. Turning
        it on picks a sensible hour so the common case is one tap; the chips add
        or take away the hours people actually sit down at, and a day can have as
        many as it needs (al-Kahf on a Friday, 2026-10-24). One clock is open at
        a time — tap a time to set it.
      */}
      <SectionHeader>{tr('editor.reminder')}</SectionHeader>
      <Card>
        <SwitchRow
          label={tr(draft.days ? 'editor.remindOnDays' : 'editor.remindDaily')}
          hint={tr('editor.remindHint')}
          value={draft.remindAt !== null}
          onValueChange={(on) => {
            set('remindAt', on ? DEFAULT_REMIND_AT : null);
            setOpenTime(0);
          }}
        />

        {times.length ? (
          <>
            <View style={styles.quick}>
              {REMIND_PRESETS.map((value) => {
                const preset = parseReminderTime(value);
                if (!preset) return null;
                const has = times.some((x) => formatReminderTime(x) === value);
                return (
                  <Chip
                    key={value}
                    label={timeText(preset)}
                    selected={has}
                    onPress={() => {
                      // A preset adds its hour, or takes it away — never the last one,
                      // which is what the switch is for.
                      if (has && times.length === 1) return;
                      setTimes(has ? times.filter((x) => formatReminderTime(x) !== value) : [...times, preset]);
                      setOpenTime(null);
                    }}
                  />
                );
              })}
            </View>

            {times.map((x, i) => (
              <View key={formatReminderTime(x)} style={styles.timeBlock}>
                <View style={[styles.timeRow, { borderColor: openTime === i ? t.leaf : t.line }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setOpenTime(openTime === i ? null : i)}
                    style={styles.timeTap}>
                    <Ionicons name="alarm-outline" size={18} color={t.leaf} />
                    <Text style={[styles.timeText, { color: t.text }]}>{timeText(x)}</Text>
                    <Ionicons name={openTime === i ? 'chevron-up' : 'chevron-down'} size={16} color={t.textDim} />
                  </Pressable>
                  {times.length > 1 ? (
                    <IconButton
                      icon="close"
                      label={tr('editor.removeTime')}
                      onPress={() => {
                        setTimes(times.filter((_, j) => j !== i));
                        setOpenTime(null);
                      }}
                    />
                  ) : null}
                </View>
                {openTime === i ? (
                  <TimeField
                    value={x}
                    onChange={(next) => {
                      const rest = times.filter((_, j) => j !== i);
                      setTimes([...rest, next]);
                      // The list re-sorts as the time moves; keep its clock open.
                      const sorted = parseReminderTimes(formatReminderTimes([...rest, next]));
                      setOpenTime(sorted.findIndex((y) => y.hour === next.hour && y.minute === next.minute));
                    }}
                  />
                ) : null}
              </View>
            ))}

            <Button
              label={tr('editor.addTime')}
              icon="add"
              variant="ghost"
              onPress={() => {
                // An hour after the last, or an hour before it when that would pass midnight.
                const last = times[times.length - 1];
                const hour = last.hour < 23 ? last.hour + 1 : last.hour - 1;
                const next = { hour, minute: last.minute };
                const sorted = parseReminderTimes(formatReminderTimes([...times, next]));
                setTimes(sorted);
                setOpenTime(sorted.findIndex((y) => y.hour === hour && y.minute === next.minute));
              }}
            />

            <Body dim>
              {draft.days
                ? tr('editor.remindsAtDays', {
                    name: trimmedName || tr('editor.thisCategory'),
                    days: dayNames.join(tr('range.listSeparator')),
                    time: times.map(timeText).join(tr('range.listSeparator')),
                  })
                : tr('editor.remindsAt', {
                    time: times.map(timeText).join(tr('range.listSeparator')),
                    name: trimmedName || tr('editor.thisCategory'),
                  })}
            </Body>
          </>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          label={tr(isNew ? 'common.addCategory' : 'editor.saveEdit')}
          onPress={save}
          disabled={!canSave}
        />
        {!isNew ? (
          <Button label={tr('editor.deleteCategory')} variant="danger" onPress={confirmRemove} />
        ) : null}
      </View>

      <SurahPicker
        visible={picking !== null}
        current={picking === 'from' ? draft.fromSurah : draft.toSurah}
        onPick={(surahId) => {
          if (picking === 'from') {
            set('fromSurah', surahId);
            // The old ayah belonged to the old surah; keeping it would let an
            // out-of-range number look valid for a moment.
            set('fromAyah', '');
          } else {
            set('toSurah', surahId);
            set('toAyah', '');
          }
        }}
        onClose={() => setPicking(null)}
      />
    </Screen>
  );
}

/**
 * A stored range, back in the controls that would produce it.
 *
 * Only pages are stored for a juz or a surah range, so the mode has to be
 * recognised again rather than remembered. In order of how specific the claim
 * is: the ayah ends are only ever there because they were typed, so they decide
 * first; a juz span is exact; a surah span is the widest reading of the pages
 * (see `surahRangeOfPages`) and so comes last before plain pages.
 *
 * Get this wrong and "Al-Fatihah → Yunus" reopens as "Page 1 → 221", which is
 * true, useless, and loses the words the user chose.
 */
function builderOf(range: TrackedRange): Builder {
  const surahs = wholeSurahs(range);
  const byAyah = range.fromSurah !== null && range.fromAyah !== null;
  const juz = juzRangeOfPages(range.fromPage, range.toPage);
  const legacySurahs = surahRangeOfPages(range.fromPage, range.toPage);

  const mode: RangeMode = surahs
    ? 'surahs'
    : byAyah
      ? 'ayahs'
      : juz
        ? 'juz'
        : legacySurahs
          ? 'surahs'
          : 'pages';

  return {
    rangeMode: mode,
    pageFrom: String(range.fromPage),
    pageTo: String(range.toPage),
    fromJuz: juz === null ? '' : String(juz.fromJuz),
    toJuz: juz === null ? '' : String(juz.toJuz),
    fromSurah: surahs?.fromSurah ?? range.fromSurah ?? legacySurahs?.fromSurah ?? null,
    toSurah: surahs?.toSurah ?? range.toSurah ?? legacySurahs?.toSurah ?? null,
    fromAyah: range.fromAyah === null ? '' : String(range.fromAyah),
    toAyah: range.toAyah === null ? '' : String(range.toAyah),
  };
}

/**
 * What a stored category looks like as a draft — the read-back, in one place.
 *
 * **A single range opens in the builder**, because editing the one range a
 * category has is far and away the common case and should be the same three
 * taps it has always been rather than remove-then-re-add. It is listed as well:
 * the list is what the category actually tracks, and it is what the builder
 * falls back to when a half-typed edit resolves to nothing. Two or more open in
 * the list alone, each reachable with the pencil.
 */
function draftOf(
  row: {
    name: string;
    color: string;
    icon: string;
    vision: Vision;
    remindAt: string | null;
    days: string | null;
  },
  ranges: readonly TrackedRange[],
): Draft {
  const single = ranges.length === 1 ? ranges[0] : null;
  return {
    ...EMPTY_BUILDER,
    ...(single ? builderOf(single) : {}),
    name: row.name,
    color: row.color,
    icon: row.icon as IconName,
    vision: row.vision,
    // Every range stays in the list, the single one included — it is the copy
    // that survives an edit the controls cannot express. See `editing`.
    ranges: ranges.map(strippedRange),
    editing: single ? 0 : null,
    // Anything unparseable — a hand-edited backup — reads as "no reminder"
    // rather than as a time, so the switch and the schedule cannot disagree.
    remindAt: formatReminderTimes(parseReminderTimes(row.remindAt)),
    days: parseDays(row.days),
  };
}

/** A row without its id, category and order — the range itself, and no more. */
function strippedRange(r: TrackedRange): TrackedRange {
  return {
    fromPage: r.fromPage,
    toPage: r.toPage,
    fromSurah: r.fromSurah,
    fromAyah: r.fromAyah,
    toSurah: r.toSurah,
    toAyah: r.toAyah,
  };
}

function isJuz(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= TOTAL_JUZ;
}

/** "18. Al-Kahf", or null for an end left open. */
function surahLabel(id: number | null): string | null {
  if (id === null) return null;
  const entry = SURAHS.find((s) => s.id === id);
  return entry ? `${entry.id}. ${entry.name}` : null;
}

/** One end of an ayah range: which surah, which ayah. */
function AyahEnd({
  label,
  surahName,
  ayah,
  max,
  onPickSurah,
  onChangeAyah,
}: {
  label: string;
  surahName: string | null;
  ayah: string;
  max: number | null;
  onPickSurah: () => void;
  onChangeAyah: (v: string) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const over = max !== null && ayah !== '' && (Number(ayah) < 1 || Number(ayah) > max);

  return (
    <View style={styles.end}>
      <Text style={[styles.endLabel, { color: t.textDim }]}>{label}</Text>
      <Button
        label={surahName ?? tr('editor.pickSurah')}
        variant="ghost"
        icon="list-outline"
        onPress={onPickSurah}
      />
      {max !== null ? (
        <>
          <NumberField
            label={tr('log.ayahLabel', { max })}
            value={ayah}
            onChange={onChangeAyah}
            title={tr('editor.whichAyah', { max })}
            hint={tr('editor.surahHasAyat', { max })}
          />
          {over ? (
            <Text style={[styles.error, { color: t.ember }]}>
              {tr('editor.thatSurahHasAyat', { max })}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconChoice: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: space.md, marginTop: space.xl },
  rangeRow: { flexDirection: 'row', gap: space.md },
  rangeField: { flex: 1 },
  rangeRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    // Padding so the tint on the row being edited has something to fill.
    paddingHorizontal: space.xs,
    paddingVertical: space.xs,
  },
  /** The category's own colour, so the list reads as belonging to it. */
  rangeDot: { width: 6, height: 6, borderRadius: 3 },
  rangeText: { flex: 1 },
  rangeName: { fontSize: font.md, fontWeight: '600' },
  rangeSub: { fontSize: font.xs },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  timeBlock: { gap: space.sm },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingEnd: space.xs,
  },
  timeTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  timeText: { flex: 1, fontSize: font.md, fontWeight: '600' },
  end: { gap: space.sm },
  endLabel: { fontSize: font.xs, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  error: { fontSize: font.sm },
});
