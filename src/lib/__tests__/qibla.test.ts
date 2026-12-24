import { easeHeading, isFacing, normalize, qiblaBearing, turnBy } from '../qibla';

describe('qiblaBearing', () => {
  // Published great-circle bearings, to within a degree.
  it.each([
    ['Karachi', 24.8607, 67.0011, 267.7],
    ['London', 51.5074, -0.1278, 119.0],
    ['New York', 40.7128, -74.006, 58.5],
    ['Jakarta', -6.2088, 106.8456, 295.1],
  ])('points the right way from %s', (_name, lat, lng, expected) => {
    expect(Math.abs(qiblaBearing(lat, lng) - expected)).toBeLessThan(1);
  });
});

describe('turnBy', () => {
  it('turns the short way, right positive', () => {
    expect(turnBy(0, 90)).toBe(90);
    expect(turnBy(90, 0)).toBe(-90);
    expect(turnBy(350, 10)).toBe(20);
    expect(turnBy(10, 350)).toBe(-20);
  });

  it('never asks for more than half a turn', () => {
    for (let h = 0; h < 360; h += 15) {
      for (let b = 0; b < 360; b += 15) expect(Math.abs(turnBy(h, b))).toBeLessThanOrEqual(180);
    }
  });

  it('counts a few degrees off as facing', () => {
    expect(isFacing(266, 268)).toBe(true);
    expect(isFacing(258, 268)).toBe(false);
    expect(isFacing(358, 2)).toBe(true);
  });
});

describe('easeHeading', () => {
  it('eases across north instead of swinging through south', () => {
    const eased = easeHeading(359, 1, 0.5);
    expect(eased).toBeCloseTo(0, 5);
  });

  it('starts at the first reading', () => {
    expect(easeHeading(null, 370)).toBe(10);
  });
});

describe('normalize', () => {
  it('keeps degrees within a turn', () => {
    expect(normalize(-90)).toBe(270);
    expect(normalize(720)).toBe(0);
  });
});
