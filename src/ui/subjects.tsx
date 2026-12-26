import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { hadithMany, useHadithRead } from '@/db/hadithBooks';
import { useSettings } from '@/db/settings';
import { BOOK_NAME, HADITH_TRANSLATION_KEY, parseHadithLangs } from '@/lib/hadith';
import { headingLines, topicHadithRefs, type HeadingLang, type Topic } from '@/lib/subjects';
import { parseTranslation, shownTranslations, TRANSLATION_KEY } from '@/lib/translation';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { LATIN } from '@/ui/dua';
import { BookHadithRow, HadithWaiting } from '@/ui/hadith';
import { Button } from '@/ui/kit';
import { TranslationChips } from '@/ui/TranslationChips';

type Named = { ar: string; en: string; ur: string };

/**
 * The heading languages switched on — the Qur'an translation chips, the same
 * ones as Ruqyah and the 99 Names, so English and Urdu can be on together
 * ("you didn't include multiple language translation", 2026-10-22). Only
 * Arabic, English and Urdu exist for the headings; a downloaded language
 * changes the ayahs on a topic's page, not its heading.
 */
export function useSubjectLangs(): HeadingLang[] {
  const settings = useSettings();
  const lang = useLang();
  const on = shownTranslations(parseTranslation(settings.get(TRANSLATION_KEY), lang));
  return (['ar', 'en', 'ur'] as const).filter((k) => on.includes(k));
}

/**
 * A heading in the languages switched on (`headingLines`): the first line is
 * the heading itself, at `size`; any others sit under it, smaller and dim.
 */
export function Heading({
  n,
  langs,
  size = 17,
  color,
  bold = false,
  center = false,
}: {
  n: Named;
  langs: readonly HeadingLang[];
  size?: number;
  color?: string;
  bold?: boolean;
  center?: boolean;
}) {
  const t = useTheme();
  return (
    <>
      {headingLines(n, langs).map((line, i) => {
        const main = i === 0;
        const px = main ? size : font.sm;
        const align = center ? { textAlign: 'center' as const } : null;
        const tone = { color: main ? (color ?? t.text) : t.textDim };
        if (line.lang === 'ar') {
          return (
            <Text
              key="ar"
              style={[styles.ar, { fontSize: px * 1.15, lineHeight: px * 1.9 }, tone, align]}>
              {line.text}
            </Text>
          );
        }
        if (line.lang === 'ur') {
          return (
            <Text key="ur" style={[styles.ur, urduText(px), tone, align]}>
              {line.text}
            </Text>
          );
        }
        return (
          <Text key="en" style={[styles.en, { fontSize: px }, main && (bold ? styles.bold : styles.semi), tone, align]}>
            {line.text}
          </Text>
        );
      })}
    </>
  );
}

/** The chips, in a row of their own above a Subjects list. */
export function SubjectChips() {
  return (
    <View style={styles.chips}>
      <TranslationChips />
    </View>
  );
}

/**
 * A paragraph or heading of a science article, in the languages the chips
 * have on — the headings' rule (`headingLines`): English and Urdu as chosen,
 * Arabic when its chip is on or neither of the others is. The English is the
 * site's own; the Arabic and Urdu are the app's, as Settings → Sources says.
 */
export function ArticleText({ n, langs, heading }: { n: Named; langs: readonly HeadingLang[]; heading: boolean }) {
  const t = useTheme();
  const color = heading ? t.gold : t.text;
  return (
    <View style={styles.article}>
      {headingLines(n, langs).map((line) => {
        if (line.lang === 'ar') {
          return (
            <Text key="ar" selectable style={[styles.ar, styles.articleAr, { color }]}>
              {line.text}
            </Text>
          );
        }
        if (line.lang === 'ur') {
          return (
            <Text key="ur" selectable style={[styles.ur, urduText(heading ? 16 : 15), { color }]}>
              {line.text}
            </Text>
          );
        }
        return (
          <Text key="en" selectable style={[styles.en, styles.articleEn, heading && styles.bold, { color }]}>
            {line.text}
          </Text>
        );
      })}
    </View>
  );
}

/** How many hadith a topic lists before "Show more" — each is a read from the books. */
const HADITH_PAGE = 50;

/**
 * Under a topic's ayahs: the hadith that name its story or person, and the
 * chapters of the books on its theme (his ask of 2026-10-27, "add hadiths also
 * from all books if it is related to Ibrahim"). Found by name by
 * `scripts/build-subject-hadith.py`, which the note under the heading says,
 * so nobody takes the list for a scholar's selection.
 */
export function TopicHadith({ topic }: { topic: Topic }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  const refs = useMemo(() => topicHadithRefs(topic), [topic]);
  const [shown, setShown] = useState(HADITH_PAGE);
  const page = refs.slice(0, shown);
  // Which of the topic's ayahs each hadith quotes, so one only loosely about the
  // topic shows why it is here — "Horses" lists a hadith on the spoils because
  // 59:6 names horses.
  const quotes = useMemo(() => new Map(refs.map((r) => [`${r.book}_${r.num}`, r.quotes])), [refs]);
  const quoteOf = (h: { book: string; num: string }) => {
    const q = quotes.get(`${h.book}_${h.num}`);
    return q ? `${q.surah}:${q.ayah}` : null;
  };
  const key = page.map((r) => `${r.book}_${r.num}`).join(',');
  const { data, error, retry } = useHadithRead(() => hadithMany(page), key);
  // Hadith, not links to whole chapters: 2026-10-28, "i want hadith exact hadiths".
  if (!refs.length) return null;

  return (
    <View style={styles.hadithBox}>
      {refs.length ? (
        <>
          <Text style={[styles.hadithHead, { color: t.gold }, dir]}>
            {tr('subjects.hadithHead', { count: refs.length })}
          </Text>
          <Text style={[styles.hadithNote, { color: t.textDim }, dir]}>{tr('subjects.hadithNote')}</Text>
          {(data ?? []).map((h) => (
            <BookHadithRow
              key={`${h.book}_${h.num}`}
              h={h}
              starred={false}
              favourite
              langs={langs}
              sub={quoteOf(h) ? `${tr(BOOK_NAME[h.book].key)} · ${tr('subjects.quotes', { ref: quoteOf(h)! })}` : tr(BOOK_NAME[h.book].key)}
              onPress={() => router.push({ pathname: '/hadith/[book]/[n]', params: { book: h.book, n: h.num } })}
            />
          ))}
          {!data ? <HadithWaiting error={error} retry={retry} /> : null}
          {data && refs.length > shown ? (
            <Button
              label={tr('subjects.moreHadith', { count: Math.min(HADITH_PAGE, refs.length - shown) })}
              variant="ghost"
              onPress={() => setShown((n) => n + HADITH_PAGE)}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hadithBox: { gap: space.sm, marginTop: space.lg },
  article: { gap: space.xs, paddingVertical: space.xs },
  articleAr: { fontSize: 19, lineHeight: 34 },
  articleEn: { fontSize: font.md, lineHeight: 23 },
  hadithHead: { fontSize: font.md, fontWeight: '700', marginTop: space.sm },
  hadithNote: { fontSize: font.sm, marginBottom: space.xs },
  // Already the bold file: a fontWeight on top would make Android smear it.
  ar: { fontFamily: fonts.arabicBold, textAlign: 'right', writingDirection: 'rtl' },
  en: { fontFamily: LATIN, textAlign: 'left', writingDirection: 'ltr' },
  ur: { textAlign: 'right', writingDirection: 'rtl' },
  bold: { fontWeight: '700' },
  semi: { fontWeight: '600' },
  chips: { marginTop: space.sm },
});
