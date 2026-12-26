import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { putSetting } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import {
  arabicMatn,
  BOOK_NAME,
  bookHadithSnippets,
  bookHasBundledLangs,
  chapterNameLines,
  favouriteSnippets,
  HADITH_LANGS,
  HADITH_TRANSLATION_KEY,
  hadithTitle,
  joinedWith,
  serializeHadithLangs,
  toggleHadithLang,
  urduFixed,
  type BookHadith,
  type BookId,
  type Chapter,
  type Hadith,
  type HadithLang,
} from '@/lib/hadith';
import { graderName, gradeTag, gradeText, sahihBook, shownGrades, type GradeTag } from '@/lib/hadithGrade';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, panel, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, LATIN, PackText } from '@/ui/dua';
import { Chip } from '@/ui/kit';
import { useRouter } from 'expo-router';
import { packHadith, useInstalledPacks } from '@/db/langPacks';
import { isPackKey, packId, packKey } from '@/lib/langPacks';

/**
 * A hadith as it is read: the Arabic, then each translation asked for.
 *
 * Every text in its own hand and direction, whatever the interface speaks —
 * the same arrangement `TranslationLines` gives an ayah. The sources' own line
 * breaks are kept: a narration that the book sets as separate paragraphs is
 * read that way.
 */
export function HadithText({ h, langs }: { h: Hadith; langs: readonly HadithLang[] }) {
  const t = useTheme();
  return (
    <View style={styles.text}>
      <ArabicBlock size={h.ar.length < 400 ? 22 : 20}>{h.ar}</ArabicBlock>
      {langs.includes('en') ? (
        <Text selectable style={[styles.en, { color: t.text }]}>
          {h.en}
        </Text>
      ) : null}
      {langs.includes('ur') ? (
        <Text selectable style={[styles.ur, { color: t.text }]}>
          {h.ur}
        </Text>
      ) : null}
      <PackLines langs={langs} read={(code) => packHadith(code, 'nawawi', 0, String(h.n))} />
    </View>
  );
}

/**
 * The downloaded languages switched on, under the bundled ones. A language the
 * source has no text in for this hadith, or not for this book at all, says so
 * rather than leaving its chip on over nothing.
 */
function PackLines({ langs, read }: { langs: readonly HadithLang[]; read: (code: string) => string | undefined }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const installed = useInstalledPacks();
  return (
    <>
      {langs.filter(isPackKey).map((k) => {
        const code = packId(k);
        const text = read(code);
        const language = installed.hadith.find((p) => p.code === code)?.language ?? code;
        return text ? (
          <PackText key={k} text={text} />
        ) : (
          <Text key={k} style={[styles.missing, { color: t.textDim }, dir]}>
            {tr('hadith.noPack', { language })}
          </Text>
        );
      })}
    </>
  );
}

/**
 * The hadith's language chips — the one remembered choice that every hadith and
 * every chapter name follows. Its own, not the Qur'an's: asked for on
 * 2026-10-09 ("for hadith section I can select language"). English and Urdu are
 * bundled; any downloaded language follows them, then the way to get more.
 */
export function HadithLangChips({ langs, book }: { langs: readonly HadithLang[]; book: BookId }) {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const installed = useInstalledPacks();
  const keys: HadithLang[] = [...(bookHasBundledLangs(book) ? HADITH_LANGS : []), ...installed.hadith.map((p) => packKey(p.code))];
  for (const k of langs) if (isPackKey(k) && !keys.includes(k)) keys.push(k);
  const label = (k: HadithLang) =>
    k === 'en' ? tr('quran.trEn') : k === 'ur' ? tr('quran.trUr') : (installed.hadith.find((p) => p.code === packId(k))?.language ?? packId(k));
  return (
    <>
      {keys.map((k) => (
        <Chip
          key={k}
          label={label(k)}
          selected={langs.includes(k)}
          color={t.gold}
          onPress={() => {
            void hapticSelect();
            void putSetting(HADITH_TRANSLATION_KEY, serializeHadithLangs(toggleHadithLang(langs, k)));
          }}
        />
      ))}
      {IS_PUBLIC_EDITION ? null : (
        <Chip
          label={tr('packs.more')}
          icon="download-outline"
          selected={false}
          onPress={() => {
            void hapticSelect();
            router.push({ pathname: '/settings/languages', params: { tab: 'hadith' } });
          }}
        />
      )}
    </>
  );
}

/**
 * A chapter's name as its hadith are read: the Arabic, then each translation
 * switched on. Asked for on 2026-10-09 — the list was English only under Urdu.
 * See `chapterNameLines` for what stands in when a source has no name.
 */
export function ChapterNames({
  c,
  langs,
  color,
  lines,
}: {
  c: Chapter;
  langs: readonly HadithLang[];
  color: string;
  /** Cap per name, for a list row. */
  lines?: number;
}) {
  return (
    <>
      {chapterNameLines(c, langs).map((n) => (
        <Text
          key={n.lang}
          numberOfLines={lines}
          style={[n.lang === 'ar' ? styles.titleAr : n.lang === 'ur' ? styles.titleUr : styles.titleEn, { color }]}>
          {n.text}
        </Text>
      ))}
    </>
  );
}

/** One hadith in a list: its number, its title, and a star if it has one. */
export function HadithRow({
  h,
  starred,
  sub,
  langs,
  onPress,
  onLongPress,
}: {
  h: Hadith;
  starred: boolean;
  sub?: string;
  /**
   * The hadith languages switched on, when the list has chips: the title in
   * each, as a chapter row names itself. Without it, the interface's language
   * alone, as before.
   */
  langs?: readonly HadithLang[];
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const title = hadithTitle(h, lang);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tr('hadith.number', { n: h.n })}. ${title}`}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        panel(t),
        pressed && { opacity: 0.7 },
      ]}>
      <View style={[styles.badge, { borderColor: t.goldDeep }]}>
        <Text style={[styles.badgeText, { color: t.gold }]}>{h.n}</Text>
      </View>
      <View style={styles.rowText}>
        {langs ? (
          <NawawiTitles h={h} langs={langs} color={t.text} />
        ) : (
          <Text
            numberOfLines={2}
            style={[
              lang === 'ar' ? styles.titleAr : lang === 'ur' ? styles.titleUr : styles.titleEn,
              { color: t.text },
            ]}>
            {title}
          </Text>
        )}
        {sub ? <Text style={[styles.sub, { color: t.textDim }]}>{sub}</Text> : null}
      </View>
      {starred ? <Ionicons name="star" size={16} color={t.gold} /> : null}
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

/**
 * An-Nawawi's hadith named in every language switched on.
 *
 * The list was English titles and nothing else, with no chips to change it —
 * the large books had them, this one did not. Reported on device, 2026-10-10:
 * "nawawi hadith is not in other languages". English and Urdu have titles of
 * their own; a downloaded language has none, so it shows the opening of its
 * text. With nothing switched on, the Arabic opening stands in.
 */
function NawawiTitles({ h, langs, color }: { h: Hadith; langs: readonly HadithLang[]; color: string }) {
  const lines: { key: string; text: string; style: object }[] = [];
  if (langs.includes('en')) lines.push({ key: 'en', text: h.title.en, style: styles.titleEn });
  if (langs.includes('ur')) lines.push({ key: 'ur', text: h.title.ur, style: styles.titleUr });
  for (const k of langs.filter(isPackKey)) {
    const text = packHadith(packId(k), 'nawawi', 0, String(h.n));
    if (text) lines.push({ key: k, text, style: RTL_TEXT.test(text) ? styles.titleAr : styles.titleEn });
  }
  if (!lines.length) lines.push({ key: 'ar', text: h.ar, style: styles.titleAr });
  return (
    <>
      {lines.map((l) => (
        <Text key={l.key} numberOfLines={2} style={[l.style, { color }]}>
          {l.text}
        </Text>
      ))}
    </>
  );
}

/**
 * A way to report an error in the public build's own hadith translation, whenever
 * English or Urdu is showing: it opens a new issue on the app's GitHub page with
 * the book and number filled in. What the translation is, is
 * said once on the Sources page and not under every hadith (2026-12-25).
 */
export function OwnTranslationNote({ langs, book, num }: { langs: readonly HadithLang[]; book: BookId; num: string }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  if (!IS_PUBLIC_EDITION || !bookHasBundledLangs(book) || !(langs.includes('en') || langs.includes('ur'))) return null;
  const subject = `${BOOK_NAME[book].ar} ${num}`;
  return (
    <View style={styles.text}>
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(`https://${tr('about.github')}/issues/new?title=${encodeURIComponent(subject)}`).catch(() => {})}>
        <Text style={[styles.missing, { color: t.gold }, dir]}>{tr('hadith.reportMistake')}</Text>
      </Pressable>
    </View>
  );
}

/** Hebrew through Arabic Extended-A — as `PackText` decides direction. */
const RTL_TEXT = /[\u0590-\u08FF]/;

const TAG_KEY = {
  sahih: 'hadith.tagSahih',
  hasan: 'hadith.tagHasan',
  sahihHasan: 'hadith.tagSahihHasan',
  weak: 'hadith.tagWeak',
  fabricated: 'hadith.tagFabricated',
  differ: 'hadith.tagDiffer',
} as const satisfies Record<GradeTag, string>;

/**
 * The hadith's grading at a glance: green, gold or red, always with the word,
 * so nothing rests on colour alone. `solid` and not `gold`: by night `gold` is
 * the section's accent. The colours are the grade's and not the app's usual
 * gold/green rule — asked for 2026-12-24.
 */
export function HadithGradeTag({ h }: { h: BookHadith }) {
  const t = useTheme();
  const tr = useT();
  const tag = gradeTag(h);
  if (!tag) return null;
  const color =
    tag === 'sahih'
      ? t.dark
        ? '#5FE3A1'
        : t.leaf
      : tag === 'weak' || tag === 'fabricated'
        ? t.ember
        : tag === 'differ'
          ? t.textDim
          : t.solid;
  return (
    <View style={[styles.tag, { borderColor: color }]}>
      <Text style={[styles.tagText, { color }]}>{tr(TAG_KEY[tag])}</Text>
    </View>
  );
}

/**
 * A hadith from one of the large books, as it is read.
 *
 * Like `HadithText`, with one addition: these sources leave some hadith
 * untranslated (Nasa'i's Urdu lacks about a third), and a chip that is on but
 * shows nothing looks broken. So a missing translation says it is missing —
 * nothing is filled in.
 */
export function BookHadithText({ h, langs: wanted }: { h: BookHadith; langs: readonly HadithLang[] }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const lang = useLang();
  const langs = bookHasBundledLangs(h.book) ? wanted : wanted.filter(isPackKey);
  const from = sahihBook(h);
  const joined = joinedWith(h.book, h.num);
  return (
    <View style={styles.text}>
      <HadithGradeTag h={h} />
      {h.ar ? (
        <ArabicBlock size={h.ar.length < 400 ? 22 : 20}>{h.ar}</ArabicBlock>
      ) : lang === 'ar' && joined ? (
        // The English and Urdu columns say this themselves.
        <Text style={[styles.missing, { color: t.textDim }, dir]}>{tr('hadith.joined', { n: joined })}</Text>
      ) : null}
      {langs.includes('en') ? (
        h.en ? (
          <Text selectable style={[styles.en, { color: t.text }]}>
            {h.en}
          </Text>
        ) : (
          <Text style={[styles.missing, { color: t.textDim }, dir]}>{tr('hadith.noEn')}</Text>
        )
      ) : null}
      {langs.includes('ur') ? (
        h.ur ? (
          <>
            <Text selectable style={[styles.ur, { color: t.text }]}>
              {h.ur}
            </Text>
            {urduFixed(h.book, h.num) ? (
              <Text style={[styles.missing, { color: t.textDim }, dir]}>{tr('hadith.urduFixed')}</Text>
            ) : null}
          </>
        ) : (
          <Text style={[styles.missing, { color: t.textDim }, dir]}>{tr('hadith.noUr')}</Text>
        )
      ) : null}
      <PackLines langs={langs} read={(code) => packHadith(code, h.book, h.ch, h.num)} />
      {h.grades.length ? (
        <View style={[styles.grades, { borderTopColor: t.line }]}>
          <Text style={[styles.gradesHead, { color: t.gold }, dir]}>{tr('hadith.grades')}</Text>
          {shownGrades(h.grades).map(([who, grade]) => (
            // The scholar's verdict, in the interface's words for it (asked for
            // 2026-12-24); one `gradeText` does not know stays as the source has it.
            <Text key={who} style={[lang === 'en' ? styles.grade : styles.gradeOwn, { color: t.textDim }, lang !== 'en' && dir]}>
              {`${graderName(who, lang)}: `}
              <Text style={{ color: t.text }}>{gradeText(grade, lang)}</Text>
            </Text>
          ))}
        </View>
      ) : from ? (
        // The source grades neither book; the book itself is the claim.
        <View style={[styles.grades, { borderTopColor: t.line }]}>
          <Text style={[styles.gradesHead, { color: t.gold }, dir]}>{tr('hadith.grades')}</Text>
          <Text style={[styles.gradeOwn, { color: t.text }, dir]}>
            {`${tr('hadith.tagSahih')}: ${tr(from === 'bukhari' ? 'hadith.fromBukhari' : 'hadith.fromMuslim')}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The opening of a large-book hadith, for a list: in the interface's language
 * where the source has it, else in English, else the Arabic.
 */
export function bookHadithSnippet(h: BookHadith, lang: 'en' | 'ar' | 'ur'): { text: string; script: 'en' | 'ur' | 'ar' } {
  if (lang === 'ur' && h.ur) return { text: h.ur, script: 'ur' };
  if (lang !== 'ar' && h.en) return { text: h.en, script: 'en' };
  return { text: arabicMatn(h.ar), script: 'ar' };
}

/**
 * One large-book hadith in a list: its number, its opening, and a star if it
 * has one.
 *
 * With `langs` (the chapter screen's chips), the opening is shown in each
 * language switched on — see `bookHadithSnippets`. Without, the interface's
 * language, as before.
 */
export function BookHadithRow({
  h,
  starred,
  sub,
  langs,
  favourite = false,
  onPress,
  onLongPress,
}: {
  h: BookHadith;
  starred: boolean;
  sub?: string;
  langs?: readonly HadithLang[];
  /** On the favourites list: the chips' translations, never a chain — see `favouriteSnippets`. */
  favourite?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const lines = favourite
    ? favouriteSnippets(h, lang, langs ?? [])
    : langs
      ? bookHadithSnippets(h, langs)
      : [bookHadithSnippet(h, lang)];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('hadith.number', { n: h.num })}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        panel(t),
        pressed && { opacity: 0.7 },
      ]}>
      <View style={[styles.badge, { borderColor: t.goldDeep }]}>
        <Text style={[styles.badgeText, { color: t.gold }]}>{h.num}</Text>
      </View>
      <View style={styles.rowText}>
        {lines.map(({ text, script }) => (
          <Text
            key={script}
            numberOfLines={lines.length > 1 ? 2 : 3}
            style={[script === 'ar' ? styles.titleAr : script === 'ur' ? styles.titleUr : styles.titleEn, { color: t.text }]}>
            {text}
          </Text>
        ))}
        {sub ? <Text style={[styles.sub, { color: t.textDim }]}>{sub}</Text> : null}
        <HadithGradeTag h={h} />
      </View>
      {starred ? <Ionicons name="star" size={16} color={t.gold} /> : null}
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { gap: space.md },
  // In the interface's own hand — they are its words, not the source's.
  missing: { fontSize: font.sm },
  grades: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: 2 },
  gradesHead: { fontSize: font.xs, fontWeight: '700' },
  grade: { fontFamily: LATIN, fontSize: font.sm, textAlign: 'left', writingDirection: 'ltr' },
  gradeOwn: { fontSize: font.sm },
  tag: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  tagText: { fontSize: font.xs, fontWeight: '700' },
  // Explicit faces and leadings, so AppText leaves each alone whatever
  // language the interface is in.
  en: { fontFamily: LATIN, fontSize: font.md, lineHeight: 23, textAlign: 'left', writingDirection: 'ltr' },
  ur: { ...urduText(16), textAlign: 'right', writingDirection: 'rtl' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  badge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: LATIN, fontSize: font.sm, fontWeight: '700' },
  rowText: { flex: 1, gap: 2 },
  titleEn: { fontFamily: LATIN, fontSize: font.md, lineHeight: 21, textAlign: 'left', writingDirection: 'ltr' },
  titleUr: { ...urduText(15), textAlign: 'right', writingDirection: 'rtl' },
  titleAr: { fontFamily: fonts.arabicBold, fontSize: 17, lineHeight: 30, textAlign: 'right', writingDirection: 'rtl' },
  sub: { fontSize: font.xs },
});

/**
 * What a large-book screen shows before its text arrives: the first time,
 * the books are being unpacked (several seconds), and after that a blink.
 */
export function HadithWaiting({ error, retry }: { error: boolean; retry: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <View style={waitStyles.box}>
      {error ? (
        <>
          <Text style={[waitStyles.text, { color: t.text }, dir]}>{tr('hadith.failed')}</Text>
          <Pressable accessibilityRole="button" onPress={retry} hitSlop={8}>
            <Text style={[waitStyles.retry, { color: t.gold }]}>{tr('hadith.retry')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={t.gold} />
          <Text style={[waitStyles.text, { color: t.textDim }, dir]}>{tr('hadith.preparing')}</Text>
        </>
      )}
    </View>
  );
}

const waitStyles = StyleSheet.create({
  box: { alignItems: 'center', gap: space.md, paddingVertical: space.xl * 2 },
  text: { fontSize: font.sm, textAlign: 'center' },
  retry: { fontSize: font.md, fontWeight: '700' },
});
