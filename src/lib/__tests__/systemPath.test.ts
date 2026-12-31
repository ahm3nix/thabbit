import { systemPath } from '../systemPath';

/*
 * The router's own link reading, as it runs on the phone: the address is cut
 * to a path here, and the query is then parsed by `query-string`.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { extractExpoPathFromURL } = require('expo-router/build/fork/extractPathFromURL');
import queryString from 'query-string';

/** What the router would open for a link: the screen, and what it is given. */
function opened(link: string) {
  const path: string = extractExpoPathFromURL([], systemPath(link));
  const at = path.indexOf('?');
  return { screen: at < 0 ? path : path.slice(0, at), params: at < 0 ? {} : { ...queryString.parse(path.slice(at)) } };
}

describe('systemPath', () => {
  it('opens the screen a link names, with what it asks for', () => {
    expect(opened('thabbit://read?page=5&ayah=3')).toEqual({ screen: 'read', params: { page: '5', ayah: '3' } });
    expect(opened('thabbit://(tabs)/read?ayah=3')).toEqual({ screen: 'read', params: { ayah: '3' } });
    expect(opened('taahud://prayer')).toEqual({ screen: 'prayer', params: {} });
    expect(opened('thabbit://hadith/muslim/402.2')).toEqual({ screen: 'hadith/muslim/402.2', params: {} });
    expect(opened('thabbit://tafsir/2:255')).toEqual({ screen: 'tafsir/2:255', params: {} });
    expect(opened('thabbit://search?tab=hadith')).toEqual({ screen: 'search', params: { tab: 'hadith' } });
    expect(opened('/settings/theme')).toEqual({ screen: 'settings/theme', params: {} });
  });

  it.each([
    'thabbit://read?category=1&page=5',
    'thabbit:read?category=1&page=5',
    'thabbit:/read?category=1&page=5',
    'taahud:///read?from=x&page=5',
    'thabbit://read/?page=5&Category=1',
    'thabbit://read?c%61tegory=1&page=5',
    'thabbit://%72ead?category=1&page=5',
    'thabbit://./read?category=1&page=5',
    'thabbit:///x/../read?category=1&page=5',
    'thabbit:\\\\read?category=1&page=5',
    'https://x.example/read?category=1&page=5',
    'exp://read?category=1&page=5',
    'thabbit://read?+category=1&page=5',
    'thabbit://read?page=5#?category=1',
  ])('cannot make the reader record: %s', (link) => {
    expect(opened(link)).toEqual({ screen: 'read', params: { page: '5' } });
  });

  it('keeps a parameter hidden inside another as the text it is', () => {
    expect(opened('thabbit://read?page=5%26category=1').params).toEqual({ page: '5&category=1' });
    expect(opened('thabbit://read?page=5%2526category%253D1').params).not.toHaveProperty('category');
    expect(opened('thabbit://read?x=1&%2563ategory=1').params).not.toHaveProperty('category');
  });

  it('does not follow the development wrapper to another link', () => {
    const inner = encodeURIComponent('thabbit://read?category=1');
    const { screen, params } = opened(`thabbit://expo-development-client/?url=${inner}`);
    expect(screen).toBe('expo-development-client');
    expect(params).not.toHaveProperty('category');
  });

  it('cannot count a hadith or offer a file to restore', () => {
    expect(opened('thabbit://hadith/bukhari/7?track=1')).toEqual({ screen: 'hadith/bukhari/7', params: {} });
    expect(opened('thabbit://settings/backup?open=content://x/y')).toEqual({ screen: 'settings/backup', params: {} });
  });

  it('sends a tapped content:// file to the backup screen, but not a file:// one', () => {
    const file = 'content://x/y%20z.taahud';
    expect(opened(file)).toEqual({ screen: 'settings/backup', params: { open: file } });
    expect(opened('file:///data/x').screen).toBe('data/x');
  });

  it('opens the first screen for a link too long or impossible to read', () => {
    expect(systemPath(`thabbit://read?page=${'%ea'.repeat(2000)}`)).toBe('/');
    expect(systemPath(`content://x/${'a'.repeat(9000)}`)).toBe('/');
    expect(systemPath('%%%?&&==')).toBe('/');
    expect(systemPath('thabbit://read%2Fx?page=1')).toBe('/');
    expect(systemPath('')).toBe('/');
    expect(systemPath('thabbit://')).toBe('/');
    expect(opened('thabbit://read?%E0%A4%A=1&page=2').params).toEqual({ page: '2' });
  });
});
