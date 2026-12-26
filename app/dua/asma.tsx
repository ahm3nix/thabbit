import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { putSetting, useSettings } from '@/db/settings';
import { asmaLastLine, asmaMetaKey, isReadPart, latestRead, type ReadPart } from '@/lib/asmaParts';
import { ISM, type Grade, type IsmPart, type Tri } from '@/lib/duaContent';
import { hapticSelect } from '@/lib/haptics';
import type { Lang } from '@/lib/i18n';
import { formatLastRead } from '@/lib/lastRead';
import { parseMeta } from '@/lib/readThrough';
import { useLang, useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, fonts, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import {
  GradePill,
  itemLabel,
  PARTS,
  partCount,
  partLabel,
  ShowCtx,
  TRANSLIT_KEY,
  useAsmaShow,
} from '@/ui/asma';
import { AsmaReader } from '@/ui/asmaReader';
import { ArabicBlock, localRef, pick, RichText } from '@/ui/dua';
import { TranslationChips } from '@/ui/TranslationChips';
import { Card, Chip, Label, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * Asma ul Husna — the Ism al-A'zam reference, in seven parts behind a row of
 * chips so that each is a screen's worth rather than one very long page.
 *
 * Carried word for word from the source page, including its grades: every
 * entry says how strong its evidence is, so nothing rests on the page itself.
 * A meaning is shown in English and Urdu only — in Arabic it would repeat the
 * du'a above it.
 *
 * **Several at once, since 2026-10-03** ("there is no multi translation for
 * Asma ul Husna"). English, Urdu and the transliteration are three chips that
 * can be on together; English and Urdu are the same switches as the Qur'an
 * translation. The transliteration is this screen's own switch, on by default
 * in English. The cards themselves live in `src/ui/asma.tsx`, shared with the
 * one-by-one reader.
 *
 * **2026-10-21:** "read one by one" stood at the top of every part and again
 * inside The 99 — it is now in The 99 only, and every other part (sources
 * aside) has its own reader and its own last-read line. The top of the page
 * says what was read last; the counts in the hero are counted, not typed, and
 * each opens its part.
 *
 * **2026-10-22:** "I want to read only one by one", then "I don't [want]
 * the list" — every part is the one-by-one reader (`src/ui/asmaReader.tsx`)
 * under these same chips, and there is no list view. What the source says
 * around a part's items (the 99's cross-reference table, the notes under the
 * disjointed letters, the closing of the supplications) follows the cards, so
 * none of it is lost. Sources stays a table: it is references, not recitation.
 */

const XREF = ISM.xref as [string, Tri | number, number][];
const SOURCES = ISM.sources as [string | Tri, Tri, Grade, number][];
const STATS = ISM.stats as [string, Tri][];
/** The part each hero tile counts, in the order the source lists them. */
const STAT_PARTS: ReadPart[] = ['duas', 'verses', 'reported', 'loh', 'ninety'];

export default function AsmaScreen() {
  const t = useTheme();
  const lang = useLang();
  const settings = useSettings();
  // A part left half-read opens again where it was, not on the first part —
  // "I read half, when opened again it all got reset" (2026-10-24).
  const [part, setPart] = useState<IsmPart>(() => {
    const latest = latestRead((k) => settings.get(k));
    return latest && latest.meta.done > 0 && latest.meta.done < latest.meta.total ? latest.part : 'duas';
  });
  const show = useAsmaShow();

  const top = (
    <>
      <LastReadRow onOpen={setPart} />
      {part === 'duas' ? <Hero lang={lang} onPick={setPart} /> : null}
      <View style={styles.chips}>
        {PARTS.map(([k, label]) => (
          <Chip key={k} label={pick(label, lang)} selected={k === part} color={t.gold} onPress={() => setPart(k)} />
        ))}
      </View>
      <View style={styles.chips}>
        <Ionicons name="language-outline" size={20} color={t.leaf} style={styles.chipIcon} />
        <TranslationChips />
      </View>
      <View style={styles.chips}>
        <Chip
          label={pick(ISM.translit, lang)}
          selected={show.tl}
          onPress={() => {
            hapticSelect();
            void putSetting(TRANSLIT_KEY, show.tl ? 'off' : 'on');
          }}
        />
      </View>
    </>
  );

  if (isReadPart(part)) {
    return (
      <AsmaReader
        key={part}
        part={part}
        header={
          <>
            {top}
            <PartIntro part={part} lang={lang} />
          </>
        }
        footer={<PartNotes part={part} lang={lang} />}
      />
    );
  }

  return (
    <Screen>
      {top}
      <ShowCtx.Provider value={show}>
        <View style={styles.body}>
          <Sources lang={lang} />
        </View>
      </ShowCtx.Provider>
    </Screen>
  );
}

/** A part's own introduction, word for word from the source, above its reader. */
function PartIntro({ part, lang }: { part: ReadPart; lang: Lang }) {
  const intro = {
    duas: ISM.duasIntro,
    verses: ISM.versesIntro,
    more: ISM.moreIntro,
    reported: ISM.reportedIntro,
    loh: ISM.lohIntro,
    ninety: ISM.ninetyIntro,
  }[part];
  return (
    <View style={styles.body}>
      <RichText dim>{pick(intro, lang)}</RichText>
      {part === 'ninety' ? <RichText dim size={font.sm}>{pick(ISM.goldNote, lang)}</RichText> : null}
    </View>
  );
}

/** "Last read" for one part, or null if it has not been read. */
function useLastLine(part: ReadPart): string | null {
  const tr = useT();
  const lang = useLang();
  const wording = useWording();
  const settings = useSettings();
  const meta = parseMeta(settings.get(asmaMetaKey(part)));
  if (!meta) return null;
  const when = formatLastRead(meta.at, wording) ?? '';
  const item = meta.stoppedAt ? itemLabel(part, Number(meta.stoppedAt), lang) : '';
  return asmaLastLine(meta, when, item, tr);
}

/** At the top: whichever part was read last, and a way straight back to it. */
function LastReadRow({ onOpen }: { onOpen: (part: ReadPart) => void }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const settings = useSettings();
  const latest = latestRead((k) => settings.get(k));
  const line = useLastLine(latest?.part ?? 'ninety');
  if (!latest || !line) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        hapticSelect();
        onOpen(latest.part);
      }}
      style={({ pressed }) => [styles.lastRow, { ...panel(t), borderColor: t.goldDeep }, pressed && { opacity: 0.7 }]}>
      <Ionicons name="bookmark-outline" size={18} color={t.gold} />
      <View style={styles.flex}>
        <Text style={[styles.lastPart, { color: t.gold }, dir]}>
          {`${tr('asma.lastRead')} · ${partLabel(latest.part, lang)}`}
        </Text>
        <Text style={[styles.small, { color: t.textDim }, dir]}>{line}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

function Hero({ lang, onPick }: { lang: Lang; onPick: (part: IsmPart) => void }) {
  const t = useTheme();
  return (
    <View style={styles.hero}>
      <ArabicBlock size={40} center>
        الأسماء الحسنى
      </ArabicBlock>
      <View style={styles.center}>
        <Label>{pick(ISM.sub, lang)}</Label>
      </View>
      <RichText dim>{pick(ISM.intro, lang)}</RichText>
      <View style={styles.stats}>
        {STATS.map(([, label], i) => {
          const part = STAT_PARTS[i];
          return (
            <Pressable
              key={part}
              accessibilityRole="button"
              onPress={() => {
                hapticSelect();
                onPick(part);
              }}
              style={({ pressed }) => [styles.stat, panel(t), pressed && { opacity: 0.7 }]}>
              {/* Counted from what the page holds, so the tile cannot disagree with the part it opens. */}
              <Text style={[styles.statNum, { color: t.text }]}>{partCount(part)}</Text>
              <Text style={[styles.statLabel, { color: t.textDim }]}>{pick(label, lang)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** What the source prints after a part's items, kept under the cards. */
function PartNotes({ part, lang }: { part: ReadPart; lang: Lang }) {
  const t = useTheme();
  if (part === 'more') {
    return (
      <Card>
        <RichText>{pick(ISM.signature, lang)}</RichText>
      </Card>
    );
  }
  if (part === 'loh') {
    return (
      <>
        <Card>
          <ArabicBlock size={22} center>
            ا · ل · م · ص · ر · ك · ه · ي · ع · ط · س · ح · ق · ن
          </ArabicBlock>
          <Text style={[styles.small, styles.centerText, { color: t.textDim }]}>{pick(ISM.fourteen, lang)}</Text>
        </Card>
        <Card>
          <RichText>{pick(ISM.status, lang)}</RichText>
        </Card>
      </>
    );
  }
  if (part !== 'ninety') return null;
  return (
    <>
      <SectionHeader>{pick(ISM.xrefHead, lang)}</SectionHeader>
      <RichText dim size={font.sm}>{pick(ISM.xrefSub, lang)}</RichText>
      <Card>
        {XREF.map(([ar, note, missing], i) => (
          <View key={ar} style={[styles.xref, i > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <Text style={{ fontFamily: fonts.arabicBold, color: t.gold, fontSize: 19, lineHeight: 30 }}>{ar}</Text>
            <Text style={[styles.small, { color: missing ? t.ember : t.textDim }]}>
              {typeof note === 'number' ? pick(ISM.numLabel, lang).replace('{n}', String(note)) : pick(note, lang)}
            </Text>
          </View>
        ))}
      </Card>
      <RichText dim size={font.sm}>{pick(ISM.gap, lang)}</RichText>
    </>
  );
}

function Sources({ lang }: { lang: Lang }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <>
      <RichText dim>{pick(ISM.sourcesIntro, lang)}</RichText>
      <Card>
        {SOURCES.map(([ref, what, grade, level], i) => (
          <View key={i} style={[styles.srow, i > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <View style={styles.flex}>
              <Text style={[styles.what, { color: t.text }, dir]}>
                {typeof ref === 'string' ? localRef(ref, lang) : pick(ref, lang)}
              </Text>
              <RichText dim size={font.sm}>{pick(what, lang)}</RichText>
            </View>
            <GradePill grade={grade} level={level} />
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    marginTop: space.sm,
  },
  lastPart: { fontSize: font.sm, fontWeight: '700' },
  center: { alignItems: 'center' },
  centerText: { textAlign: 'center' },
  hero: { gap: space.md, paddingTop: space.md, paddingBottom: space.md },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '28%', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
  statNum: { fontSize: font.lg, fontWeight: '700' },
  statLabel: { fontSize: font.xs, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.sm },
  body: { gap: space.md, paddingTop: space.md },
  mono: { fontFamily: fonts.mono, fontSize: font.xs },
  small: { fontSize: font.sm },
  chipIcon: { alignSelf: 'center' },
  xref: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: space.md },
  srow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  what: { fontSize: font.sm, fontWeight: '600' },
});
