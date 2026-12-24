import { urlFromNotification } from '../notificationUrl';

describe('urlFromNotification', () => {
  it('follows a path inside the app', () => {
    expect(urlFromNotification({ url: '/read?category=3' })).toBe('/read?category=3');
    expect(urlFromNotification({ url: '/dua/morning' })).toBe('/dua/morning');
  });

  it('refuses anything that leaves it, or is not a path', () => {
    for (const data of [
      { url: 'https://example.com' },
      { url: '//example.com/x' },
      { url: '/x?next=http://y' },
      { url: 'read' },
      { url: 3 },
      {},
      null,
      undefined,
      { url: `/${'a'.repeat(300)}` },
    ]) {
      expect(urlFromNotification(data)).toBeNull();
    }
  });
});
