import { createContext, useContext } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSettings } from '@/db/settings';
import type { ReadPart } from '@/lib/asmaParts';
import { GRADES, ISM, NAMES, RA, type Grade, type IsmPart, type Tri } from '@/lib/duaContent';
import type { Lang } from '@/lib/i18n';
import { isPackKey, type PackKey } from '@/lib/langPacks';
import { parseTranslation, TRANSLATION_KEY } from '@/lib/translation';
import { ayahText } from '@/quran/text';
import { useFeature } from '@/state/featurePrefs';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useTextDir } from '@/state/langPrefs';
import { font, fonts, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, LATIN, localRef, pick, RichText, TafsirLink, TranslationLines } from '@/ui/dua';

/**
 * What the Asma ul Husna page and its one-by-one reader both draw — moved out
 * of `app/dua/asma.tsx` on 2026-10-21, when every part got a reader, so that a
 * du'a, a verse or a reported name reads the same in either place.
 */

export const TRANSLIT_KEY = 'asma_translit';

/**
 * What is switched on, from the Qur'an's own translation buttons
 * (`TranslationChips`): the English and Urdu meanings, transliteration, and —
 * on the verses only, since they are Qur'an — the Arabic tafsir al-Muyassar and
 * any downloaded translation.
 */
export type Show = { en: boolean; ur: boolean; tl: boolean; ar: boolean; packs: PackKey[] };
export const ShowCtx = createContext<Show>({ en: true, ur: false, tl: true, ar: false, packs: [] });

export function useAsmaShow(): Show {
  const lang = useLang();
  const settings = useSettings();
  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
  const tlSetting = settings.get(TRANSLIT_KEY);
  return {
    en: picked.includes('en'),
    ur: picked.includes('ur'),
    tl: tlSetting === undefined ? lang === 'en' : tlSetting === 'on',
    ar: picked.includes('ar'),
    packs: picked.filter(isPackKey),
  };
}

export type DuaEntry = {
  k?: string;
  t: Tri;
  ra?: boolean;
  as?: boolean;
  grade: Grade;
  src: string;
  ar: string;
  tl?: string;
  mean: Tri;
  tokens?: string[];
  note?: Tri;
  promise?: Tri;
};
export type Verse = { q: [number, number, number]; t: Tri; ref: Tri; ar: string; mean: Tri };
export type Assessed = [string, string, Tri, Tri];
export type Muqattaat = [string, Tri, string];

export const PARTS = ISM.parts as [IsmPart, Tri][];
export const DUAS = ISM.duas as DuaEntry[];
export const MORE = ISM.more as DuaEntry[];
export const VERSES = ISM.verses as Verse[];
export const ASSESS = ISM.assess as Assessed[];
export const LOH = ISM.loh as Muqattaat[];

/** How many items a part has. */
export function partCount(part: ReadPart): number {
  switch (part) {
    case 'duas':
      return DUAS.length;
    case 'verses':
      return VERSES.length;
    case 'more':
      return MORE.length;
    case 'reported':
      return ASSESS.length;
    case 'loh':
      return LOH.length;
    case 'ninety':
      return NAMES.length;
  }
}

/** A part's name, as its chip shows it. */
export function partLabel(part: IsmPart, lang: Lang): string {
  const found = PARTS.find(([k]) => k === part);
  return found ? pick(found[1], lang) : '';
}

/** Item `n` (1-based) of a part, named the way "stopped at …" says it. */
export function itemLabel(part: ReadPart, n: number, lang: Lang): string {
  switch (part) {
    case 'duas':
      return DUAS[n - 1] ? pick(DUAS[n - 1].t, lang) : '';
    case 'verses':
      return VERSES[n - 1] ? pick(VERSES[n - 1].t, lang) : '';
    case 'more':
      return MORE[n - 1] ? pick(MORE[n - 1].t, lang) : '';
    case 'reported':
      return ASSESS[n - 1] ? `${n}. ${ASSESS[n - 1][1]}` : '';
    case 'loh':
      return LOH[n - 1] ? LOH[n - 1][0] : '';
    case 'ninety':
      return NAMES[n - 1] ? `${n}. ${NAMES[n - 1].tl}` : '';
  }
}

export function GradePill({ grade, level }: { grade: Grade; level: number }) {
  const t = useTheme();
  const lang = useLang();
  const solid = level === 0;
  const weak = level === 2;
  return (
    <View
      style={[
        styles.pill,
        solid
          ? { backgroundColor: t.gold, borderColor: t.gold }
          : { borderColor: weak ? t.line : t.goldDeep },
      ]}>
      <Text style={[styles.pillText, { color: solid ? t.onGold : weak ? t.textDim : t.gold }]}>
        {pick(GRADES[grade], lang)}
      </Text>
    </View>
  );
}

function honor(d: DuaEntry, lang: Lang): string {
  if (d.ra) return pick(RA, lang);
  if (d.as) return lang === 'en' ? ' ⟦عليه السلام⟧' : lang === 'ar' ? ' عليه السلام' : ' علیہ السلام';
  return '';
}

/** The transliteration, English and Urdu — whichever are switched on — each set in its own direction. */
function Meaning({ d }: { d: { mean: Tri; tl?: string } }) {
  const t = useTheme();
  const show = useContext(ShowCtx);
  return (
    <>
      {show.tl && d.tl ? <Text style={[styles.translit, styles.ltr, { color: t.textDim }]}>{d.tl}</Text> : null}
      {show.en ? <RichText style={styles.ltr}>{d.mean.en}</RichText> : null}
      {show.ur && d.mean.ur ? <RichText style={styles.urdu}>{d.mean.ur}</RichText> : null}
    </>
  );
}

/** A du'a, without the card around it. */
export function DuaBody({ d, lang, level }: { d: DuaEntry; lang: Lang; level: number }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <>
      <View style={styles.headRow}>
        {d.k ? <Text style={[styles.mono, { color: t.textDim }]}>{d.k}</Text> : null}
        <View style={styles.flex}>
          <RichText style={styles.bold}>{pick(d.t, lang) + honor(d, lang)}</RichText>
          <Text style={[styles.small, { color: t.textDim }, dir]}>{localRef(d.src, lang)}</Text>
        </View>
        <GradePill grade={d.grade} level={level} />
      </View>
      <ArabicBlock>{d.ar}</ArabicBlock>
      <Meaning d={d} />
      {d.tokens ? (
        <View style={styles.tokens}>
          {d.tokens.map((x) => (
            <View key={x} style={[styles.token, { borderColor: t.goldDeep }]}>
              <Text style={{ fontFamily: fonts.arabicBold, color: t.gold, fontSize: 17 }}>{x}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {d.promise ? (
        <View style={[styles.note, { borderTopColor: t.line }]}>
          <RichText dim size={font.sm}>{pick(d.promise, lang)}</RichText>
        </View>
      ) : null}
      {d.note ? (
        <View style={[styles.note, { borderTopColor: t.line }]}>
          <RichText dim size={font.sm}>{pick(d.note, lang)}</RichText>
        </View>
      ) : null}
    </>
  );
}

/** One of the verses, without the card around it. */
export function VerseBody({ v, lang }: { v: Verse; lang: Lang }) {
  const t = useTheme();
  const dir = useTextDir();
  const tafsir = useFeature('translation');
  const show = useContext(ShowCtx);
  const [s, a0, a1] = v.q;
  // The English is the source page's own. The Urdu is the build's own translation,
  // word for word, rather than a rendering of mine.
  const urdu: string[] = [];
  for (let a = a0; a <= a1; a++) urdu.push(ayahText({ surah: s, ayah: a })?.ur ?? '');
  return (
    <>
      <View>
        <RichText style={styles.bold}>{pick(v.t, lang)}</RichText>
        <Text style={[styles.small, { color: t.textDim }, dir]}>{localRef(pick(v.ref, lang), lang)}</Text>
      </View>
      <ArabicBlock>{v.ar}</ArabicBlock>
      {show.en ? <RichText style={styles.ltr}>{v.mean.en}</RichText> : null}
      {show.ur ? (
        <>
          <RichText style={styles.urdu}>{urdu.join(' ۝ ')}</RichText>
          <Text style={[styles.small, { color: t.textDim }, dir]}>{IS_PUBLIC_EDITION ? 'اردو: فتح محمد جالندھری' : 'اردو: ڈاکٹر اسرار احمد، بیان القرآن'}</Text>
        </>
      ) : null}
      {/* The verses are Qur'an, so the Qur'an's other translations reach them. */}
      {show.ar || show.packs.length
        ? Array.from({ length: a1 - a0 + 1 }, (_, i) => (
            <TranslationLines
              key={a0 + i}
              ayah={{ surah: s, ayah: a0 + i }}
              langs={[...(show.ar ? (['ar'] as const) : []), ...show.packs]}
            />
          ))
        : null}
      {tafsir ? <TafsirLink ayah={{ surah: s, ayah: a0 }} /> : null}
    </>
  );
}

/** One of the reported names (`i` from 0), as a row. */
export function ReportedBody({ entry, i, lang }: { entry: Assessed; i: number; lang: Lang }) {
  const t = useTheme();
  const dir = useTextDir();
  const show = useContext(ShowCtx);
  const [ar, tl, mean, srcs] = entry;
  return (
    <View style={styles.rrow}>
      <View style={styles.headRow}>
        <Text style={[styles.mono, { color: t.textDim }]}>{String(i + 1).padStart(2, '0')}</Text>
        <Text style={[styles.flex, styles.rTitle, styles.ltr, { color: t.text }]}>{show.tl ? tl : ''}</Text>
        <Text style={{ fontFamily: fonts.arabicBold, color: t.gold, fontSize: 22, lineHeight: 34 }}>{ar}</Text>
      </View>
      {show.en ? <Text style={[styles.small, styles.ltr, { color: t.textDim }]}>{mean.en}</Text> : null}
      {show.ur && mean.ur ? <Text style={[styles.small, styles.urduSmall, { color: t.textDim }]}>{mean.ur}</Text> : null}
      <Text style={[styles.small, { color: t.textDim }, dir]}>{pick(srcs, lang)}</Text>
    </View>
  );
}

/** One of the disjointed letters. */
export function LohBody({ entry, lang, large = false }: { entry: Muqattaat; lang: Lang; large?: boolean }) {
  const t = useTheme();
  const [ar, reading, surahs] = entry;
  return (
    <>
      <ArabicBlock size={large ? 34 : 26} center>
        {ar}
      </ArabicBlock>
      <Text style={[styles.lohText, { color: t.textDim }]}>{pick(reading, lang)}</Text>
      <Text style={[styles.lohText, { color: t.textDim }]}>
        {`${pick(ISM.surahs, lang)} `}
        <Text style={{ fontFamily: fonts.mono }}>{surahs}</Text>
      </Text>
    </>
  );
}

export const asmaStyles = StyleSheet.create({
  lohCell: {
    flexGrow: 1,
    flexBasis: '30%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.sm,
    alignItems: 'center',
  },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mono: { fontFamily: fonts.mono, fontSize: font.xs },
  small: { fontSize: font.sm },
  pill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: font.xs, fontWeight: '700', letterSpacing: 0.4 },
  translit: { fontFamily: LATIN, fontSize: font.sm, fontStyle: 'italic' },
  // Each meaning in its own direction, whatever the interface is in.
  ltr: { textAlign: 'left', writingDirection: 'ltr' },
  // Nastaliq needs its whole line box and room for its tails — see `urduText`.
  urdu: { ...urduText(15), textAlign: 'right', writingDirection: 'rtl' },
  urduSmall: { ...urduText(13), textAlign: 'right', writingDirection: 'rtl' },
  tokens: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  token: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: 10 },
  note: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md },
  rrow: { gap: 2, paddingVertical: space.sm },
  rTitle: { fontSize: font.md, fontWeight: '600' },
  lohText: { fontSize: font.xs, textAlign: 'center' },
});
