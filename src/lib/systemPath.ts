/**
 * Where a link from outside the app goes, before the router sees it — the
 * logic of `app/+native-intent.tsx`, pure so jest can hold it to its rules.
 *
 * `path` is the whole link, e.g. `thabbit://read?category=1&page=5`. Any web
 * page or app can send one, so it may choose a screen and nothing more:
 *
 * - A backup file tapped in a file manager arrives as its `content://`
 *   address and is sent to the backup screen, which checks it and asks before
 *   restoring. Only `content://`: a `file://` link could name a file inside
 *   the app, and a link that names the file itself (`…/backup?open=`) loses it,
 *   since a web page has no business raising that prompt.
 * - {@link INSIDE_ONLY} parameters are taken off every link. The app's own
 *   navigation sets them with `router.push` (`src/ui/NotificationTaps.tsx`)
 *   and never comes through here.
 *
 * **The link is rebuilt, not searched** (audit, 2026-12-31). Taking `category`
 * out by pattern missed `thabbit:read?category=1`, `///x/../read`, a value
 * holding `%26category=1` and the dev-client wrapper, all of which the router
 * reads as the reader with a category. What is returned is always
 * `/screen?name=value`, which the router uses as it stands
 * (`extractPathFromURL`), so nothing here is decoded a second time.
 *
 * Never throws: whatever cannot be read opens the app at its first screen.
 */
export function systemPath(path: string): string {
  try {
    if (/^content:\/\//i.test(path)) {
      return path.length > MAX_FILE_LINK ? HOME : `/settings/backup?open=${encodeURIComponent(path)}`;
    }
    return path.length > MAX_LINK ? HOME : rebuilt(path);
  } catch {
    return HOME;
  }
}

const HOME = '/';
/** Far past any link the app has; a very long one is only a way to keep it busy. */
const MAX_LINK = 2000;
/** A file's address can be long: every Arabic letter in its name is six characters. */
const MAX_FILE_LINK = 8000;

/** `category`/`from` make the reader record, `track` counts a hadith, `open` offers a file to restore. */
const INSIDE_ONLY = new Set(['category', 'from', 'track', 'open']);

function rebuilt(link: string): string {
  const [body] = link.split('#', 1);
  const at = body.indexOf('?');
  let where = at < 0 ? body : body.slice(0, at);
  // A web address names its server first; the app's own links name the screen there.
  where = where.replace(/^https?:\/\/[^/]*/i, '').replace(/^[a-z][a-z0-9+.-]*:/i, '');

  const parts: string[] = [];
  for (const raw of where.split(/[/\\]/)) {
    const part = decodeURIComponent(raw);
    // An encoded slash, or anything that is still encoded, is not a screen of ours.
    if (/[/\\?#%]/.test(part)) return HOME;
    if (part === '' || part === '.' || /^\(.*\)$/.test(part)) continue;
    if (part === '..') parts.pop();
    else parts.push(encodeURIComponent(part).replace(/%3A/g, ':'));
  }

  const kept: string[] = [];
  for (const pair of at < 0 ? [] : body.slice(at + 1).split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    let name: string;
    let value: string;
    try {
      name = plain(eq < 0 ? pair : pair.slice(0, eq)).trim();
      value = eq < 0 ? '' : plain(pair.slice(eq + 1));
    } catch {
      continue; // cannot be read, by us or by the router
    }
    if (!name || INSIDE_ONLY.has(name.toLowerCase())) continue;
    kept.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  }
  return `/${parts.join('/')}${kept.length ? `?${kept.join('&')}` : ''}`;
}

const plain = (s: string) => decodeURIComponent(s.replace(/\+/g, ' '));
