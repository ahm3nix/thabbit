import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { surahEntry } from '@/lib/mushafNav';
import {
  parseTranslation,
  TRANSLATION_KEY,
  translationsOnly,
} from '@/lib/translation';
import { wordLangs, WORDS_KEY } from '@/lib/words';
import { HAS_WORDS } from '@/quran/words';
import { ayahText, stepAyah, type AyahRef } from '@/quran/text';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, lineFor, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark, TafsirLink, TranslationLines } from '@/ui/dua';
import { favKey } from '@/lib/favourites';
import { FavouriteFolders, FavouriteStar } from '@/ui/FavouriteRow';
import { TranslationChips } from '@/ui/TranslationChips';
import { WordByWord } from '@/ui/WordByWord';


/**
 * One ayah and its translation, over the page — what a long press or a double
 * tap on the mushaf opens.
 *
 * The translations shown are the reader's own choice (Settings → Translation,
 * or the chips here and in the panel: one setting behind all three). The ayah
 * under the finger is worked out from the page, and along a line that is an
 * estimate — so the arrows step to the ayah either side, for when it lands one
 * off.
 */
export function AyahPopup({
  ayah,
  onChange,
  onClose,
}: {
  ayah: AyahRef | null;
  onChange: (next: AyahRef) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const settings = useSettings();
  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
  const langs = translationsOnly(picked, lang);
  const byWord = HAS_WORDS && settings.get(WORDS_KEY) === '1';

  /*
   * The keyboard's height, so the card can stand on top of it.
   *
   * The card is pinned to the bottom of a Modal, and Android does not resize a
   * Modal for the keyboard: typing a category name put the field, and the card
   * around it, behind the keys. Reported on device — *"when i write favourite
   * ayah the text doesnt the card comes in background"*.
   */
  const [keyboard, setKeyboard] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboard(e.endCoordinates.height);
      // The name field is at the foot of the card; bring it into view.
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const text = ayah ? ayahText(ayah) : undefined;
  const name = ayah ? surahEntry(ayah.surah) : undefined;
  const prev = ayah ? stepAyah(ayah, -1) : undefined;
  const next = ayah ? stepAyah(ayah, 1) : undefined;

  return (
    <Modal visible={ayah !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.close')}
        style={styles.backdrop}
        onPress={onClose}
      />
      {ayah ? (
        <View
          style={[
            styles.card,
            { backgroundColor: t.bar, borderColor: t.goldDeep },
            keyboard > 0 && { bottom: keyboard + space.sm, maxHeight: windowHeight - keyboard - space.xl },
          ]}>
          <View style={styles.head}>
            {/* The mushaf's direction, not the interface's: the ayah after this
                one is to the left, as the next page is. Reported on device,
                2026-10-16 — "from forward left side it doesn't go forward". */}
            <Step icon="chevron-back" a11y={tr('tafsir.next')} disabled={!next} onPress={() => next && onChange(next)} />
            <View style={styles.titleBox}>
              <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>
                {lang === 'en' ? (name?.name ?? '') : (name?.nameAr ?? '')}
              </Text>
              <Text style={[styles.ref, { color: t.gold }]}>{`${ayah.surah}:${ayah.ayah}`}</Text>
            </View>
            <Step icon="chevron-forward" a11y={tr('tafsir.prev')} disabled={!prev} onPress={() => prev && onChange(prev)} />
            <FavouriteStar ayah={ayah} />
            <Pressable accessibilityRole="button" accessibilityLabel={tr('common.close')} hitSlop={8} onPress={onClose}>
              <Ionicons name="close" size={22} color={t.textDim} />
            </Pressable>
          </View>
          <View style={styles.chips}>
            {/* Never the last translation: the ayah is already here. */}
            <TranslationChips needsOne withWords onLeave={onClose} />
          </View>
          <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {text && byWord ? (
              <>
                <WordByWord ayah={ayah} langs={wordLangs(langs, lang)} />
                {IS_PUBLIC_EDITION ? (
                  <Text style={[styles.wordsNote, { color: t.textDim, lineHeight: lineFor(lang, font.xs) }, dir]}>
                    {tr('quran.wordsSourcePublic')}
                  </Text>
                ) : null}
              </>
            ) : text ? (
              <ArabicBlock size={text.ar.length < 120 ? 24 : 21}>
                {text.ar}
                <AyahMark n={ayah.ayah} />
              </ArabicBlock>
            ) : null}
            <TranslationLines ayah={ayah} langs={langs} />
            <View style={styles.linkRow}>
              <TafsirLink ayah={ayah} onOpen={onClose} />
            </View>
            <FavouriteFolders starKey={favKey(ayah)} onOpenAll={onClose} />
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

function Step({
  icon,
  a11y,
  disabled,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  a11y: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      style={({ pressed }) => [styles.step, { borderColor: t.line, opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={18} color={t.gold} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  card: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.xl,
    maxHeight: '72%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingTop: space.md,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  titleBox: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { fontSize: font.md, fontWeight: '700' },
  ref: { fontFamily: fonts.mono, fontSize: font.xs, fontWeight: '700' },
  step: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, padding: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.md },
  body: { padding: space.md, gap: space.sm },
  wordsNote: { fontSize: font.xs },
  linkRow: { paddingTop: space.xs, alignItems: 'flex-start' },
});
