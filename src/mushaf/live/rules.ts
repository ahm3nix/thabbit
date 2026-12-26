/** The groups a coloured mushaf shows. `tajweed.ts` works out which letter is in which. */
export type Rule =
  /** Madd of six counts. */
  | 'madd6'
  /** Madd of four or five. */
  | 'madd45'
  /** Madd of two, four or six, before a stop. */
  | 'madd246'
  /** A small letter's madd of two. */
  | 'madd2'
  /** Ghunnah: ikhfa, iqlab, idgham with ghunnah, and doubled noon and meem. */
  | 'ghunnah'
  /** Merged into the next letter, or written and not said. */
  | 'silent'
  /** Said heavy. */
  | 'heavy'
  | 'qalqalah';

export const RULES: Rule[] = ['madd6', 'madd45', 'madd246', 'madd2', 'ghunnah', 'silent', 'heavy', 'qalqalah'];
