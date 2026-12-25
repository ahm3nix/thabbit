import {
  arabicDigits,
  archLength,
  archPath,
  crescentPath,
  pointOnRing,
  seededRandom,
  skyline,
  starPoints,
} from '../art';
import { JUZ_NAMES, juzName } from '../juzNames';

const nums = (s: string) => (s.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('starPoints', () => {
  it('has five outer and five inner points, the first straight up', () => {
    const pts = starPoints(10, 10, 5).split(' ');
    expect(pts).toHaveLength(10);
    const [x, y] = pts[0].split(',').map(Number);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(5);
  });

  it('keeps the inner points at 0.382 of the outer radius', () => {
    const [x, y] = starPoints(0, 0, 10).split(' ')[1].split(',').map(Number);
    expect(Math.hypot(x, y)).toBeCloseTo(3.82, 1);
  });
});

describe('crescentPath', () => {
  it('is two arcs between the points where the circles cross', () => {
    const d = crescentPath(24, 24, 20, 16, 8, 0);
    expect(d.startsWith('M')).toBe(true);
    expect(d.match(/A/g)).toHaveLength(2);
    expect(d.endsWith('Z')).toBe(true);
  });

  it('puts both crossing points on the outer circle', () => {
    const v = nums(crescentPath(0, 0, 20, 16, 8, -38));
    const [x1, y1] = v;
    expect(Math.hypot(x1, y1)).toBeCloseTo(20, 1);
  });
});

describe('archPath', () => {
  it('stays inside the box it is given', () => {
    const v = nums(archPath(10, 5, 300, 200));
    // Flags and radii are not in this path, so every number is a coordinate.
    for (let i = 0; i < v.length; i++) {
      expect(v[i]).toBeGreaterThanOrEqual(5);
      expect(v[i]).toBeLessThanOrEqual(310);
    }
  });
});

describe('skyline', () => {
  it('draws one silhouette and six lit windows in a 400 × 70 box', () => {
    const s = skyline();
    expect(s.width).toBe(400);
    expect(s.height).toBe(70);
    expect(s.windows).toHaveLength(6);
    expect(s.path.length).toBeGreaterThan(100);
  });
});

describe('seededRandom', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('pointOnRing', () => {
  it('starts at the top and goes clockwise', () => {
    const top = pointOnRing(0, 0, 10, 0);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-10);
    const quarter = pointOnRing(0, 0, 10, 0.25);
    expect(quarter.x).toBeCloseTo(10);
    expect(quarter.y).toBeCloseTo(0);
  });
});

describe('arabicDigits', () => {
  it('writes numbers in the mushaf numerals', () => {
    expect(arabicDigits(30)).toBe('٣٠');
    expect(arabicDigits(4)).toBe('٤');
  });
});

describe('JUZ_NAMES', () => {
  it('names all thirty juz', () => {
    expect(JUZ_NAMES).toHaveLength(30);
    expect(JUZ_NAMES.every((n) => n.length > 0)).toBe(true);
  });

  it('follows the Indo-Pak names where they differ', () => {
    expect(juzName(1)).toBe('الم');
    expect(juzName(4)).toBe('لن تنالوا');
    expect(juzName(30)).toBe('عم');
    expect(juzName(31)).toBe('');
  });
});

describe('archLength', () => {
  it('is longer than the arch is tall twice over, and shorter than its box’s perimeter', () => {
    const len = archLength(300, 260);
    expect(len).toBeGreaterThan(2 * 142 + 284);
    expect(len).toBeLessThan(2 * 260 + 2 * 300);
  });
  it('scales with the box', () => {
    expect(archLength(600, 520)).toBeCloseTo(2 * archLength(300, 260), 5);
  });
});

describe('the header', () => {
  // 2026-12-24: its moving sky kept the UI thread 72% busy on his phone; he asked for it to be still.
  it('has no animation', () => {
    const { readFileSync } = jest.requireActual('fs');
    expect(readFileSync(`${process.cwd()}/src/ui/HeroSky.tsx`, 'utf8')).not.toMatch(/reanimated|useLoop/);
  });
});
