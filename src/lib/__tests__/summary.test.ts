import { type DayStr } from '@/lib/dates';
import { translate, type Key, type Lang, type Vars } from '@/lib/i18n';
import { buildSummary, type SummaryInput } from '@/lib/summary';

const tr =
  (lang: Lang) =>
  (key: Key, vars?: Vars): string =>
    translate(lang, key, vars);

/** A fixed renderer, so the shape is pinned without depending on device Intl data. */
const day = (d: DayStr) => d;

const BASE: SummaryInput = {
  today: '2026-09-11' as DayStr,
  from: '2026-08-13' as DayStr,
  pages: 42,
  days: 21,
  streak: 6,
  categories: [
    {
      name: 'Sabaq',
      done: 18,
      total: 109,
      pagesInWindow: 18,
      finish: '2026-12-01' as DayStr,
      page: 22,
    },
  ],
};

describe('buildSummary', () => {
  it('names the window, the totals and every category', () => {
    const text = buildSummary(BASE, tr('en'), day);
    expect(text).toContain('2026-08-13 to 2026-09-11');
    expect(text).toContain('42 pages read');
    expect(text).toContain('on 21 days');
    expect(text).toContain('6 day streak');
    expect(text).toContain('Sabaq');
    expect(text).toContain('18 of 109 pages');
    expect(text).toContain('Up to page 22');
    expect(text).toContain('On course to finish 2026-12-01');
  });

  it('leaves out a forecast there is no pace for, rather than inventing one', () => {
    const text = buildSummary(
      { ...BASE, categories: [{ ...BASE.categories[0], finish: null }] },
      tr('en'),
      day,
    );
    expect(text).not.toContain('On course');
  });

  it('says so when a category has no range, rather than printing 0 of 0', () => {
    const text = buildSummary(
      { ...BASE, categories: [{ ...BASE.categories[0], total: 0, done: 0 }] },
      tr('en'),
      day,
    );
    expect(text).toContain('No range set');
    expect(text).not.toContain('0 of 0');
  });

  it('still lists a category with nothing read — the most useful line there is', () => {
    const text = buildSummary(
      { ...BASE, categories: [{ ...BASE.categories[0], name: 'Muraja', pagesInWindow: 0 }] },
      tr('en'),
      day,
    );
    expect(text).toContain('Muraja');
    expect(text).toContain('0 pages in this period');
  });

  it('holds together with no categories at all', () => {
    const text = buildSummary({ ...BASE, categories: [] }, tr('en'), day);
    expect(text).toContain('42 pages read');
    expect(text.trim()).toBe(text);
  });

  it('never runs three newlines together, and never ends on blank space', () => {
    for (const lang of ['en', 'ar', 'ur'] as Lang[]) {
      const text = buildSummary(BASE, tr(lang), day);
      expect(text).not.toMatch(/\n{3}/);
      expect(text).toBe(text.trimEnd());
    }
  });

  it('is written in the language the app is in', () => {
    const ar = buildSummary(BASE, tr('ar'), day);
    const ur = buildSummary(BASE, tr('ur'), day);
    expect(ar).toMatch(/[؀-ۿ]/);
    expect(ur).toMatch(/[؀-ۿ]/);
    expect(ar).not.toBe(ur);
    // The numbers stay Western in every language — see the note at the top of
    // i18n.ts on why a page number cannot leave that convention.
    expect(ar).toContain('42');
    expect(ur).toContain('42');
  });

  it('leaves no placeholder unfilled in any language', () => {
    for (const lang of ['en', 'ar', 'ur'] as Lang[]) {
      expect(buildSummary(BASE, tr(lang), day)).not.toMatch(/\{\w+\}/);
    }
  });
});
