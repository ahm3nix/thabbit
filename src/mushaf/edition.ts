/** The public build's mushaf: DigitalKhatt's Madina mushaf, drawn as text. See `edition.ts`. */
export const MUSHAF_EDITION: Readonly<Record<'en' | 'ar' | 'ur', string>> = {
  en: 'Madina mushaf (DigitalKhatt)',
  ar: 'مصحف المدينة (الخط الرقمي)',
  ur: 'مدینہ مصحف (ڈیجیٹل خط)',
};

export const APP_NAME: Readonly<Record<'en' | 'ar' | 'ur', string>> = {
  en: 'Thabbit',
  ar: 'ثبّت',
  ur: 'ثبّت',
};

export const READER_GROUND: Readonly<{ light: string | null; dark: string | null }> = { light: '#FFFFFF', dark: '#000000' };

/** The gold line down the gutter between the two pages of a spread (the user's ask, 2026-12-27). */
export const SPINE_LINE: Readonly<{ light: string | null; dark: string | null }> = { light: '#BC8A30', dark: '#D9AF55' };

export const IS_PUBLIC_EDITION: boolean = true;

export const APP_SCHEME: string = 'thabbit';

export const SPOKEN_REMINDERS: boolean = false;
