/**
 * The Du'a tab's content: the ruqyah routines from Ruqyah-Routine-corrected.pdf and the
 * Asma ul Husna reference from Ism-al-Azam-v2-standalone.html.
 *
 * Ported from design-preview/dua-preview.html, which is now the mirror of this
 * file rather than the other way round.
 *
 * **Verbatim.** The English of both sources is carried word for word; a rename
 * touched titles only. The Arabic and Urdu renderings of the prose, the 99
 * Urdu meanings and the routines' wording in those languages are additions,
 * and unreviewed like the rest of the app's Urdu.
 *
 * **The Qur'an is not in here.** An item that is Qur'an names its ayahs (`q`)
 * and its text comes from the bundled Tanzil Uthmani text (`src/quran`), so
 * it is the verified text and not a retyping. The du'as — which are hadith,
 * not Qur'an — are here, and were typed for the preview: have a hafiz read them.
 *
 * Markup inside strings, rendered by `RichText`: `**bold**`, `_italic_`, and
 * `⟦…⟧` for Arabic set inside a sentence in any language.
 */

/** A string in each of the app's languages. Some carry only the ones that are shown. */
export type Tri = { en: string; ar?: string; ur?: string };

export type SessionKey = 'morning' | 'evening' | 'sleep' | 'ill';
export const SESSION_KEYS: SessionKey[] = ['morning', 'evening', 'sleep', 'ill'];
/** The three that happen every day, and so clear at midnight and can remind. */
export const DAILY_SESSIONS: SessionKey[] = ['morning', 'evening', 'sleep'];

export type Item = {
  id: string;
  t: Tri;
  /** A du'a's Arabic. Absent for Qur'an, which is `q`. */
  ar?: string;
  /** Qur'an: surah, first ayah, last ayah. */
  q?: [number, number, number];
  note?: Tri;
  /** How many times. */
  n: number;
  /** Counts the text allows, where it names more than one. */
  choices?: number[];
  src: string;
  srcNote?: Tri;
  /** Done once and ticked rather than counted. */
  tick?: boolean;
};

export type Session = {
  name: Tri;
  short?: Tri;
  /** The Arabic word beside the name, shown in English only. */
  tag: string;
  when: Tri;
  /** Minutes, estimated. */
  mins: number;
  icon: 'sunny-outline' | 'partly-sunny-outline' | 'moon-outline' | 'medkit-outline';
  daily: boolean;
  items: Item[];
  summary?: Tri;
  how?: { en: string[]; ar: string[]; ur: string[] };
};

/**
 * Over the children, and over someone struck by the eye: Bukhari 3371's
 * first-person wording, his choice (2026-09-27). Abu Dawud 4737 and Tirmidhi
 * 2060 give the same du'a in the dual; the note says so. No count is
 * narrated, so it is ticked, not counted.
 */
const CHILD_AR = "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّةِ مِنْ كُلِّ شَيْطَانٍ وَهَامَّةٍ وَمِنْ كُلِّ عَيْنٍ لَامَّةٍ";
const CHILD_NOTE: Tri = {
  en: "**Bukhārī 3371** — the words Ibrāhīm used for Ismāʿīl and Isḥāq, as the Prophet ﷺ quoted them over al-Ḥasan and al-Ḥusayn. Abū Dāwūd 4737 (ṣaḥīḥ) and Tirmidhī 2060 give the same duʿā in the dual, ⟦أُعِيذُكُمَا⟧. No count is narrated.",
  ar: "**البخاري 3371** — الكلمات التي كان إبراهيم يعوّذ بها إسماعيل وإسحاق، كما ذكرها النبي ﷺ عند تعويذ الحسن والحسين. ورواه أبو داود 4737 (صحيح) والترمذي 2060 بصيغة المثنى ⟦أُعِيذُكُمَا⟧. ولم يُروَ له عدد.",
  ur: "**بخاری 3371** — وہ کلمات جن سے ابراہیمؑ اسماعیلؑ اور اسحاقؑ کو دم کرتے تھے، جیسا کہ نبی ﷺ نے حسنؓ اور حسینؓ پر پڑھتے ہوئے بیان فرمایا۔ ابو داؤد 4737 (صحیح) اور ترمذی 2060 میں یہی دعا تثنیہ کے صیغے ⟦أُعِيذُكُمَا⟧ کے ساتھ ہے۔ کوئی تعداد منقول نہیں۔"
};

const NO_COUNT: Tri = {
  en: "No count is narrated.",
  ar: "لم يُروَ له عدد.",
  ur: "کوئی تعداد منقول نہیں۔"
};

export const SESSIONS: Record<SessionKey, Session> = {
  morning: {
    name: {
      en: "Morning",
      ar: "الصباح",
      ur: "صبح"
    },
    tag: "صباح",
    when: {
      en: "after Fajr",
      ar: "بعد الفجر",
      ur: "فجر کے بعد"
    },
    mins: 8,
    icon: "sunny-outline",
    daily: true,
    items: [
      {
        id: "ikhlas",
        t: {
          en: "Al-Ikhlāṣ",
          ar: "سورة الإخلاص",
          ur: "سورۂ اخلاص"
        },
        q: [
          112,
          1,
          4
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "falaq",
        t: {
          en: "Al-Falaq",
          ar: "سورة الفلق",
          ur: "سورۂ فلق"
        },
        q: [
          113,
          1,
          5
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "nas",
        t: {
          en: "An-Nās",
          ar: "سورة الناس",
          ur: "سورۂ ناس"
        },
        q: [
          114,
          1,
          6
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "perfect",
        t: {
          en: "The perfect words",
          ar: "الكلمات التامّات",
          ur: "کلماتِ تامّہ"
        },
        ar: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
        note: {
          en: "Wording: Muslim 2708 (no count, no time of day). The ×3 is narrated for the **evening** only — Tirmidhī 3604 (ḥasan).",
          ar: "اللفظ: مسلم 2708 (بلا عدد ولا وقت). والثلاث مرات واردة في **المساء** فقط — الترمذي 3604 (حسن).",
          ur: "الفاظ: مسلم 2708 (نہ کوئی تعداد، نہ کوئی وقت)۔ تین بار صرف **شام** کے لیے منقول ہے — ترمذی 3604 (حسن)۔"
        },
        n: 1,
        tick: true,
        src: "Muslim 2708"
      },
      {
        id: "noharm",
        t: {
          en: "Nothing can harm",
          ar: "لا يضرّ مع اسمه شيء",
          ur: "کوئی چیز نقصان نہیں دے سکتی"
        },
        ar: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ",
        note: {
          en: "Said in the morning, it guards until evening: ⟦وَمَنْ قَالَهَا حِينَ يُصْبِحُ ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُمْسِيَ⟧ — Abū Dāwūd 5088. Tirmidhī 3388 names both times: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧.",
          ar: "تُقال في الصباح فتحفظ إلى المساء: ⟦وَمَنْ قَالَهَا حِينَ يُصْبِحُ ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُمْسِيَ⟧ — أبو داود 5088. وذكر الترمذي 3388 الوقتين: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧.",
          ur: "صبح پڑھنے سے شام تک حفاظت: ⟦وَمَنْ قَالَهَا حِينَ يُصْبِحُ ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُمْسِيَ⟧ — ابو داود 5088۔ ترمذی 3388 میں دونوں وقت ہیں: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧۔"
        },
        n: 3,
        src: "Abū Dāwūd 5088 (ṣaḥīḥ) · Tirmidhī 3388"
      },
      {
        id: "child",
        t: {
          en: "Over each child",
          ar: "على كل طفل",
          ur: "ہر بچے پر"
        },
        ar: CHILD_AR,
        note: CHILD_NOTE,
        n: 1,
        tick: true,
        src: "Bukhārī 3371"
      },
      {
        id: "tahlil",
        t: {
          en: "Tahlīl",
          ar: "التهليل",
          ur: "تہلیل"
        },
        ar: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
        n: 100,
        src: "Bukhārī 3293"
      },
      {
        id: "ajwah",
        t: {
          en: "Seven ʿAjwah dates",
          ar: "سبع تمرات عجوة",
          ur: "سات عجوہ کھجوریں"
        },
        note: {
          en: "Every morning — ⟦مَنْ تَصَبَّحَ كُلَّ يَوْمٍ⟧ (Bukhārī 5445). The text says “every morning”, not “on an empty stomach” and not “after Fajr”. The prayer times are a convenient anchor, not a narrated one.",
          ar: "كل صباح — ⟦مَنْ تَصَبَّحَ كُلَّ يَوْمٍ⟧ (البخاري 5445). النص يقول «كل صباح»، لا «على الريق» ولا «بعد الفجر». أوقات الصلاة علامة مريحة، لا وقت منصوص.",
          ur: "ہر صبح — ⟦مَنْ تَصَبَّحَ كُلَّ يَوْمٍ⟧ (بخاری 5445)۔ متن میں «ہر صبح» ہے، نہ «نہار منہ» اور نہ «فجر کے بعد»۔ نماز کے اوقات بس ایک سہولت کی علامت ہیں، منقول وقت نہیں۔"
        },
        n: 7,
        src: "Bukhārī 5445"
      }
    ],
    summary: {
      en: "Morning: the three Quls, two duʿās, over the children, a hundred tahlīl, and seven ʿAjwah dates.",
      ar: "ورد الصباح: المعوّذات الثلاث، ودعاءان، والتعويذ على الأطفال، ومائة تهليلة، وسبع تمرات عجوة.",
      ur: "صبح کا معمول: تینوں قل، دو دعائیں، بچوں پر دم، سو مرتبہ تہلیل، اور سات عجوہ کھجوریں۔"
    }
  },
  evening: {
    name: {
      en: "Evening",
      ar: "المساء",
      ur: "شام"
    },
    tag: "مساء",
    when: {
      en: "after ʿAṣr",
      ar: "بعد العصر",
      ur: "عصر کے بعد"
    },
    mins: 4,
    icon: "partly-sunny-outline",
    daily: true,
    items: [
      {
        id: "ikhlas",
        t: {
          en: "Al-Ikhlāṣ",
          ar: "سورة الإخلاص",
          ur: "سورۂ اخلاص"
        },
        q: [
          112,
          1,
          4
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "falaq",
        t: {
          en: "Al-Falaq",
          ar: "سورة الفلق",
          ur: "سورۂ فلق"
        },
        q: [
          113,
          1,
          5
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "nas",
        t: {
          en: "An-Nās",
          ar: "سورة الناس",
          ur: "سورۂ ناس"
        },
        q: [
          114,
          1,
          6
        ],
        n: 3,
        src: "Abū Dāwūd 5082 (ḥasan)"
      },
      {
        id: "perfect",
        t: {
          en: "The perfect words",
          ar: "الكلمات التامّات",
          ur: "کلماتِ تامّہ"
        },
        ar: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
        note: {
          en: "Three times in the evening: Tirmidhī 3604 (ḥasan). The wording itself is Muslim 2708.",
          ar: "ثلاث مرات في المساء: الترمذي 3604 (حسن). واللفظ نفسه عند مسلم 2708.",
          ur: "شام کو تین بار: ترمذی 3604 (حسن)۔ الفاظ خود مسلم 2708 کے ہیں۔"
        },
        n: 3,
        src: "Tirmidhī 3604 (ḥasan)"
      },
      {
        id: "noharm",
        t: {
          en: "Nothing can harm",
          ar: "لا يضرّ مع اسمه شيء",
          ur: "کوئی چیز نقصان نہیں دے سکتی"
        },
        ar: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ",
        note: {
          en: "Said in the evening, it guards until morning: ⟦ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُصْبِحَ⟧ — Abū Dāwūd 5088, which gives the evening first. Tirmidhī 3388 names both times: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧.",
          ar: "تُقال في المساء فتحفظ إلى الصباح: ⟦ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُصْبِحَ⟧ — أبو داود 5088، وقد بدأ بالمساء. وذكر الترمذي 3388 الوقتين: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧.",
          ur: "شام کو پڑھنے سے صبح تک حفاظت: ⟦ثَلاَثَ مَرَّاتٍ لَمْ تُصِبْهُ فَجْأَةُ بَلاَءٍ حَتَّى يُصْبِحَ⟧ — ابو داود 5088، جس میں شام کا ذکر پہلے ہے۔ ترمذی 3388 میں دونوں وقت ہیں: ⟦فِي صَبَاحِ كُلِّ يَوْمٍ وَمَسَاءِ كُلِّ لَيْلَةٍ⟧۔"
        },
        n: 3,
        src: "Abū Dāwūd 5088 (ṣaḥīḥ) · Tirmidhī 3388"
      },
      {
        id: "child",
        t: {
          en: "Over each child",
          ar: "على كل طفل",
          ur: "ہر بچے پر"
        },
        ar: CHILD_AR,
        note: CHILD_NOTE,
        n: 1,
        tick: true,
        src: "Bukhārī 3371"
      },
      {
        id: "night",
        t: {
          en: "At nightfall",
          ar: "عند حلول الليل",
          ur: "رات ہوتے وقت"
        },
        note: {
          en: "Bring the children indoors for the first part of the night. Shut the doors and cover the vessels, mentioning Allah's name.",
          ar: "أدخِل الأطفال في أول الليل. أغلق الأبواب وغطِّ الآنية، واذكر اسم الله.",
          ur: "رات کے پہلے حصے میں بچوں کو اندر بلا لیں۔ اللہ کا نام لے کر دروازے بند کریں اور برتن ڈھانپ دیں۔"
        },
        n: 1,
        src: "Bukhārī 3280",
        tick: true
      }
    ],
    summary: {
      en: "The evening routine is the morning one, without the tahlīl and the dates. At nightfall, bring the children in, shut the doors and cover the vessels.",
      ar: "ورد المساء كورد الصباح، دون التهليل والتمر. عند حلول الليل أدخِل الأطفال، وأغلق الأبواب، وغطِّ الآنية.",
      ur: "شام کا معمول صبح جیسا ہے، تہلیل اور کھجوروں کے بغیر۔ رات ہوتے ہی بچوں کو اندر بلا لیں، دروازے بند کریں اور برتن ڈھانپ دیں۔"
    }
  },
  sleep: {
    name: {
      en: "Before sleeping",
      ar: "قبل النوم",
      ur: "سونے سے پہلے"
    },
    tag: "نوم",
    when: {
      en: "in bed",
      ar: "في الفراش",
      ur: "بستر میں"
    },
    mins: 4,
    icon: "moon-outline",
    daily: true,
    items: [
      {
        id: "kursi",
        t: {
          en: "Āyat al-Kursī",
          ar: "آية الكرسي",
          ur: "آیت الکرسی"
        },
        q: [
          2,
          255,
          255
        ],
        n: 1,
        src: "Bukhārī 2311",
        srcNote: {
          en: "bedtime (“when you go to your bed…”)",
          ar: "عند النوم («إذا أويت إلى فراشك…»)",
          ur: "سوتے وقت («جب تم اپنے بستر پر جاؤ…»)"
        }
      },
      {
        id: "baqarah",
        t: {
          en: "Last two verses of al-Baqarah",
          ar: "خواتيم سورة البقرة",
          ur: "سورۂ بقرہ کی آخری دو آیات"
        },
        q: [
          2,
          285,
          286
        ],
        n: 1,
        src: "Bukhārī 5009"
      },
      {
        id: "ikhlas",
        t: {
          en: "Al-Ikhlāṣ — into your palms",
          ar: "الإخلاص — في كفّيك",
          ur: "سورۂ اخلاص — ہتھیلیوں میں"
        },
        q: [
          112,
          1,
          4
        ],
        n: 3,
        src: "Bukhārī 5017"
      },
      {
        id: "falaq",
        t: {
          en: "Al-Falaq",
          ar: "سورة الفلق",
          ur: "سورۂ فلق"
        },
        q: [
          113,
          1,
          5
        ],
        n: 3,
        src: "Bukhārī 5017"
      },
      {
        id: "nas",
        t: {
          en: "An-Nās",
          ar: "سورة الناس",
          ur: "سورۂ ناس"
        },
        q: [
          114,
          1,
          6
        ],
        n: 3,
        src: "Bukhārī 5017"
      }
    ],
    how: {
      en: [
        "Cup your palms together.",
        "Blow into them — a light breath (⟦نَفَثَ⟧), not spitting — and recite the three sūrahs into them. Bukhārī 5017 names the blowing first: ⟦ثُمَّ نَفَثَ فِيهِمَا فَقَرَأَ فِيهِمَا⟧.",
        "Wipe: head first, then face, then the front of your body.",
        "Repeat all of that three times. (Bukhārī 5017)"
      ],
      ar: [
        "اجمع كفّيك.",
        "انفث فيهما — نفخًا خفيفًا (⟦نَفَثَ⟧) لا بصاقًا — واقرأ فيهما السور الثلاث. ذكر البخاري 5017 النفث أولًا: ⟦ثُمَّ نَفَثَ فِيهِمَا فَقَرَأَ فِيهِمَا⟧.",
        "امسح بهما: الرأس أولًا، ثم الوجه، ثم مقدَّم الجسد.",
        "كرّر ذلك كله ثلاث مرات. (البخاري 5017)"
      ],
      ur: [
        "دونوں ہتھیلیاں ملا لیں۔",
        "ان میں ہلکی سی پھونک ماریں (⟦نَفَثَ⟧) — تھوکنا نہیں — اور تینوں سورتیں پڑھیں۔ بخاری 5017 میں پھونکنا پہلے مذکور ہے: ⟦ثُمَّ نَفَثَ فِيهِمَا فَقَرَأَ فِيهِمَا⟧۔",
        "پھیریں: پہلے سر، پھر چہرہ، پھر جسم کا اگلا حصہ۔",
        "یہ سب تین بار دہرائیں۔ (بخاری 5017)"
      ]
    },
    summary: {
      en: "Put your palms together, blow lightly and recite the three sūrahs into them, then wipe the head, face and front of the body — three times.",
      ar: "اجمع كفّيك، وانفث فيهما نفثًا خفيفًا واقرأ السور الثلاث، ثم امسح الرأس والوجه ومقدَّم الجسد — ثلاث مرات.",
      ur: "ہتھیلیاں ملا کر اُن میں تینوں سورتیں پڑھیں، ہلکی پھونک ماریں، پھر سر، چہرہ اور جسم کے اگلے حصے پر پھیریں — تین بار۔"
    }
  },
  ill: {
    name: {
      en: "If someone is ill or affected",
      ar: "إذا مرض أحد أو أُصيب",
      ur: "اگر کوئی بیمار یا متاثر ہو"
    },
    short: {
      en: "If someone is ill",
      ar: "إذا مرض أحد",
      ur: "اگر کوئی بیمار ہو"
    },
    tag: "مريض",
    when: {
      en: "when needed",
      ar: "عند الحاجة",
      ur: "ضرورت کے وقت"
    },
    mins: 8,
    icon: "medkit-outline",
    daily: false,
    items: [
      {
        id: "fatiha",
        t: {
          en: "Al-Fātiḥah",
          ar: "سورة الفاتحة",
          ur: "سورۂ فاتحہ"
        },
        q: [
          1,
          1,
          7
        ],
        note: {
          en: "Bukhārī 5007 and Muslim 2201 name no number. Seven is narrated: ⟦فَقَرَأْتُ عَلَيْهِ الْحَمْدُ لِلَّهِ سَبْعَ مَرَّاتٍ⟧ — Tirmidhī 2063 (ḥasan ṣaḥīḥ).",
          ar: "لم يذكر البخاري 5007 ولا مسلم 2201 عددًا. والسبع مروية: ⟦فَقَرَأْتُ عَلَيْهِ الْحَمْدُ لِلَّهِ سَبْعَ مَرَّاتٍ⟧ — الترمذي 2063 (حسن صحيح).",
          ur: "بخاری 5007 اور مسلم 2201 میں کوئی تعداد نہیں۔ سات بار منقول ہے: ⟦فَقَرَأْتُ عَلَيْهِ الْحَمْدُ لِلَّهِ سَبْعَ مَرَّاتٍ⟧ — ترمذی 2063 (حسن صحیح)۔"
        },
        n: 7,
        choices: [
          1,
          7
        ],
        src: "Tirmidhī 2063 · Bukhārī 5007 · Muslim 2201"
      },
      {
        id: "kursi",
        t: {
          en: "Āyat al-Kursī",
          ar: "آية الكرسي",
          ur: "آیت الکرسی"
        },
        q: [
          2,
          255,
          255
        ],
        n: 1,
        src: "Bukhārī 2311",
        srcNote: {
          en: "narrated for bedtime; no text names it for the sick",
          ar: "مروية عند النوم؛ ولا نصّ يخصّها بالمريض",
          ur: "سوتے وقت کے لیے منقول؛ مریض کے لیے کوئی نص نہیں"
        }
      },
      {
        id: "ikhlas",
        t: {
          en: "Al-Ikhlāṣ — into your palms",
          ar: "الإخلاص — في كفّيك",
          ur: "سورۂ اخلاص — ہتھیلیوں میں"
        },
        q: [
          112,
          1,
          4
        ],
        n: 3,
        choices: [
          1,
          3
        ],
        src: "Bukhārī 5016",
        srcNote: {
          en: "no count for the sick; ×3 is the bedtime count (Bukhārī 5017)",
          ar: "لا عدد للمريض؛ والثلاث عدد النوم (البخاري 5017)",
          ur: "مریض کے لیے کوئی تعداد نہیں؛ تین بار سونے کے وقت کی تعداد ہے (بخاری 5017)"
        }
      },
      {
        id: "falaq",
        t: {
          en: "Al-Falaq",
          ar: "سورة الفلق",
          ur: "سورۂ فلق"
        },
        q: [
          113,
          1,
          5
        ],
        n: 3,
        choices: [
          1,
          3
        ],
        src: "Bukhārī 5016",
        srcNote: {
          en: "no count for the sick; ×3 is the bedtime count (Bukhārī 5017)",
          ar: "لا عدد للمريض؛ والثلاث عدد النوم (البخاري 5017)",
          ur: "مریض کے لیے کوئی تعداد نہیں؛ تین بار سونے کے وقت کی تعداد ہے (بخاری 5017)"
        }
      },
      {
        id: "nas",
        t: {
          en: "An-Nās",
          ar: "سورة الناس",
          ur: "سورۂ ناس"
        },
        q: [
          114,
          1,
          6
        ],
        n: 3,
        choices: [
          1,
          3
        ],
        src: "Bukhārī 5016",
        srcNote: {
          en: "no count for the sick; ×3 is the bedtime count (Bukhārī 5017)",
          ar: "لا عدد للمريض؛ والثلاث عدد النوم (البخاري 5017)",
          ur: "مریض کے لیے کوئی تعداد نہیں؛ تین بار سونے کے وقت کی تعداد ہے (بخاری 5017)"
        }
      },
      {
        id: "arqika",
        t: {
          en: "Say over the person",
          ar: "قُلها على المريض",
          ur: "مریض پر پڑھیں"
        },
        ar: "بِاسْمِ اللَّهِ أَرْقِيكَ مِنْ كُلِّ شَيْءٍ يُؤْذِيكَ مِنْ شَرِّ كُلِّ نَفْسٍ أَوْ عَيْنِ حَاسِدٍ اللَّهُ يَشْفِيكَ بِاسْمِ اللَّهِ أَرْقِيكَ",
        note: NO_COUNT,
        n: 1,
        tick: true,
        src: "Muslim 2186"
      },
      {
        id: "adhhib",
        t: {
          en: "Right hand on them",
          ar: "يدك اليمنى عليه",
          ur: "دایاں ہاتھ رکھ کر"
        },
        ar: "أَذْهِبِ الْبَاسَ رَبَّ النَّاسِ وَاشْفِ أَنْتَ الشَّافِي لَا شِفَاءَ إِلَّا شِفَاؤُكَ شِفَاءً لَا يُغَادِرُ سَقَمًا",
        note: {
          en: "This is the wording of Muslim 2191. Bukhārī 5675 has ⟦اشْفِ وَأَنْتَ الشَّافِي⟧ and Bukhārī 5743 has ⟦اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَاسَ اشْفِهِ⟧ — same duʿā, slightly different routes. No count is narrated.",
          ar: "هذا لفظ مسلم 2191. وفي البخاري 5675 ⟦اشْفِ وَأَنْتَ الشَّافِي⟧، وفي البخاري 5743 ⟦اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَاسَ اشْفِهِ⟧ — دعاء واحد بطرق متقاربة. ولم يُروَ له عدد.",
          ur: "یہ مسلم 2191 کے الفاظ ہیں۔ بخاری 5675 میں ⟦اشْفِ وَأَنْتَ الشَّافِي⟧ اور بخاری 5743 میں ⟦اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَاسَ اشْفِهِ⟧ ہے — ایک ہی دعا، معمولی فرق کے ساتھ۔ کوئی تعداد منقول نہیں۔"
        },
        n: 1,
        tick: true,
        src: "Muslim 2191"
      },
      {
        id: "eye",
        t: {
          en: "If the eye is suspected",
          ar: "إذا خُشيت العين",
          ur: "اگر نظر کا شبہ ہو"
        },
        ar: CHILD_AR,
        note: CHILD_NOTE,
        n: 1,
        tick: true,
        src: "Bukhārī 3371"
      },
      {
        id: "pain1",
        t: {
          en: "Hand on the place that hurts — first",
          ar: "يدك على موضع الألم — أولًا",
          ur: "درد کی جگہ ہاتھ رکھ کر — پہلے"
        },
        ar: "بِاسْمِ اللَّهِ",
        n: 3,
        src: "Muslim 2202"
      },
      {
        id: "pain2",
        t: {
          en: "— then",
          ar: "— ثم",
          ur: "— پھر"
        },
        ar: "أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ مِنْ شَرِّ مَا أَجِدُ وَأُحَاذِرُ",
        note: {
          en: "Muslim 2202 reads ⟦أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ⟧. The common ⟦بِعِزَّةِ اللَّهِ⟧ belongs to other routes, not to Muslim.",
          ar: "لفظ مسلم 2202 ⟦أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ⟧. أما المشهور ⟦بِعِزَّةِ اللَّهِ⟧ فمن طرق أخرى، لا من مسلم.",
          ur: "مسلم 2202 کے الفاظ ⟦أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ⟧ ہیں۔ مشہور ⟦بِعِزَّةِ اللَّهِ⟧ دوسری روایات کا ہے، مسلم کا نہیں۔"
        },
        n: 7,
        src: "Muslim 2202"
      }
    ],
    how: {
      en: [
        "Recite into your cupped palms, blow, then wipe the person — head, face, front. Three times. _(Bukhārī 5017; over the sick, Bukhārī 5016)_",
        "If you know who gave the eye, ask them to wash and pour the water over the afflicted person. The narration is specific: he washes his face, his hands to the elbows, his knees and the inside of his lower garment, and the vessel is poured over him from behind. _(Ibn Mājah 3509 — Muslim 2188 only says “if you are asked to wash, wash”.)_",
        "See a doctor as well. Both are the Sunnah.",
        "**Advice, not narration:** do it yourself rather than going straight to a rāqī, and keep it up daily for two to three weeks before judging anything. Neither the “do it yourself first” rule nor the two-to-three weeks comes from a text — they are practical counsel, and the earlier sheet printed them as though they belonged with the rest."
      ],
      ar: [
        "اقرأ في كفّيك المجموعتين، وانفث، ثم امسح على المريض — الرأس والوجه والمقدَّم. ثلاث مرات. _(البخاري 5017؛ وعلى المريض البخاري 5016)_",
        "إن عرفت العائن فاطلب منه أن يغتسل، وصُبّ الماء على المصاب. والرواية مفصّلة: يغسل وجهه، ويديه إلى المرفقين، وركبتيه، وداخلة إزاره، ويُكفأ الإناء عليه من خلفه. _(ابن ماجه 3509 — ومسلم 2188 إنما فيه «وإذا استُغسلتم فاغسلوا».)_",
        "راجع الطبيب أيضًا، فكلاهما من السنة.",
        "**نصيحة لا رواية:** ارقِ بنفسك قبل الذهاب إلى راقٍ، وداوِم يوميًا أسبوعين إلى ثلاثة قبل أن تحكم على شيء. لا «ارقِ بنفسك أولًا» ولا «الأسبوعان أو الثلاثة» من نصّ — إنما هي مشورة عملية، وكانت النسخة السابقة تطبعها كأنها من جملة المروي."
      ],
      ur: [
        "ملی ہوئی ہتھیلیوں میں پڑھیں، پھونک ماریں، پھر مریض پر پھیریں — سر، چہرہ، جسم کا اگلا حصہ۔ تین بار۔ _(بخاری 5017؛ مریض پر، بخاری 5016)_",
        "اگر معلوم ہو کہ نظر کس کی لگی ہے تو اس سے دھونے کو کہیں اور وہ پانی متاثرہ شخص پر ڈالیں۔ روایت میں تفصیل ہے: وہ اپنا چہرہ، کہنیوں تک ہاتھ، گھٹنے اور تہبند کا اندرونی حصہ دھوئے، اور برتن اس پر پیچھے سے انڈیلا جائے۔ _(ابن ماجہ 3509 — مسلم 2188 میں صرف یہ ہے کہ «جب تم سے دھونے کو کہا جائے تو دھو دو»۔)_",
        "ڈاکٹر کو بھی دکھائیں۔ دونوں سنت ہیں۔",
        "**مشورہ، روایت نہیں:** کسی راقی کے پاس جانے سے پہلے خود دم کریں، اور کسی نتیجے سے پہلے دو تین ہفتے روزانہ جاری رکھیں۔ نہ «پہلے خود دم کریں» اور نہ «دو تین ہفتے» کسی نص سے ہیں — یہ عملی مشورہ ہے، اور پچھلے نسخے میں اسے باقی باتوں کے ساتھ منقول کی طرح چھاپا گیا تھا۔"
      ]
    },
    summary: {
      en: "Ruqyah and a doctor — both are Sunnah. A count is shown only where a text gives one.",
      ar: "الرقية والطبيب — كلاهما سنة. ولا يظهر عدد إلا حيث ورد في النص.",
      ur: "دم اور ڈاکٹر — دونوں سنت ہیں۔ تعداد صرف وہیں دکھائی گئی ہے جہاں نص میں ہے۔"
    }
  }
};

/**
 * When something pleases you, so that you are not the one giving the eye.
 *
 * The corrected PDF: what is narrated is praying for blessing, not a fixed
 * formula, so the two lines on top are examples. The Qur'anic phrase is shown
 * from the bundled text of al-Kahf 18:39, not typed here.
 */
export const PLEASES_AR = "بَارَكَ اللَّهُ فِيهِ · اللَّهُمَّ بَارِكْ فِيهِ";
/** The phrase sits between these two marks of the ayah: after "you said", up to the first pause. */
export const PLEASES_QURAN: AyahPhrase = { surah: 18, ayah: 39, after: "قُلْتَ ", to: " ۚ" };
export type AyahPhrase = { surah: number; ayah: number; after: string; to: string };

/** The phrase out of the ayah's text, or undefined if the marks are not where they should be. */
export function phraseOf(ar: string | undefined, { after, to }: AyahPhrase): string | undefined {
  const at = ar?.indexOf(after) ?? -1;
  if (!ar || at < 0) return undefined;
  const a = at + after.length;
  const b = ar.indexOf(to, a);
  return b > a ? ar.slice(a, b) : undefined;
}
export const PLEASES: { act: Tri; quran: Tri; body: Tri; teach: Tri } = {
  act: {
    en: "**What is narrated is the act, not a fixed formula.** “When one of you sees something that pleases him, let him pray for blessing for it” — ⟦فَلْيَدْعُ لَهُ بِالْبَرَكَةِ⟧ — and the rebuke to the man who gave the eye was ⟦عَلَامَ يَقْتُلُ أَحَدُكُمْ أَخَاهُ⟧, “why does one of you kill his brother?” (Ibn Mājah 3509, ṣaḥīḥ). So any wording that asks Allah to bless it counts.",
    ar: "**المروي هو الفعل لا صيغة ثابتة.** «إذا رأى أحدكم من أخيه ما يعجبه ⟦فَلْيَدْعُ لَهُ بِالْبَرَكَةِ⟧»، وكان الإنكار على العائن ⟦عَلَامَ يَقْتُلُ أَحَدُكُمْ أَخَاهُ⟧ (ابن ماجه 3509، صحيح). فكل لفظ يسأل الله البركة يكفي.",
    ur: "**منقول عمل ہے، کوئی مقررہ الفاظ نہیں۔** «جب تم میں سے کوئی اپنے بھائی کی کوئی چیز پسند کرے تو ⟦فَلْيَدْعُ لَهُ بِالْبَرَكَةِ⟧ — اس کے لیے برکت کی دعا کرے»، اور نظر لگانے والے پر تنبیہ یہ تھی: ⟦عَلَامَ يَقْتُلُ أَحَدُكُمْ أَخَاهُ⟧، «تم میں سے کوئی اپنے بھائی کو کیوں قتل کرتا ہے؟» (ابن ماجہ 3509، صحیح)۔ لہٰذا جو بھی الفاظ اللہ سے برکت مانگیں، کافی ہیں۔"
  },
  quran: {
    en: "From the Qurʾān · 18:39",
    ar: "من القرآن · الكهف 39",
    ur: "قرآن سے · الکہف 39"
  },
  body: {
    en: "Say it when someone's child, house, health or work pleases you — so that you are not the one giving the eye.",
    ar: "قلها إذا أعجبك ولدُ أحدٍ أو بيته أو صحته أو عمله — حتى لا تكون أنت العائن.",
    ur: "جب کسی کا بچہ، گھر، صحت یا کام اچھا لگے تو یہ کہیں — تاکہ آپ خود نظر لگانے والے نہ بنیں۔"
  },
  teach: {
    en: "Teach the family to say it.",
    ar: "علِّمها أهلك.",
    ur: "گھر والوں کو بھی سکھائیں۔"
  }
};

export const BREAKERS: { h: Tri; b: Tri }[] = [
  {
    h: {
      en: "Hanging a taʿwīdh.",
      ar: "تعليق التمائم.",
      ur: "تعویذ لٹکانا۔"
    },
    b: {
      en: "Locket, car mirror, over the door, tied to a child. Reciting the Qurʾān is protection; hanging it written is not — the majority position, though some early authorities allowed a Qurʾānic one. (Aḥmad 17422, ḥasan)",
      ar: "قلادة، مرآة السيارة، فوق الباب، مربوطة بطفل. قراءة القرآن حِرز؛ أما تعليقه مكتوبًا فليس كذلك — وهذا قول الجمهور، وإن أجاز بعض السلف المعلَّق من القرآن. (أحمد 17422، حسن)",
      ur: "لاکٹ، گاڑی کا آئینہ، دروازے کے اوپر، بچے سے بندھا ہوا۔ قرآن پڑھنا حفاظت ہے؛ اسے لکھ کر لٹکانا نہیں — یہ جمہور کا قول ہے، اگرچہ بعض سلف نے قرآنی تعویذ کی اجازت دی۔ (احمد 17422، حسن)"
    }
  },
  {
    h: {
      en: "Going to an ʿāmil",
      ar: "الذهاب إلى عامل",
      ur: "ایسے عامل کے پاس جانا"
    },
    b: {
      en: "who wants your mother's name, a photo, hair, clothing, or an animal — or who recites what you cannot understand. Those are signs of magic, not ruqyah. (Muslim 2230)",
      ar: "يطلب اسم أمك، أو صورة، أو شعرًا، أو ثيابًا، أو حيوانًا — أو يقرأ ما لا تفهمه. تلك علامات السحر، لا الرقية. (مسلم 2230)",
      ur: "جو آپ کی ماں کا نام، تصویر، بال، کپڑے یا کوئی جانور مانگے — یا ایسا کچھ پڑھے جو آپ کی سمجھ میں نہ آئے۔ یہ جادو کی نشانیاں ہیں، رقیہ کی نہیں۔ (مسلم 2230)"
    }
  },
  {
    h: {
      en: "Undoing magic with magic (النُّشْرَة).",
      ar: "حلّ السحر بالسحر.",
      ur: "جادو کا توڑ جادو سے۔"
    },
    b: {
      en: "The symptom may lift; it comes back worse. (Abū Dāwūd 3868)",
      ar: "قد يزول العَرَض؛ ثم يعود أشد. (أبو داود 3868)",
      ur: "علامت وقتی طور پر ختم ہو سکتی ہے؛ پھر اور بدتر ہو کر لوٹتی ہے۔ (ابو داؤد 3868)"
    }
  },
  {
    h: {
      en: "Stopping medical treatment.",
      ar: "ترك العلاج الطبي.",
      ur: "طبی علاج چھوڑ دینا۔"
    },
    b: {
      en: "Ruqyah and medicine are both Sunnah.",
      ar: "الرقية والدواء كلاهما من السنة.",
      ur: "رقیہ اور دوا دونوں سنت ہیں۔"
    }
  }
];

/** Each row is [what, where it comes from], per language. */
export const RUQYAH_SOURCES: { en: [string, string]; ar: [string, string]; ur: [string, string] }[] = [
  {
    en: [
      "Al-Fātiḥah",
      "Bukhārī 5007, Muslim 2201 name no number. Seven times — Tirmidhī 2063 (ḥasan ṣaḥīḥ)."
    ],
    ar: [
      "الفاتحة",
      "البخاري 5007، مسلم 2201 بلا عدد. سبع مرات — الترمذي 2063 (حسن صحيح)."
    ],
    ur: [
      "سورۂ فاتحہ",
      "بخاری 5007، مسلم 2201 میں کوئی تعداد نہیں۔ سات بار — ترمذی 2063 (حسن صحیح)۔"
    ]
  },
  {
    en: [
      "Āyat al-Kursī",
      "Bukhārī 2311, which is **bedtime only** (“when you go to your bed…”). Reciting it after each farḍ prayer is a different narration — Nasāʾī, _al-Kubrā_ 9848 and Ṭabarānī, graded ḥasan (ṣaḥīḥ by al-Albānī), not in Bukhārī or Muslim. No text names it for the sick."
    ],
    ar: [
      "آية الكرسي",
      "البخاري 2311، وهو **عند النوم فقط** («إذا أويت إلى فراشك…»). أما قراءتها دبر كل صلاة مفروضة فرواية أخرى — النسائي في _الكبرى_ 9848 والطبراني، حسنة (وصحّحها الألباني)، وليست في البخاري ولا مسلم. ولا نصّ يخصّها بالمريض."
    ],
    ur: [
      "آیت الکرسی",
      "بخاری 2311، جو **صرف سوتے وقت** کی ہے («جب تم اپنے بستر پر جاؤ…»)۔ ہر فرض نماز کے بعد پڑھنا الگ روایت ہے — نسائی، _الکبریٰ_ 9848 اور طبرانی، حسن (البانی کے نزدیک صحیح)، بخاری یا مسلم میں نہیں۔ مریض کے لیے کوئی نص نہیں۔"
    ]
  },
  {
    en: [
      "Al-Baqarah 285–286",
      "Bukhārī 5009."
    ],
    ar: [
      "البقرة 285–286",
      "البخاري 5009."
    ],
    ur: [
      "البقرہ 285–286",
      "بخاری 5009۔"
    ]
  },
  {
    en: [
      "The three sūrahs ×3, palms and wiping",
      "Bukhārī 5017 (bedtime; blow, then recite); morning and evening, Abū Dāwūd 5082 (ḥasan). Over the sick, no count — Bukhārī 5016."
    ],
    ar: [
      "السور الثلاث ×3، والكفّان والمسح",
      "البخاري 5017 (عند النوم؛ النفث ثم القراءة)؛ صباحًا ومساءً، أبو داود 5082 (حسن). وعلى المريض بلا عدد — البخاري 5016."
    ],
    ur: [
      "تینوں سورتیں ×3، ہتھیلیاں اور پھیرنا",
      "بخاری 5017 (سوتے وقت؛ پہلے پھونک، پھر تلاوت)؛ صبح و شام، ابو داؤد 5082 (حسن)۔ مریض پر، بغیر تعداد — بخاری 5016۔"
    ]
  },
  {
    en: [
      "The perfect words",
      "Muslim 2708 (wording, no count); ×3 in the evening, Tirmidhī 3604 (ḥasan)."
    ],
    ar: [
      "الكلمات التامّات",
      "مسلم 2708 (اللفظ، بلا عدد)؛ ×3 في المساء، الترمذي 3604 (حسن)."
    ],
    ur: [
      "کلماتِ تامّہ",
      "مسلم 2708 (الفاظ، بغیر تعداد)؛ شام کو ×3، ترمذی 3604 (حسن)۔"
    ]
  },
  {
    en: [
      "Nothing can harm, ×3",
      "Abū Dāwūd 5088 (ṣaḥīḥ), morning and evening."
    ],
    ar: [
      "لا يضرّ مع اسمه شيء، ×3",
      "أبو داود 5088 (صحيح)، صباحًا ومساءً."
    ],
    ur: [
      "کوئی چیز نقصان نہیں دے سکتی، ×3",
      "ابو داؤد 5088 (صحیح)، صبح و شام۔"
    ]
  },
  {
    en: [
      "Over the children / the eye",
      "**Bukhārī 3371** for the first-person ⟦أَعُوذُ⟧, the wording printed here; Abū Dāwūd 4737 (ṣaḥīḥ) and Tirmidhī 2060 have the dual ⟦أُعِيذُكُمَا⟧. No count narrated."
    ],
    ar: [
      "على الأطفال / العين",
      "**البخاري 3371** بصيغة المتكلم ⟦أَعُوذُ⟧، وهو اللفظ المطبوع هنا؛ وعند أبي داود 4737 (صحيح) والترمذي 2060 بصيغة المثنى ⟦أُعِيذُكُمَا⟧. ولم يُروَ عدد."
    ],
    ur: [
      "بچوں پر / نظر",
      "**بخاری 3371** میں واحد متکلم ⟦أَعُوذُ⟧، یہی الفاظ یہاں درج ہیں؛ ابو داؤد 4737 (صحیح) اور ترمذی 2060 میں تثنیہ ⟦أُعِيذُكُمَا⟧۔ کوئی تعداد منقول نہیں۔"
    ]
  },
  {
    en: [
      "Tahlīl ×100",
      "Bukhārī 3293."
    ],
    ar: [
      "التهليل ×100",
      "البخاري 3293."
    ],
    ur: [
      "تہلیل ×100",
      "بخاری 3293۔"
    ]
  },
  {
    en: [
      "Seven ʿAjwah dates",
      "Bukhārī 5445 — “every morning”; nothing about an empty stomach."
    ],
    ar: [
      "سبع تمرات عجوة",
      "البخاري 5445 — «كل صباح»؛ ولا ذكر للريق."
    ],
    ur: [
      "سات عجوہ کھجوریں",
      "بخاری 5445 — «ہر صبح»؛ نہار منہ کا کوئی ذکر نہیں۔"
    ]
  },
  {
    en: [
      "Bismillāhi arqīka",
      "Muslim 2186. **Adhhibil-bāsa** — Muslim 2191 (the wording printed here); Bukhārī 5675 and 5743 differ slightly. Neither names a count."
    ],
    ar: [
      "بسم الله أرقيك",
      "مسلم 2186. **أذهِب البأس** — مسلم 2191 (اللفظ المطبوع هنا)؛ والبخاري 5675 و5743 بفرق يسير. ولا عدد في أيٍّ منهما."
    ],
    ur: [
      "بسم اللہ ارقیک",
      "مسلم 2186۔ **اذہب الباس** — مسلم 2191 (یہاں درج الفاظ)؛ بخاری 5675 اور 5743 میں معمولی فرق۔ کسی میں تعداد نہیں۔"
    ]
  },
  {
    en: [
      "Hand on the pain, 3 then 7",
      "Muslim 2202."
    ],
    ar: [
      "اليد على الألم، 3 ثم 7",
      "مسلم 2202."
    ],
    ur: [
      "درد پر ہاتھ، 3 پھر 7",
      "مسلم 2202۔"
    ]
  },
  {
    en: [
      "Praying for blessing, and the washing procedure",
      "Ibn Mājah 3509 (ṣaḥīḥ), also in Mālik's _Muwaṭṭaʾ_. **“If you are asked to wash, wash”** — Muslim 2188."
    ],
    ar: [
      "الدعاء بالبركة، وصفة الاغتسال",
      "ابن ماجه 3509 (صحيح)، وفي _موطأ_ مالك أيضًا. **«وإذا استُغسلتم فاغسلوا»** — مسلم 2188."
    ],
    ur: [
      "برکت کی دعا، اور دھونے کا طریقہ",
      "ابن ماجہ 3509 (صحیح)، _مؤطا مالک_ میں بھی۔ **«جب دھونے کو کہا جائے تو دھو دو»** — مسلم 2188۔"
    ]
  },
  {
    en: [
      "At nightfall, children and vessels",
      "Bukhārī 3280."
    ],
    ar: [
      "عند حلول الليل، الأطفال والآنية",
      "البخاري 3280."
    ],
    ur: [
      "رات ہوتے وقت، بچے اور برتن",
      "بخاری 3280۔"
    ]
  },
  {
    en: [
      "Sūrat al-Baqarah in the house",
      "Muslim 780. The wording is ⟦تُقْرَأُ فِيهِ⟧, “in which it _is recited_”; whether a recording counts is a scholarly difference, so the earlier “or play it” is a view, not the text."
    ],
    ar: [
      "سورة البقرة في البيت",
      "مسلم 780. اللفظ ⟦تُقْرَأُ فِيهِ⟧؛ وكون التسجيل يكفي مسألة خلافية، فعبارة «أو شغّلها» السابقة رأيٌ لا نصّ."
    ],
    ur: [
      "گھر میں سورۂ بقرہ",
      "مسلم 780۔ الفاظ ⟦تُقْرَأُ فِيهِ⟧ ہیں، «جس میں وہ _پڑھی جائے_»؛ ریکارڈنگ کافی ہے یا نہیں، یہ علماء کا اختلاف ہے، اس لیے پہلے کا «یا چلائیں» ایک رائے ہے، نص نہیں۔"
    ]
  },
  {
    en: [
      "Amulets",
      "ʿUqbah b. ʿĀmir, Musnad Aḥmad 17422 (ḥasan): ⟦مَنْ عَلَّقَ تَمِيمَةً فَقَدْ أَشْرَكَ⟧. The earlier sheet cited “Aḥmad 16969”, which does not resolve. Some early authorities allowed a hung Qurʾānic taʿwīdh; the position on this page is the majority one, not a point of agreement."
    ],
    ar: [
      "التمائم",
      "عقبة بن عامر، مسند أحمد 17422 (حسن): ⟦مَنْ عَلَّقَ تَمِيمَةً فَقَدْ أَشْرَكَ⟧. وكانت النسخة السابقة تعزوه إلى «أحمد 16969» ولا يُعثر عليه بهذا الرقم. وأجاز بعض السلف تعليق القرآن؛ فما في هذه الصفحة قول الجمهور، لا محلّ إجماع."
    ],
    ur: [
      "تعویذ",
      "عقبہ بن عامر، مسند احمد 17422 (حسن): ⟦مَنْ عَلَّقَ تَمِيمَةً فَقَدْ أَشْرَكَ⟧۔ پچھلے نسخے میں «احمد 16969» لکھا تھا، جو اس نمبر پر نہیں ملتا۔ بعض سلف نے قرآنی تعویذ لٹکانے کی اجازت دی؛ اس صفحے پر جمہور کا قول ہے، اجماع نہیں۔"
    ]
  },
  {
    en: [
      "Fortune-tellers / nushrah",
      "Fortune-tellers — Muslim 2230 (prayer not accepted for forty nights). **Nushrah** — Abū Dāwūd 3868 (ṣaḥīḥ)."
    ],
    ar: [
      "العرّافون / النُّشرة",
      "العرّافون — مسلم 2230 (لا تُقبل صلاته أربعين ليلة). **النُّشرة** — أبو داود 3868 (صحيح)."
    ],
    ur: [
      "نجومی / نُشرہ",
      "نجومی — مسلم 2230 (چالیس راتوں تک نماز قبول نہیں)۔ **نُشرہ** — ابو داؤد 3868 (صحیح)۔"
    ]
  }
];

export const ABOUT: {
  sub: Tri;
  why: Tri;
  body: { en: string[]; ar: string[]; ur: string[] };
  every: Tri;
  whereFrom: Tri;
  closing: Tri;
} = {
  sub: {
    en: "Only what the Prophet ﷺ taught",
    ar: "فقط ما علّمه النبي ﷺ",
    ur: "صرف وہی جو نبی ﷺ نے سکھایا"
  },
  why: {
    en: "Why this name",
    ar: "سبب التسمية",
    ur: "یہ نام کیوں"
  },
  body: {
    en: [
      "⟦الرُّقْيَة⟧ — _ruqyah_. Lisān al-ʿArab defines it simply as _al-ʿūdhah_, the protective recitation; its plural is _ruqan_ (⟦رُقًى⟧). The root ⟦ر-ق-ي⟧ carries the sense of rising and ascending (⟦الصعود والارتفاع⟧) — the words go up, and the harm is lifted off.",
      "⟦الْمَأْثُورَة⟧ — _al-maʾthūrah_, from _athar_ (⟦أَثَر⟧), a trace left behind, a transmitted report. _Maʾthūr_ means handed down: reported from the Prophet ﷺ and passed from the early generations to the later ones.",
      "Together: the ruqyah that has been transmitted from him ﷺ — not one that someone composed. That is the rule this page is built on. If it is not narrated, it is not here — and where a wording has been adapted, the page says so on the spot."
    ],
    ar: [
      "الرُّقية: عرّفها لسان العرب بأنها العُوذة، وجمعها رُقًى. وأصل مادة ر-ق-ي الصعود والارتفاع — فالكلمات تصعد، والأذى يُرفع.",
      "المأثورة: من الأَثَر، أي الخبر المنقول. والمأثور ما رُوي عن النبي ﷺ ونقله السلف إلى الخلف.",
      "ومعًا: الرقية المنقولة عنه ﷺ، لا رقية ألّفها أحد. على هذه القاعدة بُنيت هذه الصفحة: ما لم يُروَ فليس هنا — وحيث عُدِّل لفظ، تقول الصفحة ذلك في موضعه."
    ],
    ur: [
      "رقیہ: لسان العرب میں اس کی تعریف \"العُوذہ\" یعنی حفاظتی دم سے کی گئی ہے؛ جمع \"رُقًى\"۔ اس کا مادہ ر-ق-ی چڑھنے اور بلند ہونے کے معنی رکھتا ہے۔",
      "مأثورہ: \"اَثَر\" سے ہے یعنی منقول و مروی — جو نبی کریم ﷺ سے روایت ہو کر ہم تک پہنچا۔",
      "یعنی: وہ رقیہ جو آپ ﷺ سے ثابت ہے، خود سے بنایا ہوا نہیں۔ جو منقول نہیں، وہ یہاں نہیں — اور جہاں الفاظ میں تبدیلی کی گئی ہے، وہیں بتا دیا گیا ہے۔"
    ]
  },
  every: {
    en: "Every Arabic line is Ṣaḥīḥ al-Bukhārī, Ṣaḥīḥ Muslim, Sunan Abī Dāwūd, Jāmiʿ at-Tirmidhī or Sunan Ibn Mājah; the amulet warning is from Musnad Aḥmad. Each item's source and grading is on this page.",
    ar: "كل سطر عربي من صحيح البخاري أو صحيح مسلم أو سنن أبي داود أو جامع الترمذي أو سنن ابن ماجه؛ والتحذير من التمائم من مسند أحمد. ومصدر كل بند ودرجته في هذه الصفحة.",
    ur: "ہر عربی سطر صحیح بخاری، صحیح مسلم، سنن ابی داؤد، جامع ترمذی یا سنن ابن ماجہ سے ہے؛ تعویذ کی تنبیہ مسند احمد سے ہے۔ ہر چیز کا ماخذ اور درجہ اسی صفحے پر ہے۔"
  },
  whereFrom: {
    en: "Where each item comes from",
    ar: "مصدر كل فقرة",
    ur: "ہر چیز کا ماخذ"
  },
  closing: {
    en: "Qur’ānic text is the Uthmānī script, compared word for word against the published text; the ḥadīth wordings were taken from the sunnah.com pages of each collection. Timings are estimates, not measurements. Have a ḥāfiẓ read the Arabic once before printing or passing this on.",
    ar: "نص القرآن بالرسم العثماني، مقابَل كلمةً كلمة على النص المنشور؛ وألفاظ الأحاديث من صفحات sunnah.com لكل كتاب. الأوقات تقديرية لا قياسية. اطلب من حافظ أن يقرأ العربية مرة قبل طباعتها أو نشرها.",
    ur: "قرآنی متن عثمانی رسم الخط میں ہے، شائع شدہ متن سے لفظ بہ لفظ ملایا گیا؛ حدیث کے الفاظ ہر کتاب کے sunnah.com صفحات سے لیے گئے۔ اوقات اندازاً ہیں، ناپے ہوئے نہیں۔ چھاپنے یا آگے بھیجنے سے پہلے کسی حافظ سے عربی ایک بار پڑھوا لیں۔"
  }
};

/**
 * Hadith collections by name, swapped into a reference line that is only a
 * reference. Applied in order, so "Abū Dāwūd" is replaced before anything
 * shorter could match inside it.
 */
export const REF: { ar: [string, string][]; ur: [string, string][] } = {
  ar: [
    [
      "Bukhārī",
      "البخاري"
    ],
    [
      "Bukhari",
      "البخاري"
    ],
    [
      "Muslim",
      "مسلم"
    ],
    [
      "Abū Dāwūd",
      "أبو داود"
    ],
    [
      "Abu Dawud",
      "أبو داود"
    ],
    [
      "Tirmidhī",
      "الترمذي"
    ],
    [
      "Tirmidhi",
      "الترمذي"
    ],
    [
      "an-Nasa'i",
      "النسائي"
    ],
    [
      "Ibn Majah",
      "ابن ماجه"
    ],
    [
      "Aḥmad",
      "أحمد"
    ],
    [
      "(ḥasan)",
      "(حسن)"
    ],
    [
      "(ṣaḥīḥ)",
      "(صحيح)"
    ],
    [
      " · ",
      "، "
    ]
  ],
  ur: [
    [
      "Bukhārī",
      "بخاری"
    ],
    [
      "Bukhari",
      "بخاری"
    ],
    [
      "Muslim",
      "مسلم"
    ],
    [
      "Abū Dāwūd",
      "ابو داؤد"
    ],
    [
      "Abu Dawud",
      "ابو داؤد"
    ],
    [
      "Tirmidhī",
      "ترمذی"
    ],
    [
      "Tirmidhi",
      "ترمذی"
    ],
    [
      "an-Nasa'i",
      "نسائی"
    ],
    [
      "Ibn Majah",
      "ابن ماجہ"
    ],
    [
      "Aḥmad",
      "احمد"
    ],
    [
      "(ḥasan)",
      "(حسن)"
    ],
    [
      "(ṣaḥīḥ)",
      "(صحیح)"
    ],
    [
      " · ",
      "، "
    ]
  ]
};

export const GRADES = {
  sahih: {
    en: "Sahih",
    ar: "صحيح",
    ur: "صحیح"
  },
  hasan: {
    en: "Hasan",
    ar: "حسن",
    ur: "حسن"
  },
  hasanDisp: {
    en: "Hasan · disputed",
    ar: "حسن · مختلف فيه",
    ur: "حسن · مختلف فیہ"
  },
  weak: {
    en: "Weak · mudraj",
    ar: "ضعيف · مُدرَج",
    ur: "ضعیف · مُدرَج"
  },
  later: {
    en: "Later custom",
    ar: "عادة متأخرة",
    ur: "بعد کا رواج"
  }
} satisfies Record<string, Tri>;
export type Grade = keyof typeof GRADES;

/** "raḍiya Allāhu ʿanhu" after a companion's name. */
export const RA: Tri = {
  en: " ⟦رضي الله عنه⟧",
  ar: " رضي الله عنه",
  ur: " رضی اللہ عنہ"
};

export type IsmPart = 'duas' | 'verses' | 'more' | 'reported' | 'loh' | 'ninety' | 'sources';

/** Asma ul Husna — the Ism al-A'zam reference, seven parts. Grades name a key of `GRADES`. */
export const ISM = {
  sub: {
    en: "Asma ul Husna · The Most Beautiful Names of Allah",
    ar: "أسماء الله الحسنى",
    ur: "اللہ کے خوبصورت نام"
  },
  intro: {
    en: "A working reference: the two supplications the Prophet ﷺ named explicitly, the verses in which the scholars located the Name, the tablet of disjointed letters, and the ninety-nine — each entry carrying the strength of its own evidence, so nothing rests on the authority of the page.",
    ar: "مرجع عملي: الدعاءان اللذان سمّاهما النبي ﷺ صراحة، والآيات التي حدّد فيها العلماء الاسم، ولوح الحروف المقطّعة، والأسماء التسعة والتسعون — كل مدخل يحمل درجة دليله، فلا شيء يستند إلى سلطة هذه الصفحة.",
    ur: "ایک عملی حوالہ: وہ دو دعائیں جنہیں نبی ﷺ نے صراحتاً اسمِ اعظم فرمایا، وہ آیات جن میں علماء نے اسمِ اعظم کو تلاش کیا، حروفِ مقطعات کی لوح، اور ننانوے نام — ہر اندراج کے ساتھ اس کی دلیل کا درجہ، تاکہ کوئی بات اس صفحے کے اختیار پر نہ ٹکی ہو۔"
  },
  stats: [
    [
      "2",
      {
        en: "du'as named explicitly",
        ar: "دعاءان مسمَّيان صراحة",
        ur: "صراحتاً بیان کردہ دعائیں"
      }
    ],
    [
      "4",
      {
        en: "verse locations",
        ar: "مواضع في القرآن",
        ur: "آیات کے مقامات"
      }
    ],
    [
      "10",
      {
        en: "names reported",
        ar: "أسماء مروية",
        ur: "مروی نام"
      }
    ],
    [
      "14",
      {
        en: "muqatta'at",
        ar: "حروف مقطّعة",
        ur: "حروفِ مقطعات"
      }
    ],
    [
      "99",
      {
        en: "asma' al-husna",
        ar: "الأسماء الحسنى",
        ur: "اسمائے حسنیٰ"
      }
    ]
  ],
  parts: [
    [
      "duas",
      {
        en: "The two duʿās",
        ar: "الدعاءان",
        ur: "دو دعائیں"
      }
    ],
    [
      "verses",
      {
        en: "Verses",
        ar: "الآيات",
        ur: "آیات"
      }
    ],
    [
      "more",
      {
        en: "Supplications",
        ar: "أدعية أخرى",
        ur: "مزید دعائیں"
      }
    ],
    [
      "reported",
      {
        en: "Reported names",
        ar: "الأسماء المروية",
        ur: "مروی نام"
      }
    ],
    [
      "loh",
      {
        en: "Loh-e-Qurani",
        ar: "اللوح القرآني",
        ur: "لوحِ قرآنی"
      }
    ],
    [
      "ninety",
      {
        en: "The 99",
        ar: "الأسماء الحسنى",
        ur: "ننانوے نام"
      }
    ],
    [
      "sources",
      {
        en: "Sources",
        ar: "المصادر",
        ur: "حوالہ جات"
      }
    ]
  ],
  duasIntro: {
    en: "In both narrations the Prophet ﷺ heard the words and identified them directly: “He has asked Allah by His Greatest Name — by which if He is asked, He gives, and if He is called upon, He answers.”",
    ar: "في الروايتين سمع النبي ﷺ الكلمات فعيّنها صراحة: «لقد سأل الله باسمه الأعظم، الذي إذا سُئل به أعطى، وإذا دُعي به أجاب».",
    ur: "دونوں روایتوں میں نبی ﷺ نے الفاظ سن کر صاف بتایا: \"اس نے اللہ سے اس کے اسمِ اعظم کے واسطے سے سوال کیا ہے — جس کے واسطے سے سوال کیا جائے تو وہ عطا کرتا ہے، اور جس کے واسطے سے پکارا جائے تو وہ جواب دیتا ہے۔\""
  },
  duas: [
    {
      k: "I",
      t: {
        en: "Duʿā of Buraydah",
        ar: "دعاء بريدة",
        ur: "حضرت بریدہ کی دعا"
      },
      ra: true,
      grade: "sahih",
      src: "Abu Dawud 1493 · Tirmidhi 3475",
      ar: "اللَّهُمَّ إِنِّي أَسْأَلُكَ بِأَنِّي أَشْهَدُ أَنَّكَ أَنْتَ اللَّهُ، لَا إِلَٰهَ إِلَّا أَنْتَ، الْأَحَدُ الصَّمَدُ، الَّذِي لَمْ يَلِدْ وَلَمْ يُولَدْ، وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ",
      tl: "Allahumma inni as'aluka bi-anni ash-hadu annaka Anta Allah, la ilaha illa Anta, al-Ahad as-Samad, alladhi lam yalid wa lam yulad, wa lam yakun lahu kufuwan ahad.",
      mean: {
        en: "“O Allah, I ask You by my testifying that You are Allah — there is no god but You — the One, the Self-Sufficient upon whom all depend, who begets not, nor was begotten, and none is comparable to Him.”",
        ur: "\"اے اللہ! میں تجھ سے اس گواہی کے واسطے سے سوال کرتا ہوں کہ تو ہی اللہ ہے — تیرے سوا کوئی معبود نہیں — یکتا، بے نیاز، جس نے نہ کسی کو جنا اور نہ وہ جنا گیا، اور کوئی اس کا ہمسر نہیں۔\""
      },
      tokens: [
        "اللهُ",
        "الأَحَد",
        "الصَّمَد"
      ],
      note: {
        en: "**On the wording.** A hybrid form circulates that opens with ⟦بِأَنَّ لَكَ الْحَمْدُ⟧ and closes on ⟦الْأَحَدُ الصَّمَدُ⟧ — it splices this du'a onto the next one. Use each as transmitted rather than the blend.",
        ar: "**عن الصيغة.** تنتشر صيغة ملفّقة تبدأ بـ«بأنّ لك الحمد» وتنتهي بـ«الأحد الصمد» — تلصق هذا الدعاء بالذي يليه. استعمل كلًّا منهما كما رُوي، لا المزيج.",
        ur: "**الفاظ کے بارے میں۔** ایک ملی جلی صورت گردش میں ہے جو «بأنّ لك الحمد» سے شروع ہو کر «الأحد الصمد» پر ختم ہوتی ہے — یہ اس دعا کو اگلی دعا سے جوڑ دیتی ہے۔ ہر دعا ویسے ہی پڑھیں جیسے منقول ہے، ملا کر نہیں۔"
      }
    },
    {
      k: "II",
      t: {
        en: "Duʿā of Anas",
        ar: "دعاء أنس",
        ur: "حضرت انس کی دعا"
      },
      ra: true,
      grade: "sahih",
      src: "Abu Dawud 1495 · Tirmidhi 3544 · an-Nasa'i 1300 · Ibn Majah 3858",
      ar: "اللَّهُمَّ إِنِّي أَسْأَلُكَ بِأَنَّ لَكَ الْحَمْدَ، لَا إِلَٰهَ إِلَّا أَنْتَ، الْمَنَّانُ، بَدِيعُ السَّمَاوَاتِ وَالْأَرْضِ، يَا ذَا الْجَلَالِ وَالْإِكْرَامِ، يَا حَيُّ يَا قَيُّومُ",
      tl: "Allahumma inni as'aluka bi-anna laka al-hamd, la ilaha illa Anta, al-Mannan, Badi'u as-samawati wal-ard, ya Dhal-Jalali wal-Ikram, ya Hayyu ya Qayyum.",
      mean: {
        en: "“O Allah, I ask You as all praise belongs to You — there is no god but You — the Bestower of favours, Originator of the heavens and the earth, O Possessor of Majesty and Honour, O Ever-Living, O Sustainer of all.”",
        ur: "\"اے اللہ! میں تجھ سے سوال کرتا ہوں کیونکہ ساری تعریف تیرے ہی لیے ہے — تیرے سوا کوئی معبود نہیں — بہت احسان کرنے والے، آسمانوں اور زمین کو بے مثال پیدا کرنے والے، اے جلال اور عزت والے، اے ہمیشہ زندہ، اے سب کو قائم رکھنے والے۔\""
      },
      tokens: [
        "اللهُ",
        "الْمَنَّان",
        "بَدِيعُ السَّمَاوَاتِ وَالْأَرْض",
        "ذُو الْجَلَالِ وَالْإِكْرَام",
        "الْحَيّ",
        "الْقَيُّوم"
      ],
      note: {
        en: "This is the wording of Abu Dawud 1495 and an-Nasa'i 1300. Ibn Majah 3858 adds ⟦وَحْدَكَ لَا شَرِيكَ لَكَ⟧ and ends at ⟦ذُو الْجَلَالِ وَالْإِكْرَامِ⟧; Tirmidhi 3544 is shorter. One du'a, several transmissions.",
        ar: "هذا لفظ أبي داود 1495 والنسائي 1300. وزاد ابن ماجه 3858 «وحدك لا شريك لك» وانتهى عند «ذو الجلال والإكرام»، ولفظ الترمذي 3544 أقصر. دعاء واحد بروايات.",
        ur: "یہ ابو داؤد 1495 اور نسائی 1300 کے الفاظ ہیں۔ ابن ماجہ 3858 میں «وحدك لا شريك لك» زیادہ ہے اور وہ «ذو الجلال والإكرام» پر ختم ہوتی ہے؛ ترمذی 3544 کے الفاظ مختصر ہیں۔ ایک دعا، کئی روایتیں۔"
      }
    }
  ],
  versesIntro: {
    en: "Scholars locate the Greatest Name in ⟦الْحَيُّ الْقَيُّومُ⟧ — which occurs in exactly three places in the Qur'an — and in the pair of verses reported from Asma bint Yazid.",
    ar: "يحدّد العلماء الاسم الأعظم في «الحيّ القيّوم» — الواردة في ثلاثة مواضع فقط من القرآن — وفي الآيتين المرويّتين عن أسماء بنت يزيد.",
    ur: "علماء اسمِ اعظم کو «الحيّ القيّوم» میں تلاش کرتے ہیں — جو قرآن میں صرف تین جگہ آیا ہے — اور ان دو آیات میں جو حضرت اسماء بنت یزید سے مروی ہیں۔"
  },
  verses: [
    {
      t: {
        en: "Ayat al-Kursi",
        ar: "آية الكرسي",
        ur: "آیت الکرسی"
      },
      q: [
        2,
        255,
        255
      ],
      ref: {
        en: "First occurrence · 2:255",
        ar: "الموضع الأول · 2:255",
        ur: "پہلا مقام · 2:255"
      },
      ar: "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ",
      mean: {
        en: "“Allah — there is no deity except Him, the Ever-Living, the Sustainer of existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who can intercede with Him except by His permission? He knows what is before them and what is after them, and they encompass nothing of His knowledge except what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.”",
        ur: "\"اللہ — اس کے سوا کوئی معبود نہیں، ہمیشہ زندہ، سب کو قائم رکھنے والا۔ نہ اسے اونگھ آتی ہے نہ نیند۔ آسمانوں اور زمین میں جو کچھ ہے اسی کا ہے۔ کون ہے جو اس کی اجازت کے بغیر اس کے پاس سفارش کرے؟ وہ جانتا ہے جو ان کے آگے ہے اور جو ان کے پیچھے ہے، اور وہ اس کے علم میں سے کسی چیز کا احاطہ نہیں کر سکتے سوائے اس کے جو وہ چاہے۔ اس کی کرسی آسمانوں اور زمین پر چھائی ہوئی ہے، اور ان کی حفاظت اسے نہیں تھکاتی۔ اور وہی سب سے بلند، سب سے عظیم ہے۔\""
      }
    },
    {
      t: {
        en: "Aal Imran 3:1–2",
        ar: "آل عمران 3:1–2",
        ur: "آلِ عمران 3:1–2"
      },
      q: [
        3,
        1,
        2
      ],
      ref: {
        en: "Second occurrence · Asma's narration Tirmidhi 3478",
        ar: "الموضع الثاني · رواية أسماء، الترمذي 3478",
        ur: "دوسرا مقام · حضرت اسماء کی روایت، ترمذی 3478"
      },
      ar: "الٓمٓ ۝ اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ",
      mean: {
        en: "“Alif Lam Mim. Allah — there is no deity except Him, the Ever-Living, the Sustainer of existence.”",
        ur: "\"الف لام میم۔ اللہ — اس کے سوا کوئی معبود نہیں، ہمیشہ زندہ، سب کو قائم رکھنے والا۔\""
      }
    },
    {
      t: {
        en: "Ta-Ha 20:111",
        ar: "طه 20:111",
        ur: "طٰہٰ 20:111"
      },
      q: [
        20,
        111,
        111
      ],
      ref: {
        en: "Third and final occurrence",
        ar: "الموضع الثالث والأخير",
        ur: "تیسرا اور آخری مقام"
      },
      ar: "وَعَنَتِ الْوُجُوهُ لِلْحَيِّ الْقَيُّومِ ۖ وَقَدْ خَابَ مَنْ حَمَلَ ظُلْمًا",
      mean: {
        en: "“And all faces will be humbled before the Ever-Living, the Sustainer of existence. And he who carries wrongdoing will have failed.”",
        ur: "\"اور سب چہرے اس ہمیشہ زندہ، سب کو قائم رکھنے والے کے آگے جھکے ہوں گے۔ اور جس نے ظلم کا بوجھ اٹھایا وہ ناکام رہا۔\""
      }
    },
    {
      t: {
        en: "al-Baqarah 2:163",
        ar: "البقرة 2:163",
        ur: "البقرہ 2:163"
      },
      q: [
        2,
        163,
        163
      ],
      ref: {
        en: "Hasan, disputed · Tirmidhi 3478",
        ar: "حسن، مختلف فيه · الترمذي 3478",
        ur: "حسن، مختلف فیہ · ترمذی 3478"
      },
      ar: "وَإِلَٰهُكُمْ إِلَٰهٌ وَاحِدٌ ۖ لَا إِلَٰهَ إِلَّا هُوَ الرَّحْمَٰنُ الرَّحِيمُ",
      mean: {
        en: "“And your God is one God; there is no god but He — the Most Merciful, the Especially Merciful.”",
        ur: "\"اور تمہارا معبود ایک ہی معبود ہے؛ اس کے سوا کوئی معبود نہیں — بے حد مہربان، نہایت رحم والا۔\""
      }
    }
  ],
  moreIntro: {
    en: "Not named as the Ism al-A'zam, but each carries its own explicit prophetic promise.",
    ar: "لم تُسمَّ الاسم الأعظم، لكن لكلٍّ منها وعدًا نبويًا صريحًا.",
    ur: "انہیں اسمِ اعظم نہیں کہا گیا، لیکن ہر ایک کے ساتھ نبی ﷺ کا صریح وعدہ ہے۔"
  },
  more: [
    {
      t: {
        en: "Duʿā of Yunus",
        ar: "دعاء يونس",
        ur: "حضرت یونس کی دعا"
      },
      as: true,
      grade: "sahih",
      src: "21:87 · Tirmidhi 3505",
      ar: "لَا إِلَٰهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ",
      tl: "La ilaha illa Anta subhanaka inni kuntu min az-zalimin.",
      mean: {
        en: "“There is no god but You; exalted are You. Indeed, I have been of the wrongdoers.”",
        ur: "\"تیرے سوا کوئی معبود نہیں؛ تو پاک ہے۔ بے شک میں ہی ظالموں میں سے تھا۔\""
      },
      promise: {
        en: "“No Muslim calls upon Allah with these words for any matter except that Allah answers him.”",
        ar: "«لم يدعُ بها رجلٌ مسلمٌ في شيءٍ قطّ إلا استجاب الله له».",
        ur: "\"جو مسلمان بھی کسی معاملے میں ان الفاظ سے اللہ کو پکارے، اللہ اس کی دعا قبول فرماتا ہے۔\""
      }
    },
    {
      t: {
        en: "Duʿā of 'Arafah",
        ar: "دعاء يوم عرفة",
        ur: "عرفہ کی دعا"
      },
      grade: "hasan",
      src: "Tirmidhi 3585",
      ar: "لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
      tl: "La ilaha illa Allah wahdahu la sharika lahu, lahu al-mulku wa lahu al-hamd, wa Huwa 'ala kulli shay'in qadir.",
      mean: {
        en: "“There is no god but Allah, Alone, without partner. To Him belongs the dominion and to Him belongs all praise, and He is over all things competent.”",
        ur: "\"اللہ کے سوا کوئی معبود نہیں، وہ تنہا ہے، اس کا کوئی ساجھی نہیں۔ بادشاہت اسی کی ہے، سب تعریف اسی کے لیے ہے، اور وہ ہر چیز پر پوری قدرت رکھتا ہے۔\""
      },
      promise: {
        en: "Named by the Prophet ﷺ as the best of what he and the prophets before him said on the day of 'Arafah.",
        ar: "سمّاه النبي ﷺ خير ما قاله هو والنبيّون من قبله يوم عرفة.",
        ur: "نبی ﷺ نے اسے عرفہ کے دن اپنی اور اپنے سے پہلے انبیاء کی کہی ہوئی سب سے بہتر بات فرمایا۔"
      }
    },
    {
      t: {
        en: "Sayyid al-Istighfar",
        ar: "سيد الاستغفار",
        ur: "سید الاستغفار"
      },
      grade: "sahih",
      src: "Bukhari 6306",
      ar: "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ",
      tl: "Allahumma Anta Rabbi la ilaha illa Anta, khalaqtani wa ana 'abduka, wa ana 'ala 'ahdika wa wa'dika ma istata't, a'udhu bika min sharri ma sana't, abu'u laka bi-ni'matika 'alayya, wa abu'u laka bi-dhanbi faghfir li fa-innahu la yaghfiru adh-dhunuba illa Anta.",
      mean: {
        en: "“O Allah, You are my Lord — there is no god but You. You created me and I am Your servant, and I abide by Your covenant and promise as best I can. I seek refuge in You from the evil of what I have done. I acknowledge before You Your blessings upon me, and I acknowledge before You my sin — so forgive me, for none forgives sins but You.”",
        ur: "\"اے میرے اللہ! تو ہی میرا پروردگار ہے، تیرے سوا کوئی عبادت کے لائق نہیں۔ تو نے مجھے پیدا فرمایا اور میں تیرا بندہ ہوں، اور جہاں تک میرے بس میں ہے تیرے عہد و پیمان پر قائم ہوں۔ جو کچھ میں نے کیا اس کی برائی سے تیری پناہ چاہتا ہوں۔ تیری جو نعمت مجھ پر ہے اس کا اعتراف کرتا ہوں اور تیرے سامنے اپنے گناہ کا بھی اعتراف کرتا ہوں، سو مجھے معاف فرما دے، کیونکہ گناہوں کو تیرے سوا کوئی معاف نہیں کرتا۔\""
      }
    }
  ],
  signature: {
    en: "Every formula above contains ⟦لَا إِلَٰهَ إِلَّا أَنْتَ / هُوَ⟧. That is the structural signature of the authentic material. The names never stand alone as isolated power-words; they are always embedded in the testimony that there is no god but Him — and the absence of that testimony is the tell of the fabricated occult versions.",
    ar: "كل صيغة أعلاه تتضمن «لا إله إلا أنت / هو». هذه هي البصمة البنيوية للمادة الصحيحة. لا تأتي الأسماء منفردة ككلمات ذات قوة؛ بل هي دائمًا ضمن الشهادة بأن لا إله إلا هو — وغياب هذه الشهادة علامة النسخ المختلَقة ذات الطابع السحري.",
    ur: "اوپر کی ہر دعا میں «لا إله إلا أنت / هو» موجود ہے۔ یہی صحیح مواد کی بنیادی پہچان ہے۔ نام کبھی الگ تھلگ طاقت والے الفاظ کے طور پر نہیں آتے؛ ہمیشہ اس گواہی کے اندر آتے ہیں کہ اس کے سوا کوئی معبود نہیں — اور اس گواہی کا نہ ہونا من گھڑت، عملیات والی صورتوں کی نشانی ہے۔"
  },
  reportedIntro: {
    en: "Every name the authentic evidence puts forward, with the strength of its source stated beside it.",
    ar: "كل اسم يقدّمه الدليل الصحيح، ودرجة مصدره بجانبه.",
    ur: "ہر وہ نام جو صحیح دلیل میں آیا ہے، اس کے ماخذ کے درجے کے ساتھ۔"
  },
  assess: [
    [
      "اللهُ",
      "Allah",
      {
        en: "The name encompassing all names",
        ur: "وہ نام جو سب ناموں کو سمیٹے ہوئے ہے"
      },
      {
        en: "All three narrations · Abu Hanifa & at-Tahawi",
        ar: "الروايات الثلاث · أبو حنيفة والطحاوي",
        ur: "تینوں روایات · امام ابو حنیفہ اور طحاوی"
      }
    ],
    [
      "الْحَيّ",
      "al-Hayy",
      {
        en: "The Ever-Living",
        ur: "ہمیشہ زندہ"
      },
      {
        en: "Anas + Asma · Ibn al-Qayyim's preferred view",
        ar: "أنس وأسماء · اختيار ابن القيم",
        ur: "انس اور اسماء · ابن القیم کا پسندیدہ قول"
      }
    ],
    [
      "الْقَيُّوم",
      "al-Qayyum",
      {
        en: "Sustainer of all existence",
        ur: "سب کو قائم رکھنے والا"
      },
      {
        en: "Anas + Asma · Ibn al-Qayyim's preferred view",
        ar: "أنس وأسماء · اختيار ابن القيم",
        ur: "انس اور اسماء · ابن القیم کا پسندیدہ قول"
      }
    ],
    [
      "الْأَحَد",
      "al-Ahad",
      {
        en: "The Uniquely One",
        ur: "یکتا"
      },
      {
        en: "Hadith of Buraydah (sahih)",
        ar: "حديث بريدة (صحيح)",
        ur: "حدیثِ بریدہ (صحیح)"
      }
    ],
    [
      "الصَّمَد",
      "as-Samad",
      {
        en: "The Self-Sufficient refuge of all",
        ur: "بے نیاز، سب کا سہارا"
      },
      {
        en: "Hadith of Buraydah (sahih)",
        ar: "حديث بريدة (صحيح)",
        ur: "حدیثِ بریدہ (صحیح)"
      }
    ],
    [
      "ذُو الْجَلَالِ وَالْإِكْرَام",
      "Dhul-Jalali wal-Ikram",
      {
        en: "Possessor of Majesty and Honour",
        ur: "جلال اور عزت والا"
      },
      {
        en: "Hadith of Anas (sahih)",
        ar: "حديث أنس (صحيح)",
        ur: "حدیثِ انس (صحیح)"
      }
    ],
    [
      "الْمَنَّان",
      "al-Mannan",
      {
        en: "The Bestower of abundant favour",
        ur: "بہت احسان کرنے والا"
      },
      {
        en: "Hadith of Anas (sahih)",
        ar: "حديث أنس (صحيح)",
        ur: "حدیثِ انس (صحیح)"
      }
    ],
    [
      "بَدِيعُ السَّمَاوَاتِ وَالْأَرْض",
      "Badi' as-Samawati wal-Ard",
      {
        en: "Originator of the heavens and earth",
        ur: "آسمانوں اور زمین کو بے مثال پیدا کرنے والا"
      },
      {
        en: "Hadith of Anas (sahih)",
        ar: "حديث أنس (صحيح)",
        ur: "حدیثِ انس (صحیح)"
      }
    ],
    [
      "الرَّحْمَٰن",
      "ar-Rahman",
      {
        en: "The Most Merciful",
        ur: "بے حد مہربان"
      },
      {
        en: "Hadith of Asma (hasan / disputed)",
        ar: "حديث أسماء (حسن / مختلف فيه)",
        ur: "حدیثِ اسماء (حسن / مختلف فیہ)"
      }
    ],
    [
      "الرَّحِيم",
      "ar-Rahim",
      {
        en: "The Especially Merciful",
        ur: "نہایت رحم فرمانے والا"
      },
      {
        en: "Hadith of Asma (hasan / disputed)",
        ar: "حديث أسماء (حسن / مختلف فيه)",
        ur: "حدیثِ اسماء (حسن / مختلف فیہ)"
      }
    ]
  ],
  lohIntro: {
    en: "Not a set of verses: a tablet of the _huruf al-muqatta'at_, the disjointed letters that open 29 surahs in 14 distinct combinations. It touches this collection directly — both al-Baqarah, home of Ayat al-Kursi, and Aal Imran open with ⟦الٓمٓ⟧, and some scholars held the Greatest Name to be concealed within these letters.",
    ar: "ليس مجموعة آيات: بل لوح من الحروف المقطّعة التي تفتتح 29 سورة في 14 تركيبًا مختلفًا. ويتصل بهذه المجموعة مباشرة — فالبقرة، موطن آية الكرسي، وآل عمران تفتتحان بـ«الٓمٓ»، وقد ذهب بعض العلماء إلى أن الاسم الأعظم مستتر في هذه الحروف.",
    ur: "یہ آیات کا مجموعہ نہیں: یہ حروفِ مقطعات کی لوح ہے — وہ الگ الگ حروف جن سے 29 سورتیں 14 مختلف صورتوں میں شروع ہوتی ہیں۔ اس کا اس مجموعے سے براہِ راست تعلق ہے — البقرہ، جس میں آیت الکرسی ہے، اور آلِ عمران دونوں «الٓمٓ» سے شروع ہوتی ہیں، اور بعض علماء کا خیال تھا کہ اسمِ اعظم انہی حروف میں پوشیدہ ہے۔"
  },
  loh: [
    [
      "الٓمٓ",
      {
        en: "Alif Lam Mim",
        ar: "ألف لام ميم",
        ur: "الف لام میم"
      },
      "2·3·29·30·31·32"
    ],
    [
      "الٓمٓصٓ",
      {
        en: "Alif Lam Mim Sad",
        ar: "ألف لام ميم صاد",
        ur: "الف لام میم صاد"
      },
      "7"
    ],
    [
      "الٓرٓ",
      {
        en: "Alif Lam Ra",
        ar: "ألف لام را",
        ur: "الف لام را"
      },
      "10·11·12·14·15"
    ],
    [
      "الٓمٓرٓ",
      {
        en: "Alif Lam Mim Ra",
        ar: "ألف لام ميم را",
        ur: "الف لام میم را"
      },
      "13"
    ],
    [
      "كٓهيعٓصٓ",
      {
        en: "Kaf Ha Ya 'Ayn Sad",
        ar: "كاف ها يا عين صاد",
        ur: "کاف ہا یا عین صاد"
      },
      "19"
    ],
    [
      "طه",
      {
        en: "Ta Ha",
        ar: "طا ها",
        ur: "طا ہا"
      },
      "20"
    ],
    [
      "طسٓمٓ",
      {
        en: "Ta Sin Mim",
        ar: "طا سين ميم",
        ur: "طا سین میم"
      },
      "26·28"
    ],
    [
      "طسٓ",
      {
        en: "Ta Sin",
        ar: "طا سين",
        ur: "طا سین"
      },
      "27"
    ],
    [
      "يٓسٓ",
      {
        en: "Ya Sin",
        ar: "يا سين",
        ur: "یا سین"
      },
      "36"
    ],
    [
      "صٓ",
      {
        en: "Sad",
        ar: "صاد",
        ur: "صاد"
      },
      "38"
    ],
    [
      "حمٓ",
      {
        en: "Ha Mim",
        ar: "حا ميم",
        ur: "حا میم"
      },
      "40·41·43·44·45·46"
    ],
    [
      "حمٓ عٓسٓقٓ",
      {
        en: "Ha Mim 'Ayn Sin Qaf",
        ar: "حا ميم عين سين قاف",
        ur: "حا میم عین سین قاف"
      },
      "42"
    ],
    [
      "قٓ",
      {
        en: "Qaf",
        ar: "قاف",
        ur: "قاف"
      },
      "50"
    ],
    [
      "نٓ",
      {
        en: "Nun",
        ar: "نون",
        ur: "نون"
      },
      "68"
    ]
  ],
  fourteen: {
    en: "Fourteen distinct letters — half the Arabic alphabet, no more",
    ar: "أربعة عشر حرفًا مختلفًا — نصف حروف الهجاء، لا أكثر",
    ur: "چودہ الگ حروف — حروفِ تہجی کا نصف، اس سے زیادہ نہیں"
  },
  status: {
    en: "**On status.** The letters themselves are unquestionably Qur'an. Their meaning was left unexplained by the Prophet ﷺ, the position of the salaf being ⟦اللهُ أعلمُ بمرادِه⟧ — Allah knows best what He intended by them. Arranging them into a framed tablet, and hanging or wearing it for protection, is a later South Asian custom rather than transmitted Sunnah. That is the line this page draws throughout: the du'as of Buraydah and Anas carry explicit prophetic instruction; the Loh does not.",
    ar: "**عن الحكم.** الحروف نفسها قرآن بلا شك. ولم يبيّن النبي ﷺ معناها، وموقف السلف: «الله أعلم بمراده». أما ترتيبها في لوح مؤطَّر، وتعليقه أو لبسه للحماية، فعادة جنوب آسيوية متأخرة، لا سنة منقولة. وهذا هو الحدّ الذي ترسمه هذه الصفحة في كل موضع: دعاءا بريدة وأنس يحملان توجيهًا نبويًا صريحًا؛ واللوح لا يحمل ذلك.",
    ur: "**حیثیت کے بارے میں۔** یہ حروف بلاشبہ قرآن ہیں۔ نبی ﷺ نے ان کا مطلب بیان نہیں فرمایا، اور سلف کا موقف تھا: «الله أعلم بمراده» — اللہ ہی بہتر جانتا ہے کہ اس کی مراد کیا ہے۔ انہیں فریم شدہ لوح میں ترتیب دینا، اور حفاظت کے لیے لٹکانا یا پہننا، بعد کا جنوبی ایشیائی رواج ہے، منقول سنت نہیں۔ یہی حد یہ صفحہ ہر جگہ کھینچتا ہے: بریدہ اور انس کی دعاؤں کے ساتھ نبی ﷺ کی صریح ہدایت ہے؛ لوح کے ساتھ نہیں۔"
  },
  surahs: {
    en: "Surahs",
    ar: "السور",
    ur: "سورتیں"
  },
  ninetyIntro: {
    en: "The count is agreed upon (Bukhari 2736, Muslim 2677): “Allah has ninety-nine names — one hundred less one. Whoever enumerates them enters Paradise.” The list is not. This enumeration comes from Tirmidhi 3507 and Ibn Majah 3861; most critics — Ibn Taymiyyah, Ibn Hajar, Ibn Kathir — hold it to be _mudraj_, an insertion by a later narrator rather than prophetic wording. It remains the most widely used list.",
    ar: "العدد متفق عليه (البخاري 2736، مسلم 2677): «إن لله تسعة وتسعين اسمًا، مائةً إلا واحدًا، من أحصاها دخل الجنة». أما القائمة فلا. هذا السرد من الترمذي 3507 وابن ماجه 3861؛ ويرى أكثر النقاد — ابن تيمية وابن حجر وابن كثير — أنه مُدرَج، أي زيادة من أحد الرواة المتأخرين لا من لفظ النبي ﷺ. ويبقى أكثر القوائم استعمالًا.",
    ur: "تعداد پر اتفاق ہے (بخاری 2736، مسلم 2677): \"اللہ کے ننانوے نام ہیں — ایک کم سو۔ جو انہیں شمار کرے وہ جنت میں داخل ہوگا۔\" فہرست پر اتفاق نہیں۔ یہ فہرست ترمذی 3507 اور ابن ماجہ 3861 سے ہے؛ اکثر ناقدین — ابن تیمیہ، ابن حجر، ابن کثیر — اسے مُدرَج سمجھتے ہیں، یعنی بعد کے کسی راوی کا اضافہ، نبی ﷺ کے الفاظ نہیں۔ پھر بھی یہی سب سے زیادہ رائج فہرست ہے۔"
  },
  goldNote: {
    en: "A gold edge marks the names reported in the evidence (Part Four).",
    ar: "الحافة الذهبية تميّز الأسماء المروية في الدليل (الجزء الرابع).",
    ur: "سنہری کنارہ ان ناموں پر ہے جو دلیل میں مروی ہیں (حصہ چہارم)۔"
  },
  orderTrad: {
    en: "Traditional order",
    ar: "الترتيب المعتاد",
    ur: "روایتی ترتیب"
  },
  orderAz: {
    en: "A–Z",
    ar: "ترتيب هجائي",
    ur: "حروفِ تہجی"
  },
  translit: {
    en: "Transliteration",
    ar: "",
    ur: ""
  },
  search: {
    en: "Search 99 names",
    ar: "ابحث في الأسماء",
    ur: "ناموں میں تلاش کریں"
  },
  shown: {
    en: "{n} of 99 shown",
    ar: "{n} من 99",
    ur: "99 میں سے {n}"
  },
  all99: {
    en: "99 names",
    ar: "99 اسمًا",
    ur: "99 نام"
  },
  noMatch: {
    en: "No name matches that search.",
    ar: "لا يوجد اسم يطابق البحث.",
    ur: "اس تلاش سے کوئی نام نہیں ملا۔"
  },
  xrefHead: {
    en: "Part Four checked against the ninety-nine",
    ar: "الجزء الرابع مقارنًا بالتسعة والتسعين",
    ur: "حصہ چہارم کا ننانوے ناموں سے موازنہ"
  },
  xrefSub: {
    en: "Two names established in sahih hadith are missing from the list entirely.",
    ar: "اسمان ثابتان في الحديث الصحيح غائبان عن القائمة تمامًا.",
    ur: "صحیح حدیث سے ثابت دو نام اس فہرست میں بالکل موجود نہیں۔"
  },
  xref: [
    [
      "اللهُ",
      {
        en: "The ism itself — the list's subject",
        ar: "الاسم نفسه — موضوع القائمة",
        ur: "خود اسم — فہرست کا موضوع"
      },
      0
    ],
    [
      "الرَّحْمَٰن",
      1,
      0
    ],
    [
      "الرَّحِيم",
      2,
      0
    ],
    [
      "الْحَيّ",
      62,
      0
    ],
    [
      "الْقَيُّوم",
      63,
      0
    ],
    [
      "الْأَحَد",
      67,
      0
    ],
    [
      "الصَّمَد",
      68,
      0
    ],
    [
      "ذُو الْجَلَالِ وَالْإِكْرَام",
      85,
      0
    ],
    [
      "الْمَنَّان",
      {
        en: "Absent from the list",
        ar: "غائب عن القائمة",
        ur: "فہرست میں نہیں"
      },
      1
    ],
    [
      "بَدِيعُ السَّمَاوَاتِ وَالْأَرْض",
      {
        en: "Absent — only الْبَدِيع № 95",
        ar: "غائب — فقط «البديع» رقم 95",
        ur: "موجود نہیں — صرف «البديع» نمبر 95"
      },
      1
    ]
  ],
  numLabel: {
    en: "№ {n}",
    ar: "رقم {n}",
    ur: "نمبر {n}"
  },
  gap: {
    en: "al-Mannan and Badi' as-Samawati wal-Ard both sit in the sahih du'a of Anas, yet neither appears anywhere in the Tirmidhi ninety-nine. That gap is one of the strongest arguments the scholars raise that the enumeration is a compiler's work rather than prophetic transmission.",
    ar: "المنّان وبديع السماوات والأرض كلاهما في دعاء أنس الصحيح، ومع ذلك لا يظهر أيٌّ منهما في قائمة الترمذي. وهذه الفجوة من أقوى ما يحتجّ به العلماء على أن السرد من عمل جامعٍ لا من نقلٍ نبوي.",
    ur: "المنّان اور بدیع السماوات والارض دونوں انس کی صحیح دعا میں ہیں، پھر بھی ترمذی کی ننانوے کی فہرست میں کہیں نہیں۔ یہی خلا علماء کی سب سے مضبوط دلیلوں میں سے ہے کہ یہ فہرست کسی جامع کا کام ہے، نبی ﷺ سے منقول نہیں۔"
  },
  sourcesIntro: {
    en: "Every reference on this page in one table, with what it establishes and how strongly. Verify each in the collection itself before acting on it.",
    ar: "كل مرجع في هذه الصفحة في جدول واحد، مع ما يثبته ودرجته. تحقّق من كل منها في الكتاب نفسه قبل العمل به.",
    ur: "اس صفحے کا ہر حوالہ ایک جدول میں، یہ بتاتے ہوئے کہ وہ کیا ثابت کرتا ہے اور کس درجے میں۔ عمل سے پہلے ہر ایک کو اصل کتاب میں دیکھ لیں۔"
  },
  sources: [
    [
      "Abu Dawud 1493 · Tirmidhi 3475",
      {
        en: "Buraydah — the Prophet ﷺ names these words the Greatest Name",
        ar: "بريدة — النبي ﷺ يسمّي هذه الكلمات الاسم الأعظم",
        ur: "بریدہ — نبی ﷺ ان الفاظ کو اسمِ اعظم فرماتے ہیں"
      },
      "sahih",
      0
    ],
    [
      "Abu Dawud 1495 · Tirmidhi 3544 · an-Nasa'i 1300 · Ibn Majah 3858",
      {
        en: "Anas — the second explicit identification",
        ar: "أنس — التعيين الصريح الثاني",
        ur: "انس — دوسری صریح تعیین"
      },
      "sahih",
      0
    ],
    [
      "Tirmidhi 3478",
      {
        en: "Asma bint Yazid — 2:163 paired with 3:1–2",
        ar: "أسماء بنت يزيد — 2:163 مع 3:1–2",
        ur: "اسماء بنت یزید — 2:163 کے ساتھ 3:1–2"
      },
      "hasanDisp",
      1
    ],
    [
      "Tirmidhi 3505",
      {
        en: "The formula of Yunus answers any matter",
        ar: "دعاء يونس يُستجاب في كل أمر",
        ur: "حضرت یونس کی دعا ہر معاملے میں قبول"
      },
      "sahih",
      0
    ],
    [
      "Tirmidhi 3585",
      {
        en: "The best du'a of the day of 'Arafah",
        ar: "خير الدعاء يوم عرفة",
        ur: "عرفہ کے دن کی بہترین دعا"
      },
      "hasan",
      1
    ],
    [
      "Bukhari 6306",
      {
        en: "Sayyid al-Istighfar",
        ar: "سيد الاستغفار",
        ur: "سید الاستغفار"
      },
      "sahih",
      0
    ],
    [
      "Bukhari 2736 · Muslim 2677",
      {
        en: "That the names number ninety-nine",
        ar: "أن الأسماء تسعة وتسعون",
        ur: "کہ نام ننانوے ہیں"
      },
      "sahih",
      0
    ],
    [
      "Tirmidhi 3507 · Ibn Majah 3861",
      {
        en: "The enumeration of the ninety-nine itself",
        ar: "سرد الأسماء التسعة والتسعين نفسه",
        ur: "ننانوے ناموں کی فہرست بذاتِ خود"
      },
      "weak",
      2
    ],
    [
      {
        en: "No chain of transmission",
        ar: "لا إسناد له",
        ur: "کوئی سند نہیں"
      },
      {
        en: "The Loh-e-Qurani as a framed tablet or amulet",
        ar: "اللوح القرآني كلوحٍ مؤطَّر أو تميمة",
        ur: "لوحِ قرآنی بطور فریم شدہ تختی یا تعویذ"
      },
      "later",
      2
    ]
  ],
  reported: [
    1,
    2,
    62,
    63,
    67,
    68,
    85
  ]
};

/** The ninety-nine, in the Tirmidhi order: Arabic, transliteration, English and Urdu meanings. */
export const NAMES: { n: number; ar: string; tl: string; en: string; ur: string }[] = [
  {
    n: 1,
    ar: "الرَّحْمَٰنُ",
    tl: "ar-Rahman",
    en: "The Most Compassionate",
    ur: "بے حد مہربان"
  },
  {
    n: 2,
    ar: "الرَّحِيمُ",
    tl: "ar-Rahim",
    en: "The Especially Merciful",
    ur: "نہایت رحم فرمانے والا"
  },
  {
    n: 3,
    ar: "الْمَلِكُ",
    tl: "al-Malik",
    en: "The Sovereign King",
    ur: "حقیقی بادشاہ"
  },
  {
    n: 4,
    ar: "الْقُدُّوسُ",
    tl: "al-Quddus",
    en: "The Most Holy",
    ur: "ہر عیب سے پاک"
  },
  {
    n: 5,
    ar: "السَّلَامُ",
    tl: "as-Salam",
    en: "The Source of Peace",
    ur: "سلامتی دینے والا"
  },
  {
    n: 6,
    ar: "الْمُؤْمِنُ",
    tl: "al-Mu'min",
    en: "The Granter of Security",
    ur: "امن دینے والا"
  },
  {
    n: 7,
    ar: "الْمُهَيْمِنُ",
    tl: "al-Muhaymin",
    en: "The Guardian Overseer",
    ur: "نگہبان"
  },
  {
    n: 8,
    ar: "الْعَزِيزُ",
    tl: "al-'Aziz",
    en: "The Almighty",
    ur: "غالب"
  },
  {
    n: 9,
    ar: "الْجَبَّارُ",
    tl: "al-Jabbar",
    en: "The Compeller",
    ur: "زبردست"
  },
  {
    n: 10,
    ar: "الْمُتَكَبِّرُ",
    tl: "al-Mutakabbir",
    en: "The Supreme in Greatness",
    ur: "بڑائی والا"
  },
  {
    n: 11,
    ar: "الْخَالِقُ",
    tl: "al-Khaliq",
    en: "The Creator",
    ur: "پیدا کرنے والا"
  },
  {
    n: 12,
    ar: "الْبَارِئُ",
    tl: "al-Bari'",
    en: "The Originator",
    ur: "ٹھیک ٹھیک بنانے والا"
  },
  {
    n: 13,
    ar: "الْمُصَوِّرُ",
    tl: "al-Musawwir",
    en: "The Fashioner of Forms",
    ur: "صورت گری کرنے والا"
  },
  {
    n: 14,
    ar: "الْغَفَّارُ",
    tl: "al-Ghaffar",
    en: "The Ever-Forgiving",
    ur: "بہت بخشنے والا"
  },
  {
    n: 15,
    ar: "الْقَهَّارُ",
    tl: "al-Qahhar",
    en: "The All-Subduing",
    ur: "سب پر قابو رکھنے والا"
  },
  {
    n: 16,
    ar: "الْوَهَّابُ",
    tl: "al-Wahhab",
    en: "The Bestower of Gifts",
    ur: "بہت عطا کرنے والا"
  },
  {
    n: 17,
    ar: "الرَّزَّاقُ",
    tl: "ar-Razzaq",
    en: "The Provider",
    ur: "رزق دینے والا"
  },
  {
    n: 18,
    ar: "الْفَتَّاحُ",
    tl: "al-Fattah",
    en: "The Opener, The Judge",
    ur: "کھولنے والا، فیصلہ کرنے والا"
  },
  {
    n: 19,
    ar: "الْعَلِيمُ",
    tl: "al-'Alim",
    en: "The All-Knowing",
    ur: "سب کچھ جاننے والا"
  },
  {
    n: 20,
    ar: "الْقَابِضُ",
    tl: "al-Qabid",
    en: "The Withholder",
    ur: "روکنے والا"
  },
  {
    n: 21,
    ar: "الْبَاسِطُ",
    tl: "al-Basit",
    en: "The Extender",
    ur: "کشادہ کرنے والا"
  },
  {
    n: 22,
    ar: "الْخَافِضُ",
    tl: "al-Khafid",
    en: "The Abaser",
    ur: "پست کرنے والا"
  },
  {
    n: 23,
    ar: "الرَّافِعُ",
    tl: "ar-Rafi'",
    en: "The Exalter",
    ur: "بلند کرنے والا"
  },
  {
    n: 24,
    ar: "الْمُعِزُّ",
    tl: "al-Mu'izz",
    en: "The Giver of Honour",
    ur: "عزت دینے والا"
  },
  {
    n: 25,
    ar: "الْمُذِلُّ",
    tl: "al-Mudhill",
    en: "The Giver of Dishonour",
    ur: "ذلت دینے والا"
  },
  {
    n: 26,
    ar: "السَّمِيعُ",
    tl: "as-Sami'",
    en: "The All-Hearing",
    ur: "سب کچھ سننے والا"
  },
  {
    n: 27,
    ar: "الْبَصِيرُ",
    tl: "al-Basir",
    en: "The All-Seeing",
    ur: "سب کچھ دیکھنے والا"
  },
  {
    n: 28,
    ar: "الْحَكَمُ",
    tl: "al-Hakam",
    en: "The Ultimate Judge",
    ur: "فیصلہ کرنے والا"
  },
  {
    n: 29,
    ar: "الْعَدْلُ",
    tl: "al-'Adl",
    en: "The Utterly Just",
    ur: "سراپا انصاف"
  },
  {
    n: 30,
    ar: "اللَّطِيفُ",
    tl: "al-Latif",
    en: "The Subtle, The Gentle",
    ur: "باریک بین، مہربان"
  },
  {
    n: 31,
    ar: "الْخَبِيرُ",
    tl: "al-Khabir",
    en: "The All-Aware",
    ur: "پوری خبر رکھنے والا"
  },
  {
    n: 32,
    ar: "الْحَلِيمُ",
    tl: "al-Halim",
    en: "The Forbearing",
    ur: "بردبار"
  },
  {
    n: 33,
    ar: "الْعَظِيمُ",
    tl: "al-'Azim",
    en: "The Magnificent",
    ur: "عظمت والا"
  },
  {
    n: 34,
    ar: "الْغَفُورُ",
    tl: "al-Ghafur",
    en: "The Much-Forgiving",
    ur: "بہت معاف کرنے والا"
  },
  {
    n: 35,
    ar: "الشَّكُورُ",
    tl: "ash-Shakur",
    en: "The Most Appreciative",
    ur: "قدر دان"
  },
  {
    n: 36,
    ar: "الْعَلِيُّ",
    tl: "al-'Ali",
    en: "The Most High",
    ur: "سب سے بلند"
  },
  {
    n: 37,
    ar: "الْكَبِيرُ",
    tl: "al-Kabir",
    en: "The Most Great",
    ur: "سب سے بڑا"
  },
  {
    n: 38,
    ar: "الْحَفِيظُ",
    tl: "al-Hafiz",
    en: "The Preserver",
    ur: "حفاظت کرنے والا"
  },
  {
    n: 39,
    ar: "الْمُقِيتُ",
    tl: "al-Muqit",
    en: "The Nourisher, Maintainer",
    ur: "روزی پہنچانے والا"
  },
  {
    n: 40,
    ar: "الْحَسِيبُ",
    tl: "al-Hasib",
    en: "The Reckoner",
    ur: "حساب لینے والا"
  },
  {
    n: 41,
    ar: "الْجَلِيلُ",
    tl: "al-Jalil",
    en: "The Majestic",
    ur: "بزرگی والا"
  },
  {
    n: 42,
    ar: "الْكَرِيمُ",
    tl: "al-Karim",
    en: "The Most Generous",
    ur: "بہت کرم والا"
  },
  {
    n: 43,
    ar: "الرَّقِيبُ",
    tl: "ar-Raqib",
    en: "The Watchful",
    ur: "نگرانی کرنے والا"
  },
  {
    n: 44,
    ar: "الْمُجِيبُ",
    tl: "al-Mujib",
    en: "The Responsive to Prayer",
    ur: "دعا قبول کرنے والا"
  },
  {
    n: 45,
    ar: "الْوَاسِعُ",
    tl: "al-Wasi'",
    en: "The All-Encompassing",
    ur: "وسعت والا"
  },
  {
    n: 46,
    ar: "الْحَكِيمُ",
    tl: "al-Hakim",
    en: "The All-Wise",
    ur: "حکمت والا"
  },
  {
    n: 47,
    ar: "الْوَدُودُ",
    tl: "al-Wadud",
    en: "The Most Loving",
    ur: "بہت محبت کرنے والا"
  },
  {
    n: 48,
    ar: "الْمَجِيدُ",
    tl: "al-Majid",
    en: "The Most Glorious",
    ur: "بڑی شان والا"
  },
  {
    n: 49,
    ar: "الْبَاعِثُ",
    tl: "al-Ba'ith",
    en: "The Resurrector",
    ur: "دوبارہ اٹھانے والا"
  },
  {
    n: 50,
    ar: "الشَّهِيدُ",
    tl: "ash-Shahid",
    en: "The Witness over all",
    ur: "ہر چیز پر گواہ"
  },
  {
    n: 51,
    ar: "الْحَقُّ",
    tl: "al-Haqq",
    en: "The Absolute Truth",
    ur: "سراپا حق"
  },
  {
    n: 52,
    ar: "الْوَكِيلُ",
    tl: "al-Wakil",
    en: "The Disposer of Affairs",
    ur: "کارساز"
  },
  {
    n: 53,
    ar: "الْقَوِيُّ",
    tl: "al-Qawiyy",
    en: "The Most Strong",
    ur: "بہت طاقت والا"
  },
  {
    n: 54,
    ar: "الْمَتِينُ",
    tl: "al-Matin",
    en: "The Firm, The Steadfast",
    ur: "نہایت مضبوط"
  },
  {
    n: 55,
    ar: "الْوَلِيُّ",
    tl: "al-Waliyy",
    en: "The Protecting Ally",
    ur: "حمایتی دوست"
  },
  {
    n: 56,
    ar: "الْحَمِيدُ",
    tl: "al-Hamid",
    en: "The Praiseworthy",
    ur: "تعریف کے لائق"
  },
  {
    n: 57,
    ar: "الْمُحْصِي",
    tl: "al-Muhsi",
    en: "The Enumerator of all",
    ur: "ہر چیز کا شمار رکھنے والا"
  },
  {
    n: 58,
    ar: "الْمُبْدِئُ",
    tl: "al-Mubdi'",
    en: "The Initiator of Creation",
    ur: "پہلی بار پیدا کرنے والا"
  },
  {
    n: 59,
    ar: "الْمُعِيدُ",
    tl: "al-Mu'id",
    en: "The Restorer",
    ur: "دوبارہ لوٹانے والا"
  },
  {
    n: 60,
    ar: "الْمُحْيِي",
    tl: "al-Muhyi",
    en: "The Giver of Life",
    ur: "زندگی دینے والا"
  },
  {
    n: 61,
    ar: "الْمُمِيتُ",
    tl: "al-Mumit",
    en: "The Bringer of Death",
    ur: "موت دینے والا"
  },
  {
    n: 62,
    ar: "الْحَيُّ",
    tl: "al-Hayy",
    en: "The Ever-Living",
    ur: "ہمیشہ زندہ"
  },
  {
    n: 63,
    ar: "الْقَيُّومُ",
    tl: "al-Qayyum",
    en: "The Sustainer of all existence",
    ur: "سب کو قائم رکھنے والا"
  },
  {
    n: 64,
    ar: "الْوَاجِدُ",
    tl: "al-Wajid",
    en: "The Perceiver, The Finder",
    ur: "پانے والا"
  },
  {
    n: 65,
    ar: "الْمَاجِدُ",
    tl: "al-Maajid",
    en: "The Noble, The Illustrious",
    ur: "بزرگی والا"
  },
  {
    n: 66,
    ar: "الْوَاحِدُ",
    tl: "al-Wahid",
    en: "The One",
    ur: "ایک"
  },
  {
    n: 67,
    ar: "الْأَحَدُ",
    tl: "al-Ahad",
    en: "The Uniquely One",
    ur: "یکتا"
  },
  {
    n: 68,
    ar: "الصَّمَدُ",
    tl: "as-Samad",
    en: "The Eternal Refuge of all",
    ur: "بے نیاز، سب کا سہارا"
  },
  {
    n: 69,
    ar: "الْقَادِرُ",
    tl: "al-Qadir",
    en: "The Capable",
    ur: "قدرت والا"
  },
  {
    n: 70,
    ar: "الْمُقْتَدِرُ",
    tl: "al-Muqtadir",
    en: "The Omnipotent Determiner",
    ur: "پوری قدرت رکھنے والا"
  },
  {
    n: 71,
    ar: "الْمُقَدِّمُ",
    tl: "al-Muqaddim",
    en: "The Expediter",
    ur: "آگے کرنے والا"
  },
  {
    n: 72,
    ar: "الْمُؤَخِّرُ",
    tl: "al-Mu'akhkhir",
    en: "The Delayer",
    ur: "پیچھے کرنے والا"
  },
  {
    n: 73,
    ar: "الْأَوَّلُ",
    tl: "al-Awwal",
    en: "The First",
    ur: "سب سے پہلا"
  },
  {
    n: 74,
    ar: "الْآخِرُ",
    tl: "al-Akhir",
    en: "The Last",
    ur: "سب سے آخری"
  },
  {
    n: 75,
    ar: "الظَّاهِرُ",
    tl: "az-Zahir",
    en: "The Manifest",
    ur: "ظاہر"
  },
  {
    n: 76,
    ar: "الْبَاطِنُ",
    tl: "al-Batin",
    en: "The Hidden, The Innermost",
    ur: "پوشیدہ"
  },
  {
    n: 77,
    ar: "الْوَالِي",
    tl: "al-Wali",
    en: "The Sole Governor",
    ur: "مالک و حاکم"
  },
  {
    n: 78,
    ar: "الْمُتَعَالِي",
    tl: "al-Muta'ali",
    en: "The Self-Exalted",
    ur: "سب سے برتر"
  },
  {
    n: 79,
    ar: "الْبَرُّ",
    tl: "al-Barr",
    en: "The Source of All Goodness",
    ur: "بھلائی کرنے والا"
  },
  {
    n: 80,
    ar: "التَّوَّابُ",
    tl: "at-Tawwab",
    en: "Ever-Accepting of Repentance",
    ur: "توبہ قبول کرنے والا"
  },
  {
    n: 81,
    ar: "الْمُنْتَقِمُ",
    tl: "al-Muntaqim",
    en: "The Avenger",
    ur: "بدلہ لینے والا"
  },
  {
    n: 82,
    ar: "الْعَفُوُّ",
    tl: "al-'Afuww",
    en: "The Pardoner",
    ur: "معاف کرنے والا"
  },
  {
    n: 83,
    ar: "الرَّؤُوفُ",
    tl: "ar-Ra'uf",
    en: "The Most Kind",
    ur: "نہایت شفیق"
  },
  {
    n: 84,
    ar: "مَالِكُ الْمُلْكِ",
    tl: "Malik al-Mulk",
    en: "Owner of All Sovereignty",
    ur: "ساری بادشاہی کا مالک"
  },
  {
    n: 85,
    ar: "ذُو الْجَلَالِ وَالْإِكْرَامِ",
    tl: "Dhul-Jalali wal-Ikram",
    en: "Possessor of Majesty and Honour",
    ur: "جلال اور عزت والا"
  },
  {
    n: 86,
    ar: "الْمُقْسِطُ",
    tl: "al-Muqsit",
    en: "The Equitable",
    ur: "انصاف کرنے والا"
  },
  {
    n: 87,
    ar: "الْجَامِعُ",
    tl: "al-Jami'",
    en: "The Gatherer",
    ur: "جمع کرنے والا"
  },
  {
    n: 88,
    ar: "الْغَنِيُّ",
    tl: "al-Ghaniyy",
    en: "The Self-Sufficient",
    ur: "بے نیاز"
  },
  {
    n: 89,
    ar: "الْمُغْنِي",
    tl: "al-Mughni",
    en: "The Enricher",
    ur: "غنی کر دینے والا"
  },
  {
    n: 90,
    ar: "الْمَانِعُ",
    tl: "al-Mani'",
    en: "The Withholder of Harm",
    ur: "روکنے والا"
  },
  {
    n: 91,
    ar: "الضَّارُّ",
    tl: "ad-Darr",
    en: "The Bringer of Adversity",
    ur: "نقصان پہنچانے والا"
  },
  {
    n: 92,
    ar: "النَّافِعُ",
    tl: "an-Nafi'",
    en: "The Bringer of Benefit",
    ur: "نفع دینے والا"
  },
  {
    n: 93,
    ar: "النُّورُ",
    tl: "an-Nur",
    en: "The Light",
    ur: "نور"
  },
  {
    n: 94,
    ar: "الْهَادِي",
    tl: "al-Hadi",
    en: "The Guide",
    ur: "ہدایت دینے والا"
  },
  {
    n: 95,
    ar: "الْبَدِيعُ",
    tl: "al-Badi'",
    en: "The Incomparable Originator",
    ur: "بے مثال پیدا کرنے والا"
  },
  {
    n: 96,
    ar: "الْبَاقِي",
    tl: "al-Baqi",
    en: "The Everlasting",
    ur: "ہمیشہ باقی رہنے والا"
  },
  {
    n: 97,
    ar: "الْوَارِثُ",
    tl: "al-Warith",
    en: "The Inheritor of All",
    ur: "سب کا وارث"
  },
  {
    n: 98,
    ar: "الرَّشِيدُ",
    tl: "ar-Rashid",
    en: "The Guide to the Right Path",
    ur: "سیدھی راہ دکھانے والا"
  },
  {
    n: 99,
    ar: "الصَّبُورُ",
    tl: "as-Sabur",
    en: "The Most Patient",
    ur: "بہت صبر والا"
  }
];
