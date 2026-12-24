import { systemPath } from '../systemPath';

describe('systemPath', () => {
  it('takes the recording parameters off a link to the reader', () => {
    expect(systemPath('thabbit://read?category=1&page=5')).toBe('thabbit://read?page=5');
    expect(systemPath('taahud:///read?from=x')).toBe('taahud:///read');
    expect(systemPath('thabbit://read?c%61tegory=1')).toBe('thabbit://read');
    expect(systemPath('thabbit://(tabs)/read?category=2&ayah=3')).toBe('thabbit://(tabs)/read?ayah=3');
    expect(systemPath('thabbit://read/?page=5&Category=1')).toBe('thabbit://read/?page=5');
  });

  it('leaves everything else as it was', () => {
    expect(systemPath('thabbit://read?page=5&ayah=3')).toBe('thabbit://read?page=5&ayah=3');
    expect(systemPath('thabbit://prayer')).toBe('thabbit://prayer');
    expect(systemPath('thabbit://reader?category=1')).toBe('thabbit://reader?category=1');
    expect(systemPath('thabbit://hadith/bukhari/7?category=1')).toBe('thabbit://hadith/bukhari/7?category=1');
  });

  it('sends a tapped content:// file to the backup screen, but not a file:// one', () => {
    expect(systemPath('content://x/y.taahud')).toBe(`/settings/backup?open=${encodeURIComponent('content://x/y.taahud')}`);
    expect(systemPath('file:///data/x')).toBe('file:///data/x');
  });

  it('never throws', () => {
    expect(systemPath('%%%?&&==')).toBe('%%%?&&==');
    expect(systemPath('')).toBe('');
    expect(systemPath('thabbit://read?%E0%A4%A=1&category=2')).toBe('thabbit://read?%E0%A4%A=1');
  });
});
