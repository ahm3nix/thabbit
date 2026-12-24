import { type DayStr } from './dates';
import { type Key, type Vars } from './i18n';

/**
 * The month's reading, as something you can send somebody.
 *
 * A backup is a restore format — a wall of JSON that means nothing to a human
 * and everything to the app. This is the other direction: a few lines a teacher,
 * a parent or a study partner can read in a message, which is the form in which
 * hifz has always been reported. Students hand in a register; this writes the
 * register out.
 *
 * **Plain text, deliberately.** It goes through the system share sheet, so it
 * has to survive WhatsApp, SMS, a notes app and being read aloud. No images, no
 * layout that breaks when the font is different, nothing that needs the app to
 * open it. The one piece of structure is a blank line between sections.
 *
 * Pure, and every word comes in through `tr`, so the summary is in whatever
 * language the app is in and the shape of it can be tested without a database.
 */

type Translate = (key: Key, vars?: Vars) => string;

export type SummaryCategory = {
  name: string;
  /** Pages of the tracked range covered this round, and how many there are. */
  done: number;
  total: number;
  /** New pages covered inside the window. */
  pagesInWindow: number;
  /** Forecast finish at the measured pace, or null when there is no pace yet. */
  finish: DayStr | null;
  /** Where the bookmark is, for the one line that says where they are up to. */
  page: number | null;
};

export type SummaryInput = {
  today: DayStr;
  /** The first day counted. The window is closed at `today`. */
  from: DayStr;
  /** Distinct pages logged across every category inside the window. */
  pages: number;
  /** Days inside the window with any reading on them. */
  days: number;
  streak: number;
  /** Both sides of the app, in the order they are shown. */
  categories: SummaryCategory[];
};

/**
 * Builds the message.
 *
 * `formatDay` is injected rather than imported so the caller's locale — which
 * `localeTag` already resolves — decides how a date reads, and so a test can
 * pin the output without depending on the Intl data the device happens to ship.
 *
 * A category with nothing read is still listed. Leaving it out would make the
 * summary flatter than the truth, and "nothing this month" about a category you
 * meant to be revising is the single most useful line on the page.
 */
export function buildSummary(
  input: SummaryInput,
  tr: Translate,
  formatDay: (day: DayStr) => string,
): string {
  const parts: string[] = [];

  parts.push(tr('summary.heading'));
  parts.push(
    tr('summary.window', { from: formatDay(input.from), to: formatDay(input.today) }),
  );

  parts.push('');
  parts.push(
    [
      tr('summary.pages', { count: input.pages }),
      tr('summary.days', { count: input.days }),
      tr('summary.streak', { count: input.streak }),
    ].join(' · '),
  );

  for (const c of input.categories) {
    parts.push('');
    parts.push(c.name);
    parts.push(
      c.total > 0
        ? tr('summary.progress', { done: c.done, total: c.total })
        : tr('summary.noRange'),
    );
    parts.push(tr('summary.inWindow', { count: c.pagesInWindow }));
    if (c.page !== null) parts.push(tr('summary.upTo', { page: c.page }));
    if (c.finish) parts.push(tr('summary.finish', { date: formatDay(c.finish) }));
  }

  parts.push('');
  parts.push(tr('summary.footer'));

  // A single trailing newline at most: some share targets add their own, and
  // two blank lines at the end of a message look like something went wrong.
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}
