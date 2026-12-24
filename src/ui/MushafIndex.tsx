import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/ui/AppText';
import { JUZ_START, TOTAL_JUZ, TOTAL_PAGES, juzOfPage, pagesOfJuz } from '@/lib/mushaf';
import { SURAHS, ayahCount, clampPage, isValidAyah, pageOfAyah } from '@/lib/mushafNav';
import { useFeature } from '@/state/featurePrefs';
import { useT } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';

import { Button, Chip, IconButton, Label } from './kit';

type Tab = 'surah' | 'juz' | 'page' | 'ayah';

type JuzEntry = {
  juz: number;
  from: number;
  to: number;
  /** Surahs that begin inside this juz, for recognising it at a glance. */
  opens: string[];
};

/**
 * The mushaf's index: by surah, by juz, or straight to a page number.
 *
 * A plain RN Modal rather than another native formSheet route, because the
 * reader needs the chosen page handed straight back and a route would have to
 * smuggle it through navigation params.
 */
export function MushafIndex({
  visible,
  current,
  onClose,
  onJump,
}: {
  visible: boolean;
  current: number;
  onClose: () => void;
  onJump: (page: number) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('surah');
  const [pageText, setPageText] = useState('');
  const ayahJump = useFeature('ayahJump');
  /*
   * The ayah tab's own two values. A surah has to be chosen before a number
   * means anything — "255" is a page in one reading and an ayah in another —
   * so the number pad below stays inert until there is a surah above it.
   */
  const [ayahSurah, setAyahSurah] = useState<number | null>(null);
  const [ayahText, setAyahText] = useState('');

  const currentJuz = juzOfPage(current);

  const juzEntries = useMemo<JuzEntry[]>(
    () =>
      Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((juz) => {
        const pages = pagesOfJuz(juz);
        const from = pages[0];
        const to = pages[pages.length - 1];
        return {
          juz,
          from,
          to,
          opens: SURAHS.filter((s) => s.page >= from && s.page <= to).map((s) => s.name),
        };
      }),
    [],
  );

  const go = (page: number) => {
    onJump(clampPage(page));
    onClose();
  };

  const typed = Number(pageText);
  const typedValid =
    pageText.length > 0 && Number.isFinite(typed) && typed >= 1 && typed <= TOTAL_PAGES;

  const surah = ayahSurah === null ? null : SURAHS.find((x) => x.id === ayahSurah) ?? null;
  const ayah = Number(ayahText);
  const ayahValid =
    surah !== null && ayahText.length > 0 && Number.isFinite(ayah) && isValidAyah(surah.id, ayah);
  /*
   * Which page the ayah is on, resolved as the answer is typed rather than on
   * the way out — the page is the useful half of the answer ("2:255 is page
   * 42") and printing it before the jump is what makes the tab legible to
   * somebody who thinks in pages.
   */
  const ayahPage = ayahValid && surah ? pageOfAyah(surah.id, ayah) : undefined;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropFill} onPress={onClose} accessibilityLabel={tr('common.close')} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: t.bar,
              borderColor: t.line,
              paddingBottom: insets.bottom + space.lg,
            },
          ]}>
          <View style={styles.header}>
            <Label>{tr('read.index')}</Label>
            <IconButton icon="close" label={tr('common.close')} onPress={onClose} />
          </View>

          <View style={styles.tabs}>
            <Chip label={tr('index.surah')} selected={tab === 'surah'} onPress={() => setTab('surah')} />
            <Chip label={tr('index.juz')} selected={tab === 'juz'} onPress={() => setTab('juz')} />
            <Chip label={tr('index.page')} selected={tab === 'page'} onPress={() => setTab('page')} />
            {ayahJump ? (
              <Chip label={tr('index.ayah')} selected={tab === 'ayah'} onPress={() => setTab('ayah')} />
            ) : null}
          </View>

          {tab === 'surah' ? (
            <FlatList
              data={SURAHS}
              keyExtractor={(s) => String(s.id)}
              initialNumToRender={14}
              style={styles.list}
              // Open on the surah being read rather than at Al-Fatiha, with a
              // couple of rows above it for context.
              initialScrollIndex={Math.max(0, surahIdAt(current) - 3)}
              getItemLayout={(_, index) => ({ length: ROW_H, offset: ROW_H * index, index })}
              onScrollToIndexFailed={() => {}}
              renderItem={({ item }) => {
                const active = item.id === surahIdAt(current);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('index.surahRowA11y', { name: item.name, page: item.page })}
                    onPress={() => go(item.page)}
                    style={({ pressed }) => [
                      styles.row,
                      { borderBottomColor: t.line },
                      (pressed || active) && { backgroundColor: t.surfaceAlt },
                    ]}>
                    <Text style={[styles.rowNum, { color: t.textDim }]}>{item.id}</Text>
                    <View style={styles.rowMain}>
                      <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: t.textDim }]}>
                        {tr('index.juzRow', { juz: juzOfPage(item.page) })}
                      </Text>
                    </View>
                    <Text style={[styles.rowAr, { color: t.text }]} numberOfLines={1}>
                      {item.nameAr}
                    </Text>
                    <Text style={[styles.rowPage, { color: t.textDim }]}>{item.page}</Text>
                  </Pressable>
                );
              }}
            />
          ) : null}

          {tab === 'juz' ? (
            <FlatList
              data={juzEntries}
              keyExtractor={(j) => String(j.juz)}
              initialNumToRender={10}
              style={styles.list}
              renderItem={({ item }) => {
                const active = item.juz === currentJuz;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('index.juzRowA11y', { juz: item.juz, from: item.from, to: item.to })}
                    onPress={() => go(JUZ_START[item.juz - 1])}
                    style={({ pressed }) => [
                      styles.row,
                      { borderBottomColor: t.line },
                      (pressed || active) && { backgroundColor: t.surfaceAlt },
                    ]}>
                    <Text style={[styles.rowNum, { color: t.textDim }]}>{item.juz}</Text>
                    <View style={styles.rowMain}>
                      <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                        {tr('index.juzRow', { juz: item.juz })}
                      </Text>
                      <Text style={[styles.rowMeta, { color: t.textDim }]} numberOfLines={1}>
                        {item.opens.length ? item.opens.join(' · ') : tr('index.continuesSurah')}
                      </Text>
                    </View>
                    <Text style={[styles.rowPage, { color: t.textDim }]}>
                      {item.from}-{item.to}
                    </Text>
                  </Pressable>
                );
              }}
            />
          ) : null}

          {tab === 'page' ? (
            <View style={styles.pageTab}>
              {/*
                Its own keypad rather than a TextInput. The system number pad slid
                up over this sheet and hid the field; making the sheet dodge the
                keyboard then made it jump around. A page number is three digits —
                it does not need the keyboard, and big buttons beat a text field
                for it anyway.
              */}
              <Label>{tr('index.goToPage', { total: TOTAL_PAGES })}</Label>
              <View style={[styles.readout, { borderColor: t.line, backgroundColor: t.surface }]}>
                <Text
                  style={[
                    styles.readoutText,
                    { color: pageText ? t.text : t.textDim },
                  ]}>
                  {pageText || tr('index.enterPage')}
                </Text>
                {pageText ? (
                  <IconButton
                    icon="backspace-outline"
                    label={tr('kit.deleteDigit')}
                    onPress={() => setPageText((v) => v.slice(0, -1))}
                  />
                ) : null}
              </View>

              <View style={styles.keypad}>
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityLabel={d}
                    disabled={pageText.length >= 3}
                    onPress={() => setPageText((v) => (v + d).replace(/^0+/, '').slice(0, 3))}
                    style={({ pressed }) => [
                      styles.key,
                      { borderColor: t.line, backgroundColor: t.surface },
                      pressed && { backgroundColor: t.surfaceAlt },
                      pageText.length >= 3 && styles.keyDisabled,
                    ]}>
                    <Text style={[styles.keyText, { color: t.text }]}>{d}</Text>
                  </Pressable>
                ))}
              </View>

              {pageText && !typedValid ? (
                <Text style={[styles.warn, { color: t.ember }]}>
                  {tr('index.mushafHasPages', { total: TOTAL_PAGES })}
                </Text>
              ) : null}

              <Button
                label={typedValid ? tr('index.goToPageN', { page: typed }) : tr('index.go')}
                icon="arrow-forward"
                disabled={!typedValid}
                onPress={() => go(typed)}
              />
              <View style={styles.quick}>
                <Label>{tr('index.jumpByJuz')}</Label>
                <View style={styles.juzGrid}>
                  {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => (
                    <Pressable
                      key={j}
                      accessibilityRole="button"
                      accessibilityLabel={tr('index.juzJumpA11y', { juz: j, page: JUZ_START[j - 1] })}
                      onPress={() => go(JUZ_START[j - 1])}
                      style={({ pressed }) => [
                        styles.juzTile,
                        {
                          borderColor: j === currentJuz ? t.leaf : t.line,
                          backgroundColor: j === currentJuz ? t.surfaceAlt : t.surface,
                        },
                        pressed && { backgroundColor: t.surfaceAlt },
                      ]}>
                      <Text style={[styles.juzNum, { color: t.text }]}>{j}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          ) : null}

          {tab === 'ayah' ? (
            <View style={styles.pageTab}>
              {/*
                Surah first, then the number. The other way round cannot work:
                an ayah number means nothing on its own, and a pad that accepts
                one before there is a surah is a pad that has to throw the entry
                away when the surah finally arrives.
              */}
              <Label>{tr('index.chooseSurah')}</Label>
              {/*
                The list is *inline*, not a second modal over this one. Nested
                modals on Android are a z-order lottery, and this sheet is
                already one — so choosing a surah swaps what this tab is showing
                instead of stacking a new surface on top of it.
              */}
              {surah === null ? (
                <FlatList
                  data={SURAHS}
                  keyExtractor={(x) => String(x.id)}
                  initialNumToRender={10}
                  style={styles.ayahSurahList}
                  getItemLayout={(_, index) => ({ length: ROW_H, offset: ROW_H * index, index })}
                  onScrollToIndexFailed={() => {}}
                  renderItem={({ item }) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr('log.surahRowA11y', {
                        name: item.name,
                        count: ayahCount(item.id),
                      })}
                      onPress={() => {
                        setAyahSurah(item.id);
                        // The old number belonged to the old surah. Al-Baqarah
                        // 255 carried over to An-Nas would be an invalid entry
                        // the user never made.
                        setAyahText('');
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        { borderBottomColor: t.line },
                        pressed && { backgroundColor: t.surfaceAlt },
                      ]}>
                      <Text style={[styles.rowNum, { color: t.textDim }]}>{item.id}</Text>
                      <View style={styles.rowMain}>
                        <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: t.textDim }]}>
                          {tr('index.ayahCount', { name: item.name, count: ayahCount(item.id) })}
                        </Text>
                      </View>
                      <Text style={[styles.rowAr, { color: t.text }]} numberOfLines={1}>
                        {item.nameAr}
                      </Text>
                    </Pressable>
                  )}
                />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('index.chooseSurah')}
                  onPress={() => {
                    setAyahSurah(null);
                    setAyahText('');
                  }}
                  style={({ pressed }) => [
                    styles.readout,
                    { borderColor: t.leaf, backgroundColor: t.surface },
                    pressed && { backgroundColor: t.surfaceAlt },
                  ]}>
                  <Text style={[styles.surahText, { color: t.text }]} numberOfLines={1}>
                    {surah.name}
                  </Text>
                  <Text style={[styles.rowAr, { color: t.text }]} numberOfLines={1}>
                    {surah.nameAr}
                  </Text>
                </Pressable>
              )}

              {surah === null ? null : (
                <>
              <Label>{tr('index.enterAyah')}</Label>
              <View style={[styles.readout, { borderColor: t.line, backgroundColor: t.surface }]}>
                <Text style={[styles.readoutText, { color: ayahText ? t.text : t.textDim }]}>
                  {ayahText || tr('index.enterAyah')}
                </Text>
                {ayahText ? (
                  <IconButton
                    icon="backspace-outline"
                    label={tr('kit.deleteDigit')}
                    onPress={() => setAyahText((v) => v.slice(0, -1))}
                  />
                ) : null}
              </View>

              <View style={styles.keypad}>
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityLabel={d}
                    disabled={ayahText.length >= 3}
                    onPress={() => setAyahText((v) => (v + d).replace(/^0+/, '').slice(0, 3))}
                    style={({ pressed }) => [
                      styles.key,
                      { borderColor: t.line, backgroundColor: t.surface },
                      pressed && { backgroundColor: t.surfaceAlt },
                      ayahText.length >= 3 && styles.keyDisabled,
                    ]}>
                    <Text style={[styles.keyText, { color: t.text }]}>{d}</Text>
                  </Pressable>
                ))}
              </View>

              {surah && ayahText && !ayahValid ? (
                <Text style={[styles.warn, { color: t.ember }]}>
                  {tr('index.ayahCount', { name: surah.name, count: ayahCount(surah.id) })}
                </Text>
              ) : null}
              {ayahPage !== undefined ? (
                <Text style={[styles.rowMeta, { color: t.textDim }]}>
                  {tr('index.ayahLandsOn', { page: ayahPage })}
                </Text>
              ) : null}

              <Button
                label={
                  ayahValid && surah
                    ? tr('index.goToAyahN', { name: surah.name, ayah })
                    : tr('index.go')
                }
                icon="arrow-forward"
                disabled={ayahPage === undefined}
                onPress={() => ayahPage !== undefined && go(ayahPage)}
              />
                </>
              )}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** Which surah's entry to highlight for a page — the last one that opened. */
function surahIdAt(page: number): number {
  let id = 1;
  for (const s of SURAHS) {
    if (s.page <= page) id = s.id;
    else break;
  }
  return id;
}

const ROW_H = 56;

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  backdropFill: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '78%',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tabs: { flexDirection: 'row', gap: space.sm },
  list: { flexGrow: 0 },
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowNum: { fontSize: font.xs, width: 26, fontWeight: '700' },
  rowMain: { flex: 1, gap: 2 },
  rowName: { fontSize: font.md },
  rowMeta: { fontSize: font.xs },
  rowAr: { fontSize: font.lg, fontWeight: '600' },
  rowPage: { fontSize: font.sm, width: 52, textAlign: 'right' },
  pageTab: { gap: space.md, paddingBottom: space.md },
  readout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 48,
  },
  readoutText: { fontSize: font.lg, fontWeight: '700', letterSpacing: 1 },
  surahText: { fontSize: font.md, fontWeight: '600', flex: 1 },
  // Capped, so the keypad that appears once a surah is chosen is never pushed
  // off the bottom of a sheet that is already at 78% of the screen.
  ayahSurahList: { flexGrow: 0, maxHeight: 300 },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  key: {
    flexGrow: 1,
    flexBasis: '18%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  keyDisabled: { opacity: 0.35 },
  keyText: { fontSize: font.lg, fontWeight: '700' },
  warn: { fontSize: font.xs },
  quick: { gap: space.sm },
  juzGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  juzTile: {
    width: 40,
    paddingVertical: space.sm,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  juzNum: { fontSize: font.sm, fontWeight: '700' },
});
