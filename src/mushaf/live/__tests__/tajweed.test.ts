import { LIVE_PAGES } from '../layout';
import type { Rule } from '../rules';
import { coloured, lineRules, pageRules } from '../tajweed';

/** The coloured letters of one ayah: each rule with the characters it covers, marks left off. */
function ayah(page: number, s: number, a: number) {
  const out: [Rule, string][] = [];
  for (const [w, rules] of pageRules(page - 1)) {
    if (w.s !== s || w.a !== a) continue;
    let last: Rule | null = null;
    [...w.w].forEach((ch, i) => {
      const r = rules[i];
      if (r && r === last) out[out.length - 1][1] += ch;
      else if (r) out.push([r, ch]);
      last = r;
    });
  }
  return out.map(([r, t]) => `${r}:${t.replace(/[^\u0621-\u064A\u0670\u0671\u06E2\u06E5\u06E6]/g, '')}`);
}

describe('tajweed colours', () => {
  it('marks al-Ikhlas as a coloured mushaf does', () => {
    expect(ayah(604, 112, 1)).toEqual(['heavy:ق', 'heavy:ل', 'qalqalah:د']);
    expect(ayah(604, 112, 4)).toEqual(['silent:ن', 'madd2:\u06E5', 'qalqalah:د\u06E2']);
  });

  it('marks ikhfa, the doubled noon and the madd before a stop', () => {
    expect(ayah(604, 113, 2)).toEqual(['ghunnah:ن', 'heavy:خ', 'qalqalah:ق']);
    expect(ayah(604, 114, 1)).toEqual(['heavy:ق', 'heavy:ر', 'silent:ل', 'ghunnah:ن', 'madd246:ا']);
  });

  it('reads a ra at the end of an ayah as stopped on, by what comes before it', () => {
    const ra = (page: number, s: number, a: number) => {
      const w = [...pageRules(page - 1)].filter(([x]) => x.s === s && x.a === a).at(-1)!;
      return w[1][[...w[0].w].lastIndexOf('ر')];
    };
    // Light: qadir, al-faqir, adh-dhikr, mustamirr.
    expect([ra(53, 3, 26), ra(335, 22, 28), ra(453, 38, 1), ra(528, 54, 2)]).toEqual([null, null, null, null]);
    // Heavy: an-nar, manshur, wa-nudhur, al-asr, khusr.
    expect([ra(51, 3, 10), ra(523, 52, 3), ra(529, 54, 16), ra(601, 103, 1), ra(601, 103, 2)]).toEqual(Array(5).fill('heavy'));
  });

  it('gives the ra of alif lam ra its heavy sound', () => {
    expect(ayah(208, 10, 1)[1]).toBe('heavy:ر');
  });

  it('gives the opening letters six counts', () => {
    expect(ayah(50, 3, 1)).toEqual(['madd6:لم']);
  });

  it('says noon clearly after the opening letter of al-Qalam', () => {
    expect(ayah(564, 68, 1)[1]).not.toBe('ghunnah:و');
  });

  it('keeps every letter: the coloured runs join back to the text, on every page', () => {
    for (let p = 0; p < LIVE_PAGES.length; p++) {
      for (const [w, rules] of pageRules(p)) {
        expect(rules).toHaveLength([...w.w].length);
        if (coloured(w.w, rules, (r) => r ?? 'ink').map((r) => r.text).join('') !== w.w) throw new Error(w.w);
      }
      for (const l of LIVE_PAGES[p]) {
        if (l.type === 'bism') expect(lineRules(l.line)).toHaveLength([...l.line].length);
      }
    }
  });

  it('leaves no madd of four or six at the end of an ayah, where one stops', () => {
    // 20:92 ends in a maddah that is only read when joining.
    expect(ayah(318, 20, 92).some((x) => x.startsWith('madd6'))).toBe(false);
  });
});
