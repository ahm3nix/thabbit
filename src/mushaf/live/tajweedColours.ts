import type { Rule } from './rules';

/** The colour of each rule on the white page and on the black one. Our own shades. */
export const TAJWEED_COLOURS: Record<'light' | 'dark', Record<Rule, string>> = {
  light: {
    madd6: '#8E1652', madd45: '#DB1F6E', madd246: '#E2691B', madd2: '#B07D00',
    ghunnah: '#168F43', silent: '#98A09C', heavy: '#1B5E94', qalqalah: '#1398D6',
  },
  dark: {
    madd6: '#E0559B', madd45: '#FF7DB0', madd246: '#FF9A52', madd2: '#F2C230',
    ghunnah: '#4FD07F', silent: '#7E8783', heavy: '#6FA8E8', qalqalah: '#5FD3FF',
  },
};
/**
 * The dark page's text when it is coloured. Its usual gold is too near the madd
 * colours to tell apart, so the text goes near-white and the markers take the gold.
 */
export const COLOURED_DARK = { ink: '#F3F1E8', marker: '#D9AF55' } as const;
