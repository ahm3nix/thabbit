import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { REF, type Tri } from '@/lib/duaContent';
import type { Lang } from '@/lib/i18n';
import { packAyah } from '@/db/langPacks';
import { isPackKey, packId } from '@/lib/langPacks';
import { parseSourceRefs, type SourceSegment } from '@/lib/sourceRefs';
import type { TrShow } from '@/lib/translation';
import { arabicNumber, ayahText, type AyahRef } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, lineFor, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

/**
 * The pieces the Du'a tab, the reader's translation panel and the tafsir screen
 * share: text in three languages with a little markup, Qur'an and du'a set in
 * Amiri, and a translation line per language.
 */

/** A `Tri` in the interface language, falling back to English where a rendering is not given. */
export function pick(t: Tri | undefined, lang: Lang): string {
  if (!t) return '';
  return t[lang] ?? t.en;
}

/** A reference line with the collections named in the interface language — "Bukhārī 3371" → "البخاري 3371". */
export function localRef(src: string, lang: Lang): string {
  if (lang === 'en') return src;
  return REF[lang].reduce((acc, [a, b]) => acc.split(a).join(b), src);
}

type Span = { text: string; bold?: boolean; italic?: boolean; arabic?: boolean };

/** `**bold**`, `_italic_` and `⟦Arabic⟧`, the markup `duaContent` uses. Unmatched marks are left as text. */
export function parseMarkup(s: string): Span[] {
  const out: Span[] = [];
  const re = /\*\*([^*]+)\*\*|_([^_]+)_|⟦([^⟧]+)⟧/g;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], bold: true });
    else if (m[2] !== undefined) out.push({ text: m[2], italic: true });
    else out.push({ text: m[3], arabic: true });
    at = re.lastIndex;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/**
 * A paragraph of the content, in the interface's direction, with its markup.
 *
 * Arabic inside a sentence is set in Amiri, gold, a size up — the same
 * treatment the preview gave it — whatever language the sentence is in.
 */
export function RichText({
  children,
  dim,
  size = font.md,
  style,
  onAyah,
}: {
  children: string;
  dim?: boolean;
  size?: number;
  style?: TextStyle;
  /**
   * Given, the references in the text become links (see `RefSpans`): a hadith
   * opens in the books, an ayah is handed to this.
   */
  onAyah?: (ayah: AyahRef) => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  // Through `lineFor`: a leading named here is one AppText leaves alone, and
  // nastaliq needs twice what Latin does.
  const lang = useLang();
  return (
    <Text style={[{ fontSize: size, lineHeight: lineFor(lang, size), color: dim ? t.textDim : t.text }, dir, style]}>
      {parseMarkup(children).map((sp, i) => (
        <Text
          key={i}
          style={
            sp.arabic
              ? { fontFamily: fonts.arabicBold, color: t.gold, fontSize: size * 1.15 }
              : sp.bold
                ? { fontWeight: '700' }
                : sp.italic
                  ? { fontStyle: 'italic' }
                  : undefined
          }>
          {onAyah && !sp.arabic ? <RefSpans text={sp.text} onAyah={onAyah} /> : sp.text}
        </Text>
      ))}
    </Text>
  );
}

/**
 * Text with its references as links — asked for 2026-10-24: "when I tap … the
 * reference of a hadith it takes me to the hadith in which it has taken". A
 * hadith opens in the hadith books; an ayah goes to `onAyah`, which the screen
 * shows over itself in the ayah popup. Everything else stays plain.
 *
 * Nested inside a `Text`, so the links wrap with the sentence around them.
 */
export function RefSpans({ text, onAyah }: { text: string; onAyah: (ayah: AyahRef) => void }) {
  const t = useTheme();
  const router = useRouter();
  const open = (seg: SourceSegment) => {
    if (seg.kind === 'ayah') onAyah({ surah: seg.surah, ayah: seg.ayah });
    else if (seg.kind === 'hadith') {
      router.push({ pathname: '/hadith/[book]/[n]', params: { book: seg.book, n: seg.num, ref: seg.printed } });
    }
  };
  return (
    <>
      {parseSourceRefs(text).map((seg, i) =>
        seg.kind === 'text' ? (
          seg.text
        ) : (
          <Text
            key={i}
            accessibilityRole="link"
            suppressHighlighting={false}
            onPress={() => open(seg)}
            style={[styles.ref, { color: t.gold }]}>
            {seg.text}
          </Text>
        ),
      )}
    </>
  );
}

/**
 * A routine item's source line — "Bukhārī 3371", "21:87 · Tirmidhi 3505" —
 * with the collections named in the interface language and each reference
 * tappable (`RefSpans`).
 */
export function SourceLine({
  src,
  note,
  onAyah,
  style,
}: {
  src: string;
  /** Said after the references, after a dash. */
  note?: string;
  onAyah: (ayah: AyahRef) => void;
  style?: StyleProp<TextStyle>;
}) {
  const lang = useLang();
  // Localised first: the parser knows the books by their Arabic and Urdu names too.
  const text = localRef(src, lang) + (note ? ` — ${note}` : '');
  return (
    <Text style={style}>
      <RefSpans text={text} onAyah={onAyah} />
    </Text>
  );
}

/**
 * Qur'an or du'a, in Amiri, gold, with room between the lines for the marks.
 *
 * Not the kit's `Arabic`, which is one line by design (a surah name in a
 * heading). This wraps, and is `selectable` so a long press copies it.
 */
export function ArabicBlock({ children, size = 24, center }: { children: ReactNode; size?: number; center?: boolean }) {
  const t = useTheme();
  return (
    <Text
      selectable
      style={{
        fontFamily: fonts.arabicBold,
        color: t.gold,
        fontSize: size,
        lineHeight: Math.round(size * 2),
        textAlign: center ? 'center' : 'right',
        writingDirection: 'rtl',
      }}>
      {children}
    </Text>
  );
}

/** The ayah marker ﴿٣﴾, a shade smaller than the ayah it closes. */
export function AyahMark({ n }: { n: number }) {
  return <Text style={{ fontSize: 18 }}>{` ﴿${arabicNumber(n)}﴾`}</Text>;
}

/** Ayahs from the bundled text, run together with their markers — the way a routine card shows a surah. */
export function QuranText({ q, size }: { q: [number, number, number]; size?: number }) {
  const [s, from, to] = q;
  const parts: ReactNode[] = [];
  for (let a = from; a <= to; a++) {
    const text = ayahText({ surah: s, ayah: a });
    if (!text) continue;
    parts.push(
      <Fragment key={a}>
        {a > from ? ' ' : ''}
        {text.ar}
        <AyahMark n={a} />
      </Fragment>,
    );
  }
  return <ArabicBlock size={size}>{parts}</ArabicBlock>;
}

/**
 * One ayah's translations, in the languages asked for.
 *
 * Each in its own hand and direction whatever the interface speaks: the Arabic
 * (al-Muyassar) in Amiri, right to left; the English in the system face, left
 * to right; the Urdu in nastaliq with its extra leading. Saheeh International
 * marks the words it supplies with [brackets] — those are set a shade quieter,
 * and nothing is removed.
 */
export function TranslationLines({ ayah, langs }: { ayah: AyahRef; langs: readonly TrShow[] }) {
  const t = useTheme();
  const text = ayahText(ayah);
  if (!text) return null;
  return (
    <View style={styles.lines}>
      {langs.includes('ar') ? (
        <Text selectable style={[styles.mu, { color: t.text }]}>
          {text.mu}
        </Text>
      ) : null}
      {langs.includes('en') ? (
        <Text selectable style={[styles.en, { color: t.text }]}>
          {text.en.split(/(\[[^\]]*\])/).map((part, i) =>
            part.startsWith('[') ? (
              <Text key={i} style={{ color: t.textDim }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}
        </Text>
      ) : null}
      {langs.includes('ur') ? (
        <Text selectable style={[styles.ur, { color: t.text }]}>
          {text.ur}
        </Text>
      ) : null}
      {langs.filter(isPackKey).map((k) => {
        const line = packAyah(packId(k), ayah.surah, ayah.ayah);
        return line ? <PackText key={k} text={line} /> : null;
      })}
    </View>
  );
}

/**
 * A line of a downloaded translation, in its own direction.
 *
 * The direction is read off the text rather than the catalogue: a line in an
 * Arabic-script language (Persian, Pashto, Sindhi…) runs right to left in the
 * Arabic face, and everything else is left to right in the platform's face,
 * which on Android falls back to Noto for Bengali, Tamil, Hindi and the rest.
 */
export function PackText({ text, size }: { text: string; size?: number }) {
  const t = useTheme();
  const rtl = RTL_SCRIPT.test(text);
  return (
    <Text selectable style={[rtl ? styles.packRtl : styles.en, size ? { fontSize: size } : null, { color: t.text }]}>
      {text}
    </Text>
  );
}

/** Hebrew through Arabic Extended-A. */
const RTL_SCRIPT = /[\u0590-\u08FF]/;

/** A small gold pill that opens the tafsir of one ayah. */
export function TafsirLink({ ayah, onOpen }: { ayah: AyahRef; /** Called first — a popup closes itself. */ onOpen?: () => void }) {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('tafsir.openA11y', { surah: ayah.surah, ayah: ayah.ayah })}
      hitSlop={6}
      onPress={() => {
        onOpen?.();
        router.push({ pathname: '/tafsir/[key]', params: { key: `${ayah.surah}:${ayah.ayah}` } });
      }}
      style={({ pressed }) => [styles.link, { borderColor: t.goldDeep, opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name="book-outline" size={13} color={t.gold} />
      <Text style={[styles.linkText, { color: t.gold }]}>{tr('tafsir.open')}</Text>
    </Pressable>
  );
}

/**
 * The platform's own Latin face, named. An English line inside an Urdu
 * interface has to name *some* face, or `AppText` sets it in nastaliq.
 */
export const LATIN = Platform.select({ android: 'sans-serif', ios: 'System', default: 'System' });

const styles = StyleSheet.create({
  lines: { gap: space.xs + 2 },
  // Explicit faces and leadings on all three, so AppText leaves each alone
  // whatever language the interface is in.
  mu: { fontFamily: fonts.arabicBold, fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl' },
  en: {
    fontFamily: LATIN,
    fontSize: font.md,
    lineHeight: 22,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  ur: { ...urduText(16), textAlign: 'right', writingDirection: 'rtl' },
  packRtl: { fontFamily: fonts.arabicBold, fontSize: 17, lineHeight: 32, textAlign: 'right', writingDirection: 'rtl' },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingVertical: 3,
    paddingHorizontal: space.sm + 2,
  },
  linkText: { fontSize: font.xs, fontWeight: '700', letterSpacing: 0.4 },
  ref: { fontWeight: '700', textDecorationLine: 'underline' },
});
