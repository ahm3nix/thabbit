/**
 * The screen a tapped notification asks for, or null.
 *
 * Pure, so jest can hold it to the one rule that matters: only a path inside
 * this app. The notifications are the app's own and local, but a URL followed
 * blindly is a URL anything that ever lands in `data` can steer.
 */
export function urlFromNotification(data: unknown): string | null {
  const url = (data as { url?: unknown } | null | undefined)?.url;
  if (typeof url !== 'string') return null;
  if (!url.startsWith('/') || url.startsWith('//') || url.includes('://')) return null;
  if (url.length > 200) return null;
  return url;
}
