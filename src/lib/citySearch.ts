/**
 * Finding a town by name, for when the phone's location will not come.
 *
 * Pure over the four strings `scripts/build-cities.py` writes, so jest can
 * hand it a small table; the real one is required lazily in `src/db/prayer.ts`
 * and split once, the first time somebody searches.
 */

export type City = {
  name: string;
  country: string;
  region: string;
  lat: number;
  lng: number;
  /** Arabic- or Urdu-script names, for matching and for showing beside the name. */
  aliases: string[];
};

export type CityTables = { cities: string; aliases: string; regions: string; countries: string };

type Row = { city: City; key: string; aliasKeys: string[] };

export type CityIndex = { rows: Row[]; countryName: (cc: string) => string };

/**
 * Folds what a person types to what the table holds: case, Latin accents, and
 * the Arabic letters that Arabic and Urdu keyboards write differently (ي/ی,
 * ك/ک, ه/ہ/ة, the hamza seats), with the vowel marks dropped.
 */
export function foldName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟ]/g, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[يىی]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[هہةۃھ]/g, 'ہ')
    .replace(/[ؤ]/g, 'و')
    .replace(/[-'’.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCityIndex(t: CityTables): CityIndex {
  const regions = t.regions.split('\n');
  const aliasLines = t.aliases.split('\n');
  const countries = new Map(t.countries.split('\n').map((l) => l.split('\t') as [string, string]));
  const rows = t.cities.split('\n').map((line, i) => {
    const [name, country, region, lat, lng] = line.split('\t');
    const aliases = aliasLines[i] ? aliasLines[i].split('|') : [];
    const city: City = { name, country, region: regions[Number(region)] ?? '', lat: Number(lat), lng: Number(lng), aliases };
    return { city, key: foldName(name), aliasKeys: aliases.map(foldName) };
  });
  return { rows, countryName: (cc) => countries.get(cc) ?? cc };
}

/**
 * The towns whose name starts with the query, then those with a word that
 * does, then any that merely contain it — each group largest first, because
 * the table is. Arabic-script names count as names.
 */
export function searchCities(index: CityIndex, query: string, limit = 30): City[] {
  const q = foldName(query);
  if (q.length < 2) return [];
  const starts: City[] = [];
  const words: City[] = [];
  const contains: City[] = [];
  for (const { city, key, aliasKeys } of index.rows) {
    const keys = [key, ...aliasKeys];
    if (keys.some((k) => k.startsWith(q))) starts.push(city);
    else if (keys.some((k) => k.includes(` ${q}`))) words.push(city);
    else if (keys.some((k) => k.includes(q))) contains.push(city);
    if (starts.length >= limit) break;
  }
  return [...starts, ...words, ...contains].slice(0, limit);
}

/** `24.86, 67.01` typed in the search box, for a place too small for the list. */
export function parseCoords(query: string): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(query);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** The listed town closest to a point, to name a fix the geocoder could not. */
export function nearestCity(index: CityIndex, lat: number, lng: number): City | null {
  let best: City | null = null;
  let bestD = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const { city } of index.rows) {
    const d = (city.lat - lat) ** 2 + ((city.lng - lng) * k) ** 2;
    if (d < bestD) {
      bestD = d;
      best = city;
    }
  }
  // Past about half a degree it is not "this town" any more.
  return bestD < 0.25 ? best : null;
}
