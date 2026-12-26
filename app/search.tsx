import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { packAyah, useInstalledPacks } from '@/db/langPacks';
import { hadithPacksUnready, indexHadithPack, quranPackFields, quranPacksReady } from '@/db/packSearch';
import { findHadith, HADITH_PAGE, loadHadith, quranIndex, type HadithHit, type HadithRef } from '@/db/search';
import { useSettings } from '@/db/settings';
import { BOOK_NAME, BOOKS, HADITH_TRANSLATION_KEY, parseHadithLangs, type BookId } from '@/lib/hadith';
import { hapticSelect } from '@/lib/haptics';
import { quranPackLabel, type QuranPack } from '@/lib/langPacks';
import { TOTAL_PAGES } from '@/lib/mushaf';
import { pageOfAyah, surahEntry, SURAHS } from '@/lib/mushafNav';
import {
  otherScript,
  parseHadithQuery,
  parseQuranQuery,
  searchQuran,
  type AyahHit,
  type QuranField,
  type QuranQuery,
} from '@/lib/search';
import { ayahText } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, ground, panel, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { LATIN } from '@/ui/dua';
import { Chip } from '@/ui/kit';

type Tab = 'quran' | 'hadith';
const NO_FIELDS: QuranField[] = [];
type Jump = { label: string; go: () => void };

/**
 * Search, for the Qur'an and the hadith — asked for on 2026-10-16: "I can
 * search any ayah or hadith by writing or giving number".
 *
 * Words in Arabic, Urdu, English or any downloaded language, or a number: an
 * ayah ("2:255", "baqarah 255"), a page ("page 300"), a surah, or a hadith
 * ("bukhari 1"). Numbers are answered as jumps at the top; words as a list of
 * every match. The Qur'an is searched as you type (it is in memory); the
 * hadith on a pause, since the books are a file of 36,000 on the phone.
 */
export default function SearchScreen() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'hadith' ? 'hadith' : 'quran');
  const [q, setQ] = useState('');
  const [book, setBook] = useState<BookId | null>(null);
  const [counts, setCounts] = useState<Partial<Record<BookId, number>> | null>(null);

  return (
    <View style={[styles.fill, ground(t)]}>
      <View style={styles.top}>
        <View style={[styles.box, { borderColor: t.line, backgroundColor: t.surface }]}>
          <Ionicons name="search" size={18} color={t.textDim} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            placeholder={tr(tab === 'quran' ? 'search.placeholderQuran' : 'search.placeholderHadith')}
            placeholderTextColor={t.textDim}
            style={[styles.input, { color: t.text }]}
          />
          {q ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr('search.clear')} hitSlop={8} onPress={() => setQ('')}>
              <Ionicons name="close-circle" size={18} color={t.textDim} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.chips}>
          <Chip label={tr('search.quran')} selected={tab === 'quran'} onPress={() => setTab('quran')} />
          <Chip label={tr('search.hadith')} selected={tab === 'hadith'} onPress={() => setTab('hadith')} />
        </View>
        {tab === 'hadith' ? (
          <View style={styles.chips}>
            <Chip label={tr('search.allBooks')} selected={book === null} onPress={() => setBook(null)} />
            {BOOKS.map((b) => (
              <Chip
                key={b}
                label={counts ? `${tr(BOOK_NAME[b].key)} ${counts[b] ?? 0}` : tr(BOOK_NAME[b].key)}
                selected={book === b}
                onPress={() => setBook(b)}
              />
            ))}
          </View>
        ) : null}
      </View>
      {tab === 'quran' ? (
        <QuranResults q={q} />
      ) : (
        <HadithResults
          q={q}
          book={book}
          onCounts={setCounts}
          onOnly={(b, rest) => {
            setBook(b);
            setQ(rest);
          }}
        />
      )}
      {!q.trim() ? <Text style={[styles.hint, { color: t.textDim }, dir]}>{tr('search.hint')}</Text> : null}
    </View>
  );
}

function QuranResults({ q }: { q: string }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const query: QuranQuery = useMemo(() => parseQuranQuery(q, SURAHS), [q]);

  const openAyah = (surah: number, ayah: number) => {
    const page = pageOfAyah(surah, ayah);
    if (!page) return;
    hapticSelect();
    router.push(`/read?page=${page}&ayah=${surah}:${ayah}&from=search`);
  };
  const openPage = (page: number) => {
    hapticSelect();
    router.push(`/read?page=${page}&from=search`);
  };

  const jumps: Jump[] = [];
  const name = (s: number) => {
    const e = surahEntry(s);
    return e ? (lang === 'en' ? e.name : e.nameAr) : String(s);
  };
  if (query.kind === 'ayah' && ayahText({ surah: query.surah, ayah: query.ayah })) {
    jumps.push({ label: tr('search.goAyah', { name: name(query.surah), ref: `${query.surah}:${query.ayah}` }), go: () => openAyah(query.surah, query.ayah) });
  }
  if (query.kind === 'page' && query.page >= 1 && query.page <= TOTAL_PAGES) {
    jumps.push({ label: tr('search.goPage', { page: query.page }), go: () => openPage(query.page) });
  }
  if (query.kind === 'number') {
    if (query.n >= 1 && query.n <= TOTAL_PAGES) jumps.push({ label: tr('search.goPage', { page: query.n }), go: () => openPage(query.n) });
    if (query.n >= 1 && query.n <= 114) jumps.push({ label: tr('search.goSurah', { n: query.n, name: name(query.n) }), go: () => openAyah(query.n, 1) });
  }
  if (query.kind === 'text' && query.surah) {
    const n = query.surah;
    jumps.push({ label: tr('search.goSurah', { n, name: name(n) }), go: () => openAyah(n, 1) });
  }

  // The downloaded translations, folded the first time they are needed — a
  // pause of a second or so on a phone, said as "Preparing …".
  const packs = useInstalledPacks().quran;
  const packIds = packs.map((p) => p.id).join(',');
  const [fields, setFields] = useState<{ ids: string; list: QuranField[] } | null>(() =>
    quranPacksReady(packs) ? { ids: packIds, list: quranPackFields(packs) } : null,
  );
  const wantsPacks = query.kind === 'text' && packs.length > 0;
  useEffect(() => {
    if (!wantsPacks || fields?.ids === packIds) return;
    const timer = setTimeout(() => setFields({ ids: packIds, list: quranPackFields(packs) }), 50);
    return () => clearTimeout(timer);
    // `packs` is rebuilt with `packIds`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsPacks, packIds, fields?.ids]);
  const extra = fields?.ids === packIds ? fields.list : NO_FIELDS;
  const preparing = wantsPacks && fields?.ids !== packIds;

  const result = useMemo(
    () => (query.kind === 'text' ? searchQuran(quranIndex(), query, extra) : null),
    [query, extra],
  );
  const noScript = query.kind === 'text' && result?.total === 0 && otherScript(query.raw) !== null;

  return (
    <FlatList
      data={result?.hits ?? []}
      keyExtractor={(h) => `${h.surah}:${h.ayah}`}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      initialNumToRender={8}
      ListHeaderComponent={
        <>
          {jumps.length ? (
            <View style={styles.chips}>
              {jumps.map((j) => (
                <Chip key={j.label} label={j.label} icon="arrow-forward" color={t.gold} selected={false} onPress={j.go} />
              ))}
            </View>
          ) : null}
          {preparing ? (
            <Text style={[styles.count, { color: t.textDim }, dir]}>
              {tr('search.preparing', { langs: packs.map((p) => quranPackLabel(p, packs)).join(', ') })}
            </Text>
          ) : null}
          {result ? (
            <Text style={[styles.count, { color: t.textDim }, dir]}>{tr('search.ayahs', { count: result.total })}</Text>
          ) : null}
          {noScript ? <NoScript /> : null}
        </>
      }
      ListFooterComponent={result ? <Searched langs={packs.map((p) => quranPackLabel(p, packs))} /> : null}
      renderItem={({ item }) => (
        <AyahRow hit={item} packs={packs} onPress={() => openAyah(item.surah, item.ayah)} name={name(item.surah)} />
      )}
    />
  );
}

/** Which languages were searched, and the way to more. */
function Searched({ langs }: { langs: string[] }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const all = [tr('search.bundled'), ...langs].join(', ');
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/settings/languages')} hitSlop={6}>
      <Text style={[styles.footer, { color: t.textDim }, dir]}>
        {tr('search.searched', { langs: all })}
        <Text style={{ color: t.gold }}>{` · ${tr('search.moreLangs')} ›`}</Text>
      </Text>
    </Pressable>
  );
}

/** A query in a script nothing on the phone is written in. */
function NoScript() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/settings/languages')}>
      <Text style={[styles.count, { color: t.gold }, dir]}>{tr('search.noScript')}</Text>
    </Pressable>
  );
}

function AyahRow({ hit, name, packs, onPress }: { hit: AyahHit; name: string; packs: readonly QuranPack[]; onPress: () => void }) {
  const t = useTheme();
  const text = ayahText({ surah: hit.surah, ayah: hit.ayah });
  if (!text) return null;
  const pack = packs.find((p) => p.id === hit.field);
  const line = hit.field === 'en' ? text.en : hit.field === 'ur' ? text.ur : pack ? packAyah(pack.id, hit.surah, hit.ayah) : null;
  const lineStyle = hit.field === 'ur' ? styles.ur : pack?.rtl ? styles.rtl : styles.en;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.hit, panel(t), pressed && styles.pressed]}>
      <Text style={[styles.ref, { color: t.gold }]}>{`${name} · ${hit.surah}:${hit.ayah}`}</Text>
      <Text numberOfLines={3} style={[styles.ar, { color: t.text }]}>
        {text.ar}
      </Text>
      {line ? (
        <Text numberOfLines={3} style={[lineStyle, { color: t.textDim }]}>
          {line}
        </Text>
      ) : null}
    </Pressable>
  );
}

function HadithResults({
  q,
  book,
  onCounts,
  onOnly,
}: {
  q: string;
  book: BookId | null;
  onCounts: (c: Partial<Record<BookId, number>> | null) => void;
  onOnly: (book: BookId, rest: string) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  const packs = useInstalledPacks().hadith;
  const codes = packs.map((p) => p.code).join(',');
  const [found, setFound] = useState<{ key: string; refs: HadithRef[] } | null>(null);
  const [shown, setShown] = useState<HadithHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const loading = useRef(false);

  const query = useMemo(() => parseHadithQuery(q), [q]);
  // A number names its own book; words are searched in all of them, and the
  // book chips only filter — so each chip can say how many it holds.
  const key = `${q}|${codes}|${query.kind === 'number' ? (book ?? '') : ''}`;

  useEffect(() => {
    if (query.kind === 'empty' || (query.kind === 'text' && query.raw.replace(/\s/g, '').length < 2)) {
      setFound(null);
      return;
    }
    let live = true;
    // A pause before asking: the books are a large file, read on each search.
    const timer = setTimeout(async () => {
      setBusy(true);
      setFailed(false);
      try {
        const unready = query.kind === 'text' ? await hadithPacksUnready(packs) : [];
        for (const p of unready) {
          if (!live) return;
          setPreparing(p.language);
          await indexHadithPack(p);
        }
        setPreparing(null);
        const q2 = query.kind === 'number' && !query.book && book ? { ...query, book } : query;
        const refs = await findHadith(q2, packs.map((p) => p.code));
        if (live) setFound({ key, refs });
      } catch {
        if (live) setFailed(true);
      } finally {
        if (live) {
          setBusy(false);
          setPreparing(null);
        }
      }
    }, 450);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `packs` is rebuilt with `codes`, which is in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, key]);

  const refs = useMemo(() => {
    if (!found || found.key !== key) return null;
    return book && query.kind === 'text' ? found.refs.filter((r) => r.book === book) : found.refs;
  }, [found, key, book, query.kind]);

  useEffect(() => {
    if (!found || found.key !== key || query.kind !== 'text') {
      onCounts(null);
      return;
    }
    const c: Partial<Record<BookId, number>> = {};
    for (const r of found.refs) c[r.book] = (c[r.book] ?? 0) + 1;
    onCounts(c);
  }, [found, key, query.kind, onCounts]);
  useEffect(() => () => onCounts(null), [onCounts]);

  // The texts, a page at a time.
  const more = async (from: HadithHit[]) => {
    if (!refs || loading.current || from.length >= refs.length) return;
    loading.current = true;
    try {
      const page = await loadHadith(refs.slice(from.length, from.length + HADITH_PAGE));
      setShown([...from, ...page]);
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
    }
  };
  useEffect(() => {
    setShown([]);
    loading.current = false;
    if (refs?.length) void more([]);
    // `more` reads `refs`, which is what this runs on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs]);

  const only = query.kind === 'text' ? query.only : undefined;

  return (
    <FlatList
      data={shown}
      keyExtractor={(h) => `${h.book}-${h.num}`}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      initialNumToRender={8}
      onEndReachedThreshold={0.6}
      onEndReached={() => void more(shown)}
      ListHeaderComponent={
        <>
          {only && only.rest.trim() && book !== only.book ? (
            <View style={styles.chips}>
              <Chip
                label={tr('search.onlyIn', { book: tr(BOOK_NAME[only.book].key), words: only.rest })}
                icon="funnel-outline"
                color={t.gold}
                selected={false}
                onPress={() => onOnly(only.book, only.rest)}
              />
            </View>
          ) : null}
          {preparing ? (
            <Text style={[styles.count, { color: t.textDim }, dir]}>{tr('search.preparing', { langs: preparing })}</Text>
          ) : null}
          {busy ? (
            <ActivityIndicator color={t.gold} />
          ) : failed ? (
            <Text style={[styles.count, { color: t.ember }, dir]}>{tr('search.failed')}</Text>
          ) : refs ? (
            <Text style={[styles.count, { color: t.textDim }, dir]}>{tr('search.hadiths', { count: refs.length })}</Text>
          ) : null}
          {refs && !refs.length && query.kind === 'text' && otherScript(query.raw) !== null ? <NoScript /> : null}
        </>
      }
      ListFooterComponent={
        refs ? (
          <>
            {shown.length < refs.length ? <ActivityIndicator color={t.gold} style={styles.more} /> : null}
            <Searched langs={packs.map((p) => p.language)} />
          </>
        ) : null
      }
      renderItem={({ item }) => {
        // The text the words were found in, when it was a downloaded one; else
        // the opening in the hadith languages switched on, else the Arabic.
        const pack = item.pack ? packs.find((p) => p.code === item.field) : undefined;
        const text = pack
          ? item.pack!
          : item.field === 'ur' || (item.field === 'ar' && langs.includes('ur') && item.ur)
            ? item.ur
            : item.field === 'en' || (langs.includes('en') && item.en)
              ? item.en
              : item.ar;
        const style = pack ? (pack.rtl ? styles.rtl : styles.en) : text === item.ur ? styles.ur : text === item.en ? styles.en : styles.ar;
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hapticSelect();
              router.push({ pathname: '/hadith/[book]/[n]', params: { book: item.book, n: item.num } });
            }}
            style={({ pressed }) => [styles.hit, panel(t), pressed && styles.pressed]}>
            <Text style={[styles.ref, { color: t.gold }]}>{`${tr(BOOK_NAME[item.book].key)} · ${item.num}`}</Text>
            <Text numberOfLines={4} style={[style, { color: t.text }]}>
              {text}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, fontSize: font.md, paddingVertical: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  list: { padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 },
  hint: { fontSize: font.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  count: { fontSize: font.sm, paddingBottom: space.xs },
  hit: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.xs },
  ref: { fontSize: font.xs, fontWeight: '700' },
  ar: { fontFamily: fonts.arabicBold, fontSize: 19, lineHeight: 36, textAlign: 'right', writingDirection: 'rtl' },
  en: { fontFamily: LATIN, fontSize: font.sm, lineHeight: 20, textAlign: 'left', writingDirection: 'ltr' },
  ur: { ...urduText(14), textAlign: 'right', writingDirection: 'rtl' },
  rtl: { fontSize: font.sm, lineHeight: 22, textAlign: 'right', writingDirection: 'rtl' },
  footer: { fontSize: font.xs, paddingTop: space.md },
  more: { paddingVertical: space.md },
  pressed: { opacity: 0.7 },
});
