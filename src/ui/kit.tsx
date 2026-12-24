import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Switch, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/ui/AppText';
import { readableInkOn } from '@/lib/contrast';
import { isArabicText } from '@/lib/script';
import { useT, useTextDir } from '@/state/langPrefs';
import { display, font, fonts, palette, panel, picked, radius, space, useTheme, type Theme } from '@/theme';

import { Rosette } from './Rosette';

/**
 * Shared vocabulary for every screen.
 *
 * The visual idea is an **instrument**: hairlines at exact weights, Arabic set
 * in Amiri and carrying the display weight, Latin names demoted to small
 * tracked-out labels, and numbers given room to be the loudest thing on screen.
 *
 * One ornament, used twice. `SectionHeader` breaks its rule with a hizb rosette
 * — the mark that already lives in a mushaf's margins — standing in for the
 * illuminated band above a surah heading; and `TallyRule` ends in the same
 * rosette, filled solid when the work is finished. Everything else stays plain
 * so that those two read.
 */

/**
 * Small tracked-out label. Used for Latin names, field labels and eyebrows.
 *
 * The tracking and uppercasing come from `display.eyebrow` and are wrong for
 * Arabic — Arabic has no case to raise, and letter-spacing an Arabic word pulls
 * apart the joins that make it legible. `eyebrowFor` below strips both when the
 * interface is in Arabic, which is why every label in the app goes through here.
 */
export function Label({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Text style={[styles.label, eyebrowFor(dir), { color: tone ?? t.textDim }, dir]}>
      {children}
    </Text>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const t = useTheme();
  const dir = useTextDir();
  return <Text style={[styles.title, { color: t.text }, dir]}>{children}</Text>;
}

export function Body({ children, dim }: { children: ReactNode; dim?: boolean }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Text style={[styles.body, { color: dim ? t.textDim : t.text }, dir]}>{children}</Text>
  );
}

/**
 * An eyebrow's Latin mannerisms, dropped in Arabic.
 *
 * `textTransform: 'uppercase'` is a no-op on Arabic letters but still applies to
 * any Latin word beside them, which is how you end up with "SABAQ" inside an
 * Arabic sentence. The letter-spacing is the damaging half: Naskh joins its
 * letters, and spacing them out breaks the join.
 */
function eyebrowFor(dir: { writingDirection: 'rtl' | 'ltr' }) {
  // `'none'`, not `undefined`: RN flattens a style array by assigning every own
  // key, so an explicit undefined and a missing key are not the same thing, and
  // only one of them reliably beats the `uppercase` underneath.
  return dir.writingDirection === 'rtl'
    ? {
        textTransform: 'none' as const,
        letterSpacing: 0,
        fontFamily: fonts.arabic,
        fontSize: font.sm,
      }
    : null;
}

/** Arabic display text, right-aligned and set larger than its Latin label. */
export function Arabic({ children, size = font.xl, color }: { children: ReactNode; size?: number; color?: string }) {
  const t = useTheme();
  return (
    <Text style={[styles.arabic, { color: color ?? t.text, fontSize: size }]} numberOfLines={1}>
      {children}
    </Text>
  );
}

/**
 * How to set a name the user typed themselves.
 *
 * A category has one name and it is written in whichever script its owner
 * thinks in, so nothing can be laid out until the text has been looked at.
 * Arabic goes into Amiri, at a larger size because Amiri's x-height runs small
 * against the UI face, and without the uppercasing and letter-spacing a Latin
 * eyebrow gets — neither means anything in an Arabic name and both damage it.
 *
 * Returns a style rather than a component because these names appear inside
 * chips, cards, list rows and pills that each own their own layout; a component
 * would have to be given all of it back.
 */
export function nameStyle(name: string, size: number = font.sm) {
  return isArabicText(name)
    ? { fontFamily: fonts.arabic, fontSize: size * 1.25, letterSpacing: 0 }
    : null;
}

/**
 * A category's own name, set in whichever script it was written in.
 *
 * The Latin form keeps the tracked-out eyebrow that names everywhere else in the
 * app use; the Arabic form is set in Amiri and left alone.
 */
export function Name({ children, tone, size = font.sm }: { children: string; tone?: string; size?: number }) {
  const t = useTheme();
  const arabic = isArabicText(children);
  return (
    <Text
      numberOfLines={1}
      style={[
        arabic ? styles.body : styles.label,
        { color: tone ?? t.textDim, fontSize: size },
        nameStyle(children, size),
        // Arabic reads right to left, but a name sitting in a left-aligned row
        // must still start at that edge — `writingDirection` gets the glyph order
        // right without moving the block.
        arabic ? { writingDirection: 'rtl' as const } : null,
      ]}>
      {children}
    </Text>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[styles.card, panel(t), { boxShadow: t.shadow }, style]}>
      {children}
    </View>
  );
}

/**
 * A gold eyebrow, a hairline to the edge, and a rosette sitting in the break.
 *
 * This is the illuminated cartouche above a surah heading, reduced to one line
 * and one mark. Gold because a section heading is part of the frame around the
 * Qur'an rather than part of the user's own work — the rule the whole palette
 * follows.
 */
export function SectionHeader({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const t = useTheme();
  const dir = useTextDir();
  if (t.dark) {
    // Night's headings are plain words: no rule, no rosette.
    return (
      <View style={styles.sectionHeader}>
        <Text style={[styles.glassHeading, eyebrowFor(dir) && styles.glassHeadingArabic, { color: t.text }, dir]}>
          {children}
        </Text>
        {action}
      </View>
    );
  }
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.label, eyebrowFor(dir), { color: t.gold }, dir]}>{children}</Text>
      <View style={[styles.rule, { backgroundColor: t.line }]} />
      <Rosette size={9} color={t.goldDeep} />
      <View style={[styles.rule, { backgroundColor: t.line }]} />
      {action}
    </View>
  );
}

/**
 * A hairline that inks in as far as the work got, ending in a rosette that fills
 * solid when it is finished.
 *
 * The rosette is doing a job, not decorating: a bar at 97% and a bar at 100% are
 * hard to tell apart at a glance, and "done" is exactly the state worth being
 * unmistakable.
 */
export function TallyRule({
  progress,
  color,
  height = 3,
}: {
  progress: number;
  color: string;
  height?: number;
}) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, progress));
  const done = pct >= 1;
  const thick = t.dark ? Math.max(height, 5) : height;
  return (
    <View style={styles.tallyRow}>
      <View
        style={[styles.tallyTrack, { backgroundColor: t.line, height: thick, borderRadius: thick }]}>
        <View
          style={{
            width: `${pct * 100}%`,
            height: thick,
            backgroundColor: color,
            borderRadius: thick,
          }}
        />
      </View>
      {t.dark && !done ? null : <Rosette size={10} color={done ? color : t.line} filled={done} />}
    </View>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', icon, disabled }: ButtonProps) {
  const t = useTheme();
  const look = buttonLook(t, variant, disabled);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        t.dark && styles.pillButton,
        look.container,
        pressed && !disabled && styles.pressed,
      ]}>
      {icon ? <Ionicons name={icon} size={16} color={look.text.color} /> : null}
      <Text style={[styles.buttonLabel, look.text]}>{label}</Text>
    </Pressable>
  );
}

/** A hex colour mixed toward white by `amount` (0–1), for the top of a lit gradient. */
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => {
    const v = (n >> shift) & 255;
    return Math.round(v + (255 - v) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

function buttonLook(t: Theme, variant: NonNullable<ButtonProps['variant']>, disabled?: boolean) {
  const dim = disabled ? 0.45 : 1;
  if (variant === 'primary' && t.dark) {
    return {
      container: { backgroundColor: t.leaf, borderColor: t.leaf, opacity: dim },
      text: { color: t.onLeaf },
    };
  }
  if (variant === 'primary') {
    return {
      container: {
        backgroundColor: t.leaf,
        borderColor: t.leaf,
        opacity: dim,
        // Lit from above, with a green halo: the one button on a screen that
        // is the thing to press. Off when disabled, so it cannot look pressable.
        experimental_backgroundImage: `linear-gradient(180deg, ${lighten(t.leaf, 0.18)} 0%, ${t.leaf} 100%)`,
        boxShadow: disabled ? undefined : `0px 6px 16px ${t.glowLeaf}`,
      },
      text: { color: t.onLeaf },
    };
  }
  if (variant === 'danger') {
    return {
      container: { backgroundColor: 'transparent', borderColor: t.ember, opacity: dim },
      text: { color: t.ember },
    };
  }
  return {
    container: {
      backgroundColor: t.dark ? 'rgba(255,255,255,0.06)' : 'transparent',
      borderColor: t.dark ? 'rgba(255,255,255,0.15)' : t.line,
      opacity: dim,
    },
    text: { color: t.text },
  };
}

/** Tappable pill. Used for category chips, ratings and the vision switch. */
export function Chip({
  label,
  selected,
  onPress,
  color,
  icon,
  a11y,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  color?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /**
   * Spoken instead of the label, for a chip whose word only means something
   * beside the others in its row — "Read" and "Strength" over the mushaf grid
   * say what they are switching between only if you can see both at once.
   */
  a11y?: string;
}) {
  const t = useTheme();
  const accent = color ?? t.leaf;
  /**
   * The label is written in whichever ink can be read on *this* fill, rather
   * than always in the theme's `onLeaf`.
   *
   * A selected chip is painted in a category's own colour, and that colour is
   * stored per category — so the palette cannot be re-picked to make one fixed
   * ink work. White on the amber swatch is 2.75:1, and eight of the twelve are
   * under 4.5:1 the same way; the ink has to follow the fill. See
   * `readableInkOn`.
   */
  const on = picked(t, accent, readableInkOn(accent, palette.ink, '#FFFFFF'));
  const onAccent = on.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? on.fill : 'transparent',
          borderColor: selected ? on.border : t.dark ? 'rgba(255,255,255,0.18)' : t.line,
        },
        pressed && styles.pressed,
      ]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? onAccent : accent} /> : null}
      {/* A chip commonly carries a category's name, and a category is named by
          the user in the script they think in — so the label has to be able to
          arrive in Arabic and be set properly when it does. */}
      <Text
        style={[
          styles.chipLabel,
          { color: selected ? onAccent : t.text },
          nameStyle(label, font.sm),
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  align,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'number-pad';
  align?: 'left' | 'right';
  maxLength?: number;
}) {
  const t = useTheme();
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.textDim}
        keyboardType={keyboardType}
        maxLength={maxLength}
        style={[
          styles.input,
          {
            color: t.text,
            borderColor: t.line,
            backgroundColor: t.bg,
            textAlign: align === 'right' ? 'right' : 'left',
          },
        ]}
      />
    </View>
  );
}

/** Labelled switch with room for the reason it exists. */
export function SwitchRow({
  label,
  hint,
  value,
  onValueChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={[styles.body, { color: t.text }, dir]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: t.textDim }, dir]}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: t.line, true: t.leaf }}
        thumbColor={t.dark ? t.text : t.surface}
      />
    </View>
  );
}

/**
 * Numeric stepper for small counts like a daily page target.
 *
 * `step` is for ranges too long to thumb through one at a time — minutes,
 * mainly. It **snaps** rather than adding: a time already sitting on 37 goes to
 * 40 and then 45, not 42, so a value arrived at some other way is tidied by the
 * first tap instead of being carried along off the grid forever.
 */
export function Stepper({
  label,
  hint,
  value,
  onChange,
  min = 0,
  max = 604,
  step = 1,
  wrap = false,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /**
   * Go round like a clock: + at the top comes back to the bottom. Added
   * 2026-11-23 — the hour stopped at 12, so 12:55 AM could never be moved up to
   * 1, 2 or 3 AM ("why can't I make Tahajjud 4 AM?").
   */
  wrap?: boolean;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  /**
   * One press, one step — snapped to the step's own grid so a value that
   * arrived off it (an older target, a restored backup) lands back on it rather
   * than carrying its remainder forever.
   *
   * The snapping is done in whole steps and divided back, because floating
   * point cannot hold 0.5 + 0.1 and a half-page target that drifts to
   * 2.9999999999999996 would print exactly that.
   */
  const bump = (d: number) => {
    const stepped = Math.round(value / step + d) * step;
    const next = Math.round(stepped / step) * step;
    if (wrap && next > max) return onChange(min);
    if (wrap && next < min) return onChange(max);
    onChange(Math.max(min, Math.min(max, Number(next.toFixed(4)))));
  };
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={[styles.body, { color: t.text }, dir]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: t.textDim }, dir]}>{hint}</Text> : null}
      </View>
      <View style={styles.stepper}>
        <IconButton icon="remove" label={tr('kit.decrease', { label })} onPress={() => bump(-1)} disabled={!wrap && value <= min} />
        {/* A fraction is written out; a whole number never grows a ".0". */}
        <Text style={[styles.stepperValue, { color: t.text }]}>
          {Number.isInteger(value) ? value : Number(value.toFixed(2))}
        </Text>
        <IconButton icon="add" label={tr('kit.increase', { label })} onPress={() => bump(1)} disabled={!wrap && value >= max} />
      </View>
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconButton,
        t.dark && styles.roundButton,
        { borderColor: t.line, opacity: disabled ? 0.3 : 1 },
        pressed && !disabled && styles.pressed,
      ]}>
      <Ionicons name={icon} size={18} color={color ?? t.text} />
    </Pressable>
  );
}

/** Invitation to act, for a list with nothing in it yet. */
export function Empty({ children }: { children: ReactNode }) {
  const t = useTheme();
  const dir = useTextDir();
  return <Text style={[styles.empty, { color: t.textDim }, dir]}>{children}</Text>;
}

/**
 * A digit pad with its own readout, for numbers typed inside a bottom sheet.
 *
 * Deliberately not a `TextInput`. The system number pad slides up over a form
 * sheet and hides the field, and making the sheet dodge the keyboard makes it
 * jump around instead — both were seen on device. A page or ayah number is at
 * most three digits, so it does not need a keyboard, and big buttons are easier
 * to hit than a text field anyway.
 *
 * Leading zeros are stripped as you type, so the value is always a clean number.
 */
export function NumberPad({
  value,
  onChange,
  maxDigits = 3,
  placeholder,
  decimal = false,
}: {
  value: string;
  onChange: (next: string) => void;
  maxDigits?: number;
  placeholder?: string;
  /**
   * Whether a point may be typed.
   *
   * Off everywhere a page or an ayah is being named, because there is no such
   * page. On for a *rate* — a daily target is allowed to be a page and a half,
   * and asking for one used to mean tapping a stepper in halves and giving up.
   */
  decimal?: boolean;
}) {
  const t = useTheme();
  const tr = useT();
  // Counted in digits, so the point never costs the user a figure.
  const digits = value.replace(/[^0-9]/g, '').length;
  const full = digits >= maxDigits;
  const hint = placeholder ?? tr('kit.enterNumber');

  const press = (d: string) => {
    if (d === '.') {
      // One point, and a leading one is written out: ".5" is a number people
      // type and "0.5" is the one that survives being read back.
      if (value.includes('.')) return;
      onChange(value === '' ? '0.' : `${value}.`);
      return;
    }
    if (full) return;
    const next = value + d;
    // Leading zeros are dropped, but not the one in "0.5" — the point is what
    // makes it a value rather than a stray keypress.
    onChange(next.includes('.') ? next : next.replace(/^0+(?=\d)/, ''));
  };

  // Padded to whole rows of five so a partial last row does not stretch its
  // keys across the width. The grid is `flexGrow`, and one key alone in a row
  // becomes a button the width of the sheet.
  const keys: (string | null)[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  if (decimal) keys.push('.');
  while (keys.length % 5 !== 0) keys.push(null);

  return (
    <>
      <View style={[styles.readout, { borderColor: t.line, backgroundColor: t.surface }]}>
        <Text style={[styles.readoutText, { color: value ? t.text : t.textDim }]}>
          {value || hint}
        </Text>
        {value ? (
          <IconButton
            icon="backspace-outline"
            label={tr('kit.deleteDigit')}
            onPress={() => onChange(value.slice(0, -1))}
          />
        ) : null}
      </View>

      <View style={styles.keypad}>
        {keys.map((d, i) =>
          d === null ? (
            <View key={`gap-${i}`} style={[styles.key, styles.keySpacer]} />
          ) : (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={d === '.' ? tr('kit.decimalPoint') : d}
              disabled={full && d !== '.'}
              onPress={() => press(d)}
              style={({ pressed }) => [
                styles.key,
                { borderColor: t.line, backgroundColor: t.surface },
                pressed && { backgroundColor: t.surfaceAlt },
                full && d !== '.' && styles.keyDisabled,
              ]}>
              <Text style={[styles.keyText, { color: t.text }]}>{d}</Text>
            </Pressable>
          ),
        )}
      </View>
    </>
  );
}

/**
 * A bottom sheet: a dimmed backdrop that closes, and a panel that does not.
 *
 * Pulled out of `NumberField` when a second thing needed the same shape. The
 * panel is deliberately not scrollable — everything put in one is a few
 * controls and a pad, and a sheet you have to scroll is a screen that has not
 * admitted it yet.
 */
export function Sheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const tr = useT();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.close')}
        style={styles.numberBackdrop}
        onPress={onClose}
      />
      <View style={[styles.numberSheet, { backgroundColor: t.bar, borderColor: t.line }]}>
        {children}
      </View>
    </Modal>
  );
}

/**
 * A number, typed on a pad that cannot cover what you are typing.
 *
 * The plain `Field` with `keyboardType="number-pad"` was the bug: the system
 * keypad is roughly half the screen, every number in this app sits in the lower
 * half of a scrolling form, and the field went under the keyboard the instant it
 * took focus. You could not see what you were writing — reported on device, on
 * the category editor's page range.
 *
 * So the readout comes to the number instead. Tapping opens a sheet whose own
 * readout sits **above** the pad, which is the same answer `EntryEditor` and the
 * log sheet already reached, and for the same reason. Three digits do not need a
 * keyboard.
 *
 * The value stays a string so that empty and zero remain different answers —
 * "no range" is not "page 0".
 */
export function NumberField({
  label,
  value,
  onChange,
  placeholder,
  title,
  hint,
  maxDigits = 3,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** Shown greyed when nothing is entered. A hint, never a value. */
  placeholder?: string;
  /** Heading inside the sheet. Falls back to the label. */
  title?: string;
  /** One line under the pad — the range that is allowed, usually. */
  hint?: string;
  maxDigits?: number;
}) {
  const t = useTheme();
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);

  // Reseeded on the way in, so a sheet cancelled halfway leaves nothing behind
  // and reopening shows the value that is actually stored.
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('kit.numberFieldA11y', {
          label,
          value: value ? `, ${value}` : `, ${tr('kit.notSet')}`,
        })}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.input,
          styles.numberField,
          { borderColor: t.line, backgroundColor: t.bg },
          pressed && styles.pressed,
        ]}>
        <Text style={[styles.numberValue, { color: value ? t.text : t.textDim }]} numberOfLines={1}>
          {value || placeholder || '—'}
        </Text>
        <Ionicons name="keypad-outline" size={16} color={t.textDim} />
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)}>
          <Label>{title ?? label}</Label>
          <NumberPad value={draft} onChange={setDraft} maxDigits={maxDigits} placeholder={placeholder} />
          {hint ? <Body dim>{hint}</Body> : null}
          <Button
            label={tr('common.done')}
            icon="checkmark-outline"
            onPress={() => {
              onChange(draft);
              setOpen(false);
            }}
          />
          {/* Clearing is a real answer, not a cancel: an optional range is left
              blank far more often than it is filled in wrong. */}
          <Button
            label={tr('kit.clear')}
            variant="ghost"
            onPress={() => {
              onChange('');
              setOpen(false);
            }}
          />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: font.xs, ...display.eyebrow },
  title: { fontSize: font.xl, ...display.figure },
  body: { fontSize: font.md, lineHeight: font.md + 7 },
  hint: { fontSize: font.xs, marginTop: 2, lineHeight: font.sm + 3 },
  /**
   * Amiri, and no synthetic weight. Faking bold on a Naskh face smears the
   * joins between letters, which is exactly the part of the letterform that
   * carries the reading.
   */
  arabic: { fontFamily: fonts.arabic, textAlign: 'right' },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    // 18 rather than 14, with a soft shadow under it: the 2026-10-02 redesign.
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xl,
    marginBottom: space.md,
  },
  glassHeading: { flex: 1, fontSize: 17, fontWeight: '600' },
  glassHeadingArabic: { fontFamily: fonts.arabic, fontSize: 22 },
  pillButton: { borderRadius: radius.pill, borderWidth: 1, minHeight: 44 },
  roundButton: { borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.06)' },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  tallyRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // flex rather than width:100% so the rosette gets its own space at the end
  // instead of overlapping the track.
  tallyTrack: { flex: 1, overflow: 'hidden' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonLabel: { fontSize: font.md, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipLabel: { fontSize: font.sm, fontWeight: '600' },
  field: { gap: space.sm },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: font.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.lg,
  },
  switchText: { flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepperValue: { fontSize: font.lg, fontWeight: '700', minWidth: 34, textAlign: 'center' },
  iconButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  empty: { fontSize: font.sm, lineHeight: font.md + 6, paddingVertical: space.md },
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
  /** Holds a column open in a part-filled row. Nothing to see and nothing to press. */
  keySpacer: { borderColor: 'transparent' },
  keyText: { fontSize: font.lg, fontWeight: '700' },
  // Shares `input` so a tapped number reads as the same kind of thing as a typed
  // name — only the way it is filled in differs.
  numberField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  numberValue: { fontSize: font.md, flexShrink: 1 },
  numberBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#00000088',
  },
  numberSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '92%',
    gap: space.sm,
    padding: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});
