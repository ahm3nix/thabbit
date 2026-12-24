/**
 * Splitting a list of ids into statement-sized batches.
 *
 * `inArray` binds one parameter per id, and SQLite caps how many a single
 * statement may carry. The bundled build's ceiling is far above `ID_BATCH`, but
 * the whole point of a scoped bulk operation is that the number is whatever the
 * user selected — a screen built for "clear every page I have ever logged"
 * should not have a cliff a little way past six hundred.
 *
 * Lives here rather than beside one caller because three of them need it now:
 * the bulk review delete, the scoped clear, and the schedule recompute.
 */
export const ID_BATCH = 400;

export function chunk<T>(ids: readonly T[], size: number = ID_BATCH): T[][] {
  if (size < 1) throw new RangeError(`chunk size must be at least 1, got ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push([...ids.slice(i, i + size)]);
  return out;
}
