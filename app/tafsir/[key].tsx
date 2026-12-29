import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type TextStyle } from 'react-native';

import { putSetting, useSettings } from '@/db/settings';
import { groupFor, useTafsir } from '@/db/tafsir';
import { surahEntry } from '@/lib/mushafNav';
import { tafsirCorrections } from '@/lib/corrections';
import type { Block } from '@/lib/tafsirHtml';
import {
  parseTranslation,
  tafsirFor,
  tafsirInfo,
  tafsirKey,
  tafsirLang,
  TAFSIRS,
  TRANSLATION_KEY,
  TRANSLATION_LAST_KEY,
  translationsOnly,
  type TrLang,
} from '@/lib/translation';
import { parseRef, stepAyah, type AyahRef } from '@/quran/text';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark, LATIN, TranslationLines } from '@/ui/dua';
import { ayahText } from '@/quran/text';
import { CorrectionNote } from '@/ui/CorrectionNote';
import { Body, Button, Card, Chip } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * One ayah's tafsir: the ayah and its translation on top, the tafsir chips,
 * then the entry itself, with the ayahs before and after a tap away.
 *
 * **It opens in the language of the translation** — the one switched on last —
 * and within that language, in the tafsir last chosen there. Picking a chip of
 * another language shows that tafsir here and remembers it for *its* language;
 * the next tafsir opened follows the translation again.
 */
export default function TafsirScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const ref: AyahRef = parseRef(key) ?? { surah: 1, ayah: 1 };
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();

  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
  const follows: TrLang = tafsirLang(picked, settings.get(TRANSLATION_LAST_KEY), lang);
  const [view, setView] = useState<number | null>(null);
  const id = view ?? tafsirFor(follows, settings.get(tafsirKey(follows)));
  const info = tafsirInfo(id)!;

  const state = useTafsir(id, ref.surah);
  const text = ayahText(ref);
  const name = surahEntry(ref.surah);
  const langName = tr(follows === 'ar' ? 'quran.trAr' : follows === 'en' ? 'quran.trEn' : 'quran.trUr');

  const go = (by: 1 | -1) => {
    const next = stepAyah(ref, by);
    if (next) router.setParams({ key: `${next.surah}:${next.ayah}` });
  };

  const group = state.status === 'ready' ? groupFor(state.groups, ref.ayah) : undefined;

  return (
    <Screen>
      <View style={styles.top}>
        <Card>
          <View style={[styles.pill, { borderColor: t.goldDeep }]}>
            <Text style={[styles.pillText, { color: t.gold }]}>
              {`${ref.surah}:${ref.ayah} · ${lang === 'en' ? (name?.name ?? '') : (name?.nameAr ?? '')}`}
            </Text>
          </View>
          {text ? (
            <ArabicBlock size={text.ar.length < 120 ? 24 : 21}>
              {text.ar}
              <AyahMark n={ref.ayah} />
            </ArabicBlock>
          ) : null}
          <TranslationLines ayah={ref} langs={translationsOnly(picked, lang)} />
        </Card>
      </View>

      <View style={styles.chips}>
        {TAFSIRS.map((x) => (
          <Chip
            key={x.id}
            label={x.label[lang]}
            selected={x.id === id}
            color={t.gold}
            onPress={() => {
              setView(x.id);
              void putSetting(tafsirKey(x.lang), String(x.id));
            }}
          />
        ))}
      </View>
      <Text style={[styles.small, { color: t.textDim }, dir]}>
        {tr('tafsir.follows', { lang: langName }) +
          (group && group.to > group.from
            ? ` ${tr('tafsir.covers', { range: `${ref.surah}:${group.from}–${group.to}` })}`
            : '')}
      </Text>

      <View style={styles.body}>
        {state.status === 'loading' ? (
          <Card>
            <ActivityIndicator color={t.gold} />
            <Body dim>{tr(IS_PUBLIC_EDITION ? 'tafsir.loadingPublic' : 'tafsir.loading')}</Body>
          </Card>
        ) : state.status === 'failed' ? (
          <Card>
            <Body dim>{tr(IS_PUBLIC_EDITION ? 'tafsir.failedPublic' : 'tafsir.failed')}</Body>
            <Button label={tr('tafsir.retry')} icon="refresh-outline" variant="ghost" onPress={state.retry} />
          </Card>
        ) : group ? (
          <Card>
            <TafsirBlocks blocks={group.blocks} lang={info.lang} />
            {info.source === 'quranenc' ? (
              <CorrectionNote items={tafsirCorrections(id, ref.surah, group.from, group.to)} />
            ) : null}
          </Card>
        ) : (
          <Card>
            <Body dim>{tr('tafsir.missing')}</Body>
          </Card>
        )}
      </View>

      {/* In the mushaf's direction, as the ayah popup's arrows are: the next
          ayah is to the left. */}
      <View style={styles.nav}>
        <View style={styles.flex}>
          <Button label={`‹ ${tr('tafsir.next')}`} variant="ghost" disabled={!stepAyah(ref, 1)} onPress={() => go(1)} />
        </View>
        <View style={styles.flex}>
          <Button label={`${tr('tafsir.prev')} ›`} variant="ghost" disabled={!stepAyah(ref, -1)} onPress={() => go(-1)} />
        </View>
      </View>

      <Text style={[styles.small, { color: t.textDim }, dir]}>
        {tr(info.source === 'quranpedia' ? 'tafsir.sourceQuranpedia' : info.source === 'quranenc' ? (info.lang === 'ur' ? 'tafsir.sourceSadiUrdu' : 'tafsir.sourceQuranEnc') : 'tafsir.source', { name: info.label[lang], by: info.by[lang] })}
      </Text>
      <Text style={[styles.small, styles.gapTop, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'tafsir.offlinePublic' : 'tafsir.offline')}</Text>
    </Screen>
  );
}

/**
 * The entry, in the tafsir's own language whatever the interface speaks: Urdu
 * in nastaliq, Arabic in Amiri, both right to left; English in the Latin face,
 * left to right. A quotation of the Qur'an inside it is set in Amiri, gold.
 */
function TafsirBlocks({ blocks, lang }: { blocks: Block[]; lang: TrLang }) {
  const t = useTheme();
  const base: TextStyle =
    lang === 'ur'
      ? { ...urduText(16), textAlign: 'right', writingDirection: 'rtl' }
      : lang === 'ar'
        ? { fontFamily: fonts.arabicBold, fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl' }
        : { fontFamily: LATIN, fontSize: font.md, lineHeight: 23, textAlign: 'left', writingDirection: 'ltr' };
  return (
    <View style={styles.blocks}>
      {blocks.map((b, i) => (
        <Text
          key={i}
          selectable
          style={[
            base,
            { color: b.kind === 'h' ? t.gold : t.text },
            b.kind === 'h' && lang === 'en' ? { fontWeight: '700' } : null,
          ]}>
          {b.runs.map((r, j) =>
            r.quran ? (
              <Text key={j} style={{ fontFamily: fonts.arabicBold, color: t.gold }}>
                {r.text}
              </Text>
            ) : (
              r.text
            ),
          )}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingTop: space.sm },
  pill: { alignSelf: 'flex-start', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: font.xs, fontWeight: '700', fontFamily: fonts.mono },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.md, paddingBottom: space.sm },
  small: { fontSize: font.sm },
  gapTop: { marginTop: space.sm },
  body: { paddingVertical: space.md },
  blocks: { gap: space.md },
  nav: { flexDirection: 'row', gap: space.sm, paddingBottom: space.md },
});
