import { DAILY_SECTIONS, meaningOf, virtueOf } from '../dailyDuas';
import { parseSourceRefs } from '../sourceRefs';

const all = DAILY_SECTIONS.flatMap((s) => s.items);

describe('daily duas', () => {
  it('opens, from its first reference, the hadith or ayah the text was cut from', () => {
    for (const d of all) {
      if (d.book === 'quran') {
        const [surah, ayah] = d.num.split(':').map(Number);
        expect(parseSourceRefs(d.src).find((s) => s.kind === 'ayah')).toMatchObject({ surah, ayah });
        continue;
      }
      const first = parseSourceRefs(d.src).find((s) => s.kind === 'hadith');
      expect(first).toMatchObject({ kind: 'hadith', book: d.book, num: d.num });
    }
  });

  it('opens with Sayyid al-Istighfar, not the toilet (his ask, 2026-11-29)', () => {
    expect(DAILY_SECTIONS[0].id).toBe('forgiven');
    expect(DAILY_SECTIONS[0].items[0].id).toBe('sayyid');
    expect(DAILY_SECTIONS[1].id).toBe('toilet');
  });

  it("teaches how to make du'a: praise, then blessings, then the asking (Abū Dāwūd 1481)", () => {
    const sec = DAILY_SECTIONS.find((s) => s.id === 'makingDua')!;
    expect(sec.items.map((i) => i.id)).toEqual([
      'duaPraise', 'duaTahlil', 'duaDurood', 'duaGreatestName', 'duaYunus', 'duaIstighfar', 'duaClose',
    ]);
    expect(sec.guide?.length).toBeGreaterThan(5);
    for (const d of sec.items) for (const lang of ['en', 'ur'] as const) expect(meaningOf(d, lang)).toBeTruthy();
  });

  it("has Hasbunallah under Worry and distress, with a meaning in both editions (his ask, 2026-12-26)", () => {
    const d = DAILY_SECTIONS.find((s) => s.id === 'worry')!.items.find((i) => i.id === 'hasbunallah')!;
    expect(d.ar.normalize('NFC')).toBe('حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ'.normalize('NFC'));
    for (const lang of ['en', 'ur'] as const) {
      expect(meaningOf(d, lang)?.own).toBe(true);
      expect(virtueOf(d, lang)).toBeTruthy();
    }
  });

  it('gives every guide reference something to tap, and the janazah both ways', () => {
    for (const sec of DAILY_SECTIONS) {
      for (const step of sec.guide ?? []) {
        for (const src of [step.src, ...(step.ways ?? []).map((w) => w.src)]) {
          if (src) expect(parseSourceRefs(src).every((seg) => seg.kind !== 'text' || /^[\s·]*$/.test(seg.text))).toBe(true);
        }
        expect(Boolean(step.t) !== Boolean(step.ways)).toBe(true);
      }
    }
    const janazah = DAILY_SECTIONS.find((s) => s.id === 'funeral')!;
    expect(janazah.guide?.filter((s) => s.ways?.length === 2)).toHaveLength(3);
    expect(DAILY_SECTIONS.find((s) => s.id === 'toilet')?.guide?.length).toBeGreaterThan(0);
  });

  it('has a unique id, an Arabic line and a count for every du\'a', () => {
    expect(new Set(all.map((d) => d.id)).size).toBe(all.length);
    for (const d of all) {
      expect(d.ar.length).toBeGreaterThan(3);
      expect(d.n).toBeGreaterThan(0);
    }
  });

  it('shows Arabic readers no meaning, and falls back to English for Urdu', () => {
    const d = all[0];
    expect(meaningOf(d, 'ar')).toBeUndefined();
    expect(virtueOf(d, 'ar')).toBeUndefined();
    expect(meaningOf({ ...d, ur: undefined }, 'ur')?.text).toBe(d.en);
  });

  it('marks a meaning in our own words as ours', () => {
    const sayyid = all.find((d) => d.id === 'sayyid');
    expect(meaningOf(sayyid!, 'en')?.own).toBe(true);
    const toilet = all.find((d) => d.id === 'toiletIn');
    // The public build drops the source's English, so there is no meaning to mark there.
    expect(meaningOf(toilet!, 'en')?.own ?? false).toBe(false);
  });
});
