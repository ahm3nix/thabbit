import { fillPageWidth, fillScreen, fitSpread, isLandscape, sizeClassOf, toolbarMetrics } from '../layout';
import { freezesLandscape } from '../useReaderOrientation';
import { isDualPage, nextPageMode } from '@/state/readerPrefs';

/** Real devices, so the breakpoints are checked against hardware not guesses. */
const PHONE_PORTRAIT = { w: 360, h: 780 };
const PHONE_LANDSCAPE = { w: 780, h: 360 };
const TABLET_PORTRAIT = { w: 800, h: 1280 };
const TABLET_LANDSCAPE = { w: 1280, h: 800 };

describe('sizeClassOf', () => {
  it('calls a phone held upright compact', () => {
    expect(sizeClassOf(PHONE_PORTRAIT.w)).toBe('compact');
  });

  it('calls a phone on its side or a small tablet medium', () => {
    expect(sizeClassOf(PHONE_LANDSCAPE.w)).toBe('medium');
    expect(sizeClassOf(TABLET_PORTRAIT.w)).toBe('medium');
  });

  it('calls a tablet on its side expanded', () => {
    expect(sizeClassOf(TABLET_LANDSCAPE.w)).toBe('expanded');
  });

  it('switches exactly on the breakpoints', () => {
    expect(sizeClassOf(599)).toBe('compact');
    expect(sizeClassOf(600)).toBe('medium');
    expect(sizeClassOf(839)).toBe('medium');
    expect(sizeClassOf(840)).toBe('expanded');
  });
});

describe('isLandscape', () => {
  it('is true only when wider than tall', () => {
    expect(isLandscape(PHONE_LANDSCAPE.w, PHONE_LANDSCAPE.h)).toBe(true);
    expect(isLandscape(PHONE_PORTRAIT.w, PHONE_PORTRAIT.h)).toBe(false);
    expect(isLandscape(500, 500)).toBe(false);
  });
});

describe('toolbarMetrics', () => {
  it('grows the tap target as the screen grows', () => {
    const compact = toolbarMetrics('compact');
    const medium = toolbarMetrics('medium');
    const expanded = toolbarMetrics('expanded');
    expect(compact.button).toBeLessThan(medium.button);
    expect(medium.button).toBeLessThan(expanded.button);
  });

  it('only captions the buttons once there is room', () => {
    expect(toolbarMetrics('compact').labels).toBe(false);
    expect(toolbarMetrics('medium').labels).toBe(true);
    expect(toolbarMetrics('expanded').labels).toBe(true);
  });

  it('keeps every tap target at least 34dp', () => {
    for (const size of ['compact', 'medium', 'expanded'] as const) {
      expect(toolbarMetrics(size).button).toBeGreaterThanOrEqual(34);
    }
  });
});

/**
 * The app decides the page count from the orientation unless told otherwise —
 * turning the phone sideways is the gesture that asks for a spread.
 */
describe('isDualPage', () => {
  it('follows the device on auto', () => {
    expect(isDualPage('auto', true)).toBe(true);
    expect(isDualPage('auto', false)).toBe(false);
  });

  it('stays on a spread upright in both overrides', () => {
    // The point of both: holding the phone straight must not drop to one page.
    // `single` was removed, because auto already gives one page upright, so
    // forcing it could never differ from auto.
    for (const mode of ['dual', 'locked'] as const) {
      expect(isDualPage(mode, false)).toBe(true);
      expect(isDualPage(mode, true)).toBe(true);
    }
  });
});

/**
 * The button is a state machine, not a ring: Locked freezes the screen, so it is
 * only reachable deliberately, and only from sideways. The user was explicit
 * that it must never arrive on its own.
 */
describe('nextPageMode', () => {
  it('offers two pages upright, where it is the only useful override', () => {
    expect(nextPageMode('auto', false)).toBe('dual');
  });

  it('skips two pages sideways, where it would change nothing', () => {
    // Sideways, auto already draws a spread and neither mode touches rotation,
    // so offering 'dual' there is a tap that does nothing on screen.
    expect(nextPageMode('auto', true)).toBe('locked');
    expect(nextPageMode('dual', true)).toBe('locked');
  });

  it('skips Locked entirely when upright', () => {
    // Freezing the screen upright would strand two pages in a shape they do not
    // fit, so this edge must never produce 'locked'.
    expect(nextPageMode('dual', false)).toBe('auto');
  });

  it('returns to auto from Locked either way up', () => {
    expect(nextPageMode('locked', true)).toBe('auto');
    expect(nextPageMode('locked', false)).toBe('auto');
  });

  it('never offers a mode that looks the same as the current one', () => {
    // The rule behind the shape: a tap must always change what you see.
    for (const mode of ['auto', 'dual', 'locked'] as const) {
      for (const landscape of [true, false]) {
        const next = nextPageMode(mode, landscape);
        expect(next).not.toBe(mode);
        // Sideways every mode shows two pages, so the only honest difference
        // left is whether rotation is frozen.
        if (landscape) {
          expect(freezesLandscape(next)).not.toBe(freezesLandscape(mode));
        }
      }
    }
  });
});

/**
 * The phone's rotation switch is the boss. Only Locked may overrule it, and only
 * because the user turns Locked on themselves.
 *
 * This pins a bug that shipped: `dual` once forced landscape on entry and handed
 * rotation back once the *window* was landscape — which span forever, since the
 * window went landscape from that very lock rather than from anyone turning the
 * phone. Any future "helpfully rotate for the user" idea has to fail here first.
 */
describe('freezesLandscape', () => {
  it('leaves rotation to the phone unless locked', () => {
    expect(freezesLandscape('auto')).toBe(false);
    expect(freezesLandscape('dual')).toBe(false);
  });

  it('freezes only in Locked', () => {
    expect(freezesLandscape('locked')).toBe(true);
  });

  it('never depends on anything but the mode', () => {
    // No orientation argument exists, by design: taking one is what made the
    // policy feed back into itself and spin the screen forever.
    expect(freezesLandscape).toHaveLength(1);
  });
});

const ASPECT = 901 / 1476;

/**
 * Filling the width is the reader's only sizing, since Fit was dropped. These
 * assert it really does use every pixel of width, that it never crops sideways,
 * and quantify what it costs vertically.
 */
describe('fillPageWidth', () => {
  it('uses every pixel of width', () => {
    expect(fillPageWidth(TABLET_LANDSCAPE.w, ASPECT, 1, 0).w).toBe(TABLET_LANDSCAPE.w);
    const spread = fillPageWidth(TABLET_LANDSCAPE.w, ASPECT, 2, 8);
    expect(spread.w * 2 + 8).toBeCloseTo(TABLET_LANDSCAPE.w, 6);
  });

  it('keeps the page aspect ratio', () => {
    const fit = fillPageWidth(PHONE_LANDSCAPE.w, ASPECT, 2, 4);
    expect(fit.w / fit.h).toBeCloseTo(ASPECT, 10);
  });

  it('never crops sideways, whatever the screen', () => {
    for (const { w } of [PHONE_PORTRAIT, PHONE_LANDSCAPE, TABLET_PORTRAIT, TABLET_LANDSCAPE]) {
      for (const pages of [1, 2] as const) {
        const fill = fillPageWidth(w, ASPECT, pages, 4);
        expect(fill.w * pages).toBeLessThanOrEqual(w + 0.001);
      }
    }
  });

  it('overflows the screen vertically, which is why the caller must scroll', () => {
    const fill = fillPageWidth(PHONE_LANDSCAPE.w, ASPECT, 2, 4);
    expect(fill.h).toBeGreaterThan(PHONE_LANDSCAPE.h);
  });

  it('still shows a whole page upright without scrolling', () => {
    // What removing Fit cost, quantified: upright a page is width-limited
    // anyway, so it fills the screen edge to edge *and* fits top to bottom.
    // Nothing was lost in portrait — only sideways does filling overflow.
    const fill = fillPageWidth(PHONE_PORTRAIT.w, ASPECT, 1, 0);
    expect(fill.w).toBe(PHONE_PORTRAIT.w);
    expect(fill.h).toBeLessThanOrEqual(PHONE_PORTRAIT.h);
  });

  it('is zero before the box has been measured', () => {
    expect(fillPageWidth(0, ASPECT, 1, 0)).toEqual({ w: 0, h: 0 });
  });

  it('is zero before the box has been measured', () => {
    expect(fillPageWidth(0, ASPECT, 2, 4)).toEqual({ w: 0, h: 0 });
  });
});

describe('fitSpread', () => {
  it('fills a sideways screen edge to edge, widening the pages rather than scrolling', () => {
    const fit = fitSpread(PHONE_LANDSCAPE.w, PHONE_LANDSCAPE.h, ASPECT, 4);
    expect(fit.h).toBe(PHONE_LANDSCAPE.h);
    expect(fit.w * 2 + 4).toBeCloseTo(PHONE_LANDSCAPE.w);
    expect(fit.w / fit.h).toBeGreaterThan(ASPECT);
  });

  it('keeps the true shape upright, where two pages are width-limited already', () => {
    expect(fitSpread(PHONE_PORTRAIT.w, PHONE_PORTRAIT.h, ASPECT, 4)).toEqual(fillPageWidth(PHONE_PORTRAIT.w, ASPECT, 2, 4));
  });
});

describe('fillScreen', () => {
  // A 360 × 800 phone: the page's own height is 579, and 746 is free of the cutout.
  it('makes a page as tall as the room it has', () => {
    expect(fillScreen(579, 746, 1.35)).toBe(746);
  });
  it('never makes one shorter than its own shape', () => {
    expect(fillScreen(579, 520, 1.35)).toBe(579);
  });
  it('stops before the lines drift apart, and never stretches a scan', () => {
    expect(fillScreen(579, 1200, 1.35)).toBeCloseTo(579 * 1.35);
    expect(fillScreen(579, 746, 1)).toBe(579);
  });
});
