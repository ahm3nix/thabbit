/**
 * Where a link from outside the app goes, before the router sees it — the
 * logic of `app/+native-intent.tsx`, pure so jest can hold it to its rules.
 *
 * `path` is the whole link, e.g. `thabbit://read?category=1&page=5`.
 *
 * - A backup file tapped in a file manager arrives as its `content://`
 *   address and is sent to the backup screen, which checks it and asks before
 *   restoring. Only `content://`: a `file://` link could name a file inside
 *   the app, and a web page has no business raising that prompt.
 * - A link to the reader loses `category` and `from`. Those make the reader
 *   record, and only the app's own navigation may ask for that — reminder
 *   taps use `router.push` (`src/ui/NotificationTaps.tsx`) and never come
 *   through here. Everything else in the link is kept exactly as written.
 *
 * Never throws: whatever goes wrong, the link is returned as given.
 */
export function systemPath(path: string): string {
  try {
    if (/^content:\/\//i.test(path)) return `/settings/backup?open=${encodeURIComponent(path)}`;
    return stripRecording(path);
  } catch {
    return path;
  }
}

/** Parameters that make the reader record into a category. */
const RECORDING = new Set(['category', 'from']);

/** `scheme://read`, `scheme:///read`, `scheme://read/`, `scheme://(tabs)/read`, or the same without a scheme. */
const READ = /^((?:[a-z][a-z0-9+.-]*:\/\/)?\/*(?:\(tabs\)\/)?read\/?)\?(.*)$/i;

function stripRecording(path: string): string {
  const hash = path.indexOf('#');
  const body = hash < 0 ? path : path.slice(0, hash);
  const tail = hash < 0 ? '' : path.slice(hash);
  const m = READ.exec(body);
  if (!m) return path;
  const kept = m[2].split('&').filter((pair) => {
    if (!pair) return false;
    const raw = pair.split('=')[0].replace(/\+/g, ' ');
    let name: string;
    try {
      name = decodeURIComponent(raw);
    } catch {
      name = raw;
    }
    return !RECORDING.has(name.trim().toLowerCase());
  });
  return (kept.length ? `${m[1]}?${kept.join('&')}` : m[1]) + tail;
}
