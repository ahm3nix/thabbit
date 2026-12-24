import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import {
  deleteHadith,
  deleteQuran,
  downloadHadith,
  downloadQuran,
  fetchCatalogue,
  packStorageBytes,
  useDownloads,
  useInstalledPacks,
} from '@/db/langPacks';
import { getAllSettings, putSetting } from '@/db/settings';
import { BOOK_NAME, HADITH_TRANSLATION_KEY, parseHadithLangs, serializeHadithLangs } from '@/lib/hadith';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { packKey, type HadithPack, type QuranPack } from '@/lib/langPacks';
import { parseTranslation, serializeTranslation, TRANSLATION_KEY } from '@/lib/translation';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Button, Card, Chip, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

type Catalogue = Awaited<ReturnType<typeof fetchCatalogue>>;

/**
 * More languages, downloaded once and kept for offline use.
 *
 * Two tabs, because the two are chosen separately: the Qur'an's translations
 * are shared by the reader, the ayah popup, the ruqyah routines and the 99
 * Names; the hadith's language is its own (asked for that way on 2026-10-09).
 * A finished download is switched on straight away, so it shows up where you
 * came from without a second trip.
 */
export default function LanguagesScreen() {
  const tr = useT();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'quran' | 'hadith'>(params.tab === 'hadith' && !IS_PUBLIC_EDITION ? 'hadith' : 'quran');
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [failed, setFailed] = useState(false);
  const installed = useInstalledPacks();
  const bytes = useMemo(() => packStorageBytes(), [installed]);

  const load = useCallback(() => {
    setFailed(false);
    fetchCatalogue().then(setCatalogue, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  return (
    <Screen>
      {IS_PUBLIC_EDITION ? null : (
        <View style={styles.chips}>
          <Chip label={tr('packs.quran')} selected={tab === 'quran'} onPress={() => setTab('quran')} />
          <Chip label={tr('packs.hadith')} selected={tab === 'hadith'} onPress={() => setTab('hadith')} />
        </View>
      )}
      <Body dim>{tr(tab === 'quran' ? 'packs.quranHint' : 'packs.hadithHint')}</Body>

      {tab === 'quran' ? <InstalledQuran packs={installed.quran} /> : <InstalledHadith packs={installed.hadith} />}

      {catalogue ? (
        tab === 'quran' ? (
          <QuranCatalogue languages={catalogue.quran} installed={installed.quran} />
        ) : (
          <HadithCatalogue packs={catalogue.hadith} installed={installed.hadith} />
        )
      ) : failed ? (
        <Card>
          <Body dim>{tr('packs.offline')}</Body>
          <Button label={tr('packs.retry')} variant="ghost" icon="refresh-outline" onPress={load} />
        </Card>
      ) : (
        <ActivityIndicator style={styles.spinner} />
      )}

      {bytes > 0 ? <Body dim>{tr('packs.stored', { size: `${(bytes / 1024 / 1024).toFixed(1)} MB` })}</Body> : null}
      <Body dim>{tr(IS_PUBLIC_EDITION ? 'packs.sourcePublic' : 'packs.source')}</Body>
    </Screen>
  );
}

/** Switches a finished download on, where it will be looked for. */
async function switchOn(kind: 'quran' | 'hadith', id: string, lang: ReturnType<typeof useLang>) {
  const settings = await getAllSettings();
  if (kind === 'quran') {
    const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
    const k = packKey(id);
    if (!picked.includes(k)) await putSetting(TRANSLATION_KEY, serializeTranslation([...picked, k]));
  } else {
    const picked = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
    const k = packKey(id);
    if (!picked.includes(k)) await putSetting(HADITH_TRANSLATION_KEY, serializeHadithLangs([...picked, k]));
  }
}

function InstalledQuran({ packs }: { packs: QuranPack[] }) {
  const tr = useT();
  if (!packs.length) return null;
  return (
    <>
      <SectionHeader>{tr('packs.downloaded')}</SectionHeader>
      <Card>
        {packs.map((p) => (
          <InstalledRow key={p.id} title={p.language} sub={p.version ? `${p.author} · ${p.version}` : p.author} onDelete={() => deleteQuran(p.id)} />
        ))}
      </Card>
    </>
  );
}

function InstalledHadith({ packs }: { packs: HadithPack[] }) {
  const tr = useT();
  if (!packs.length) return null;
  return (
    <>
      <SectionHeader>{tr('packs.downloaded')}</SectionHeader>
      <Card>
        {packs.map((p) => (
          <InstalledRow
            key={p.code}
            title={p.language}
            sub={p.books.map((b) => tr(BOOK_NAME[b].key)).join(' · ')}
            onDelete={() => deleteHadith(p.code)}
          />
        ))}
      </Card>
    </>
  );
}

/** A downloaded language, with Delete — which asks twice, in place. */
function InstalledRow({ title, sub, onDelete }: { title: string; sub: string; onDelete: () => Promise<void> }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [confirming, setConfirming] = useState(false);
  return (
    <View style={styles.row}>
      <Ionicons name="checkmark-circle" size={20} color={t.leaf} />
      <View style={styles.flex}>
        <Text style={[styles.title, { color: t.text }]}>{title}</Text>
        <Text style={[styles.sub, { color: t.textDim }, dir]} numberOfLines={2}>
          {sub}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          hapticSelect();
          if (!confirming) return setConfirming(true);
          void onDelete();
        }}
        style={[styles.small, { borderColor: t.ember, backgroundColor: confirming ? `${t.ember}22` : 'transparent' }]}>
        <Text style={[styles.smallText, { color: t.ember }]}>{tr(confirming ? 'packs.deleteConfirm' : 'packs.delete')}</Text>
      </Pressable>
    </View>
  );
}

function QuranCatalogue({ languages, installed }: { languages: Catalogue['quran']; installed: QuranPack[] }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const jobs = useDownloads((s) => s.jobs);
  const shown = languages.filter((l) => l.language.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <SectionHeader>{tr('packs.available')}</SectionHeader>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={tr('packs.search')}
        placeholderTextColor={t.textDim}
        style={[styles.search, { color: t.text, borderColor: t.line, backgroundColor: t.surface }]}
      />
      <View style={styles.list}>
        {shown.map((l) => {
          const expanded = open === l.language || query.trim().length > 0;
          return (
            <View key={l.language} style={[styles.lang, panel(t)]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setOpen(open === l.language ? null : l.language)}
                style={styles.row}>
                <Text style={[styles.title, styles.flex, { color: t.text }]}>{l.language}</Text>
                <Text style={[styles.sub, { color: t.textDim }]}>{tr('packs.translators', { count: l.packs.length })}</Text>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={t.textDim} />
              </Pressable>
              {expanded
                ? l.packs.map((p) => (
                    <DownloadRow
                      key={p.id}
                      title={p.version ? `${p.author} · ${p.version}` : p.author}
                      done={installed.some((x) => x.id === p.id && x.version === p.version)}
                      job={jobs[`q:${p.id}`]}
                      onDownload={async () => {
                        await downloadQuran(p);
                        if (!useDownloads.getState().jobs[`q:${p.id}`]) {
                          void hapticSaved();
                          await switchOn('quran', p.id, lang);
                        }
                      }}
                    />
                  ))
                : null}
            </View>
          );
        })}
      </View>
    </>
  );
}

function HadithCatalogue({ packs, installed }: { packs: HadithPack[]; installed: HadithPack[] }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const jobs = useDownloads((s) => s.jobs);
  return (
    <>
      <SectionHeader>{tr('packs.available')}</SectionHeader>
      <View style={styles.list}>
        {packs.map((p) => (
          <View key={p.code} style={[styles.lang, panel(t)]}>
            <DownloadRow
              title={p.language}
              sub={p.books.map((b) => tr(BOOK_NAME[b].key)).join(' · ')}
              done={installed.some((x) => x.code === p.code)}
              job={jobs[`h:${p.code}`]}
              onDownload={async () => {
                await downloadHadith(p);
                if (!useDownloads.getState().jobs[`h:${p.code}`]) {
                  void hapticSaved();
                  await switchOn('hadith', p.code, lang);
                }
              }}
            />
          </View>
        ))}
      </View>
    </>
  );
}

/** One thing to download: its button, its progress, or its tick. */
function DownloadRow({
  title,
  sub,
  done,
  job,
  onDownload,
}: {
  title: string;
  sub?: string;
  done: boolean;
  job?: { done: number; total: number; error?: string };
  onDownload: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const busy = job && !job.error;
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text style={[styles.title, { color: t.text }]}>{title}</Text>
        {sub ? (
          <Text style={[styles.sub, { color: t.textDim }, dir]} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
        {job?.error ? <Text style={[styles.sub, { color: t.ember }, dir]}>{tr('packs.failed')}</Text> : null}
        {busy && job.total > 1 ? (
          <Text style={[styles.sub, { color: t.textDim }, dir]}>{tr('packs.progress', { done: job.done, total: job.total })}</Text>
        ) : null}
      </View>
      {done ? (
        <Ionicons name="checkmark-circle" size={22} color={t.leaf} />
      ) : busy ? (
        <ActivityIndicator color={t.leaf} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('packs.downloadA11y', { name: title })}
          onPress={() => {
            hapticSelect();
            onDownload();
          }}
          style={[styles.small, { borderColor: t.leaf }]}>
          <Ionicons name="download-outline" size={16} color={t.leaf} />
          <Text style={[styles.smallText, { color: t.leaf }]}>{tr(job?.error ? 'packs.retry' : 'packs.download')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: space.sm, paddingTop: space.md, marginBottom: space.sm },
  spinner: { marginVertical: space.xl },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  title: { fontSize: font.md, fontWeight: '600' },
  sub: { fontSize: font.xs },
  list: { gap: space.sm },
  lang: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: space.md },
  search: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: font.md,
    marginBottom: space.sm,
  },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  smallText: { fontSize: font.sm, fontWeight: '700' },
});
