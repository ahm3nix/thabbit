import type { BookHadith } from './hadith';

/**
 * What the tag on a large-book hadith says.
 *
 * The tag sums up; the named verdicts under the text are the record. So it
 * claims the least the verdicts support: scholars who disagree about weakness
 * give "scholars differ", never a winner of ours.
 */
export type GradeTag = 'sahih' | 'hasan' | 'sahihHasan' | 'weak' | 'fabricated' | 'differ';
type Kind = 'sahih' | 'hasan' | 'weak' | 'fabricated';

/** One verdict's kind; null for one that only says whose words they are ("Mauquf") or says nothing ("-"). */
export function gradeKind(grade: string): Kind | null {
  const g = grade.toLowerCase();
  const weak = /daif|munkar|shadh|batil|malool/.test(g);
  if (/mawdu/.test(g)) return 'fabricated';
  // "Shadh, Sahih": the source contradicts itself, so it is not summed up.
  if (weak) return /sahih|hasan/.test(g) ? null : 'weak';
  if (/sahih/.test(g)) return 'sahih';
  if (/hasan/.test(g)) return 'hasan';
  return null;
}

/**
 * Names whose lines mostly repeat al-Albani's.
 *
 * They are known as editors and numberers of these books, and what stands under
 * their names repeats al-Albani's verdict word for word in about 95% of hadith
 * (measured 2026-12-24). Shown each time, one opinion would look like two; so a
 * line is shown only where it is not that repeat, and no disagreement is lost.
 */
const REPEATERS = new Set([
  'Muhammad Muhyi Al-Din Abdul Hamid',
  'Ahmad Muhammad Shakir',
  'Abu Ghuddah',
  'Muhammad Fouad Abd al-Baqi',
]);

type Grades = BookHadith['grades'];

/** The gradings worth showing: all but the lines that repeat al-Albani's word for word. */
export function shownGrades(grades: Grades): Grades {
  const albani = grades.find(([who]) => who === 'Al-Albani')?.[1];
  return grades.filter(([who, grade]) => !REPEATERS.has(who) || grade !== albani);
}

const sideOf = (k: Kind | null) => (k === null ? null : k === 'sahih' || k === 'hasan' ? 'sound' : 'weak');

/**
 * The gradings the tag sums up. One of those names counts where al-Albani gives no
 * verdict, or where it says sound against his weak or the other way: the tag must not
 * say "Weak" over a line that says "Sahih". A mere difference of wording is only shown.
 */
function counted(grades: Grades): Grades {
  const albani = sideOf(gradeKind(grades.find(([who]) => who === 'Al-Albani')?.[1] ?? ''));
  return grades.filter(([who, grade]) => !REPEATERS.has(who) || sideOf(gradeKind(grade)) !== albani);
}

/**
 * Bukhari and Muslim carry no gradings in the source: the books are themselves
 * the claim. Muslim's introduction (chapter 0) is outside his Sahih's
 * conditions, so it gets none.
 */
export function sahihBook(h: Pick<BookHadith, 'book' | 'ch'>): 'bukhari' | 'muslim' | null {
  if (h.book === 'bukhari') return 'bukhari';
  return h.book === 'muslim' && h.ch !== 0 ? 'muslim' : null;
}

export function gradeTag(h: Pick<BookHadith, 'book' | 'ch' | 'grades'>): GradeTag | null {
  if (sahihBook(h)) return 'sahih';
  const kinds = new Set<Kind>();
  for (const [, grade] of counted(h.grades)) {
    const k = gradeKind(grade);
    if (k) kinds.add(k);
  }
  if (!kinds.size) return null;
  const sound = kinds.has('sahih') || kinds.has('hasan');
  const weak = kinds.has('weak') || kinds.has('fabricated');
  if (sound && weak) return 'differ';
  // Fabricated only where nobody says merely "weak": weak is what they agree on.
  if (weak) return kinds.has('weak') ? 'weak' : 'fabricated';
  if (kinds.size === 2) return 'sahihHasan';
  return kinds.has('sahih') ? 'sahih' : 'hasan';
}

type Pair = { ar: string; ur: string };

const GRADERS: Record<string, Pair> = {
  'Al-Albani': { ar: 'الألباني', ur: 'البانی' },
  'Muhammad Muhyi Al-Din Abdul Hamid': { ar: 'محمد محيي الدين عبد الحميد', ur: 'محمد محیی الدین عبدالحمید' },
  'Shuaib Al Arnaut': { ar: 'شعيب الأرنؤوط', ur: 'شعیب الارناؤوط' },
  'Zubair Ali Zai': { ar: 'زبير علي زئي', ur: 'زبیر علی زئی' },
  'Ahmad Muhammad Shakir': { ar: 'أحمد محمد شاكر', ur: 'احمد محمد شاکر' },
  'Bashar Awad Maarouf': { ar: 'بشار عواد معروف', ur: 'بشار عواد معروف' },
  'Abu Ghuddah': { ar: 'أبو غدة', ur: 'ابو غدہ' },
  'Muhammad Fouad Abd al-Baqi': { ar: 'محمد فؤاد عبد الباقي', ur: 'محمد فؤاد عبدالباقی' },
  'Salim al-Hilali': { ar: 'سليم الهلالي', ur: 'سلیم الہلالی' },
};

/** Longest phrases first: "Sahih Isnaad" is one term, not two words. */
const TERMS: [RegExp, string, string][] = [
  [/Bukhari And Muslim/g, 'البخاري ومسلم', 'بخاری و مسلم'],
  [/Sahih Bukhari/g, 'صحيح البخاري', 'صحیح بخاری'],
  [/Sahih Muslim/g, 'صحيح مسلم', 'صحیح مسلم'],
  [/Agreed Upon/g, 'متفق عليه', 'متفق علیہ'],
  [/Hasan Sahih Isnaad/g, 'حسن صحيح الإسناد', 'حسن صحیح الاسناد'],
  [/Very Daif Isnaad/g, 'ضعيف الإسناد جدًا', 'سند بہت ضعیف'],
  [/Sahih Isnaad/g, 'صحيح الإسناد', 'صحیح الاسناد'],
  [/Hasan Isnaad/g, 'حسن الإسناد', 'حسن الاسناد'],
  [/Daif Isnaad/g, 'ضعيف الإسناد', 'ضعیف الاسناد'],
  [/Isnaad Sahih/g, 'إسناده صحيح', 'سند صحیح'],
  [/Isnaad Hasan/g, 'إسناده حسن', 'سند حسن'],
  [/(Isnaad|Sanad) Daif/g, 'إسناده ضعيف', 'سند ضعیف'],
  [/Isnaad Malool/g, 'إسناده معلول', 'سند معلول'],
  [/Sahih Hadith/g, 'حديث صحيح', 'حدیث صحیح'],
  [/Sahih Matn/g, 'صحيح المتن', 'متن صحیح'],
  [/Very Daif/g, 'ضعيف جدًا', 'بہت ضعیف'],
  [/Lighairihi/g, 'لغيره', 'لغیرہ'],
  [/Sahih/g, 'صحيح', 'صحیح'],
  [/Hasan/g, 'حسن', 'حسن'],
  [/Daif/g, 'ضعيف', 'ضعیف'],
  [/Mau?quf|Muquf/g, 'موقوف', 'موقوف'],
  [/Maqtu/g, 'مقطوع', 'مقطوع'],
  [/Mursal/g, 'مرسل', 'مرسل'],
  [/Mutawatir/g, 'متواتر', 'متواتر'],
  [/Munkar/g, 'منكر', 'منکر'],
  [/Shadh/g, 'شاذ', 'شاذ'],
  [/Batil/g, 'باطل', 'باطل'],
  [/Mawdu/g, 'موضوع', 'موضوع (من گھڑت)'],
  [/Mukhtasar/g, 'مختصرًا', 'مختصراً'],
  [/After/g, 'بعد', 'بعد'],
  [/,/g, '،', '،'],
];

export function graderName(who: string, lang: 'en' | 'ar' | 'ur'): string {
  return lang === 'en' ? who : (GRADERS[who]?.[lang] ?? who);
}

/** A verdict in the interface's language. One with a word not known here stays as the source gives it, whole. */
export function gradeText(grade: string, lang: 'en' | 'ar' | 'ur'): string {
  if (lang === 'en') return grade;
  const out = TERMS.reduce((s, [re, ar, ur]) => s.replace(re, lang === 'ar' ? ar : ur), grade);
  return /[A-Za-z]/.test(out) ? grade : out;
}
