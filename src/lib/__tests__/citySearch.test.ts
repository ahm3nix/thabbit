import { buildCityIndex, foldName, nearestCity, parseCoords, searchCities } from '../citySearch';

const index = buildCityIndex({
  cities: [
    'Karachi\tPK\t0\t24.86\t67.01',
    'Lahore\tPK\t1\t31.56\t74.35',
    'Hyderabad\tIN\t2\t17.38\t78.46',
    'Hyderabad\tPK\t0\t25.39\t68.37',
    'Dera Ghazi Khan\tPK\t1\t30.05\t70.63',
  ].join('\n'),
  aliases: ['کراچی|كراتشي', 'لاہور', '', 'حیدرآباد', ''].join('\n'),
  regions: ['Sindh', 'Punjab', 'Telangana'].join('\n'),
  countries: ['PK\tPakistan', 'IN\tIndia'].join('\n'),
});

describe('searchCities', () => {
  it('finds by the start of the name, in table order', () => {
    expect(searchCities(index, 'hyder').map((c) => c.country)).toEqual(['IN', 'PK']);
    expect(searchCities(index, 'lah')[0]).toMatchObject({ name: 'Lahore', region: 'Punjab', lat: 31.56 });
  });

  it('finds by a later word, then anywhere', () => {
    expect(searchCities(index, 'ghazi').map((c) => c.name)).toEqual(['Dera Ghazi Khan']);
    expect(searchCities(index, 'rach').map((c) => c.name)).toEqual(['Karachi']);
  });

  it('matches Urdu and Arabic spellings of the same name', () => {
    expect(searchCities(index, 'کراچی')[0].name).toBe('Karachi');
    // Arabic ي and ك typed against the Urdu ی and ک in the table.
    expect(searchCities(index, 'كراچي')[0].name).toBe('Karachi');
    expect(searchCities(index, 'حيدر')[0]).toMatchObject({ name: 'Hyderabad', country: 'PK' });
  });

  it('waits for two letters', () => {
    expect(searchCities(index, 'k')).toEqual([]);
  });

  it('names countries', () => {
    expect(index.countryName('PK')).toBe('Pakistan');
    expect(index.countryName('ZZ')).toBe('ZZ');
  });
});

describe('foldName', () => {
  it('drops accents and case', () => {
    expect(foldName('  São  Paulo ')).toBe('sao paulo');
  });
});

describe('parseCoords', () => {
  it('reads a typed pair', () => {
    expect(parseCoords('24.86, 67.01')).toEqual({ lat: 24.86, lng: 67.01 });
    expect(parseCoords('-33.9 18.4')).toEqual({ lat: -33.9, lng: 18.4 });
  });
  it('refuses names and impossible places', () => {
    expect(parseCoords('Karachi')).toBeNull();
    expect(parseCoords('95, 10')).toBeNull();
  });
});

describe('nearestCity', () => {
  it('names a nearby fix, and nothing far from any town', () => {
    expect(nearestCity(index, 24.9, 67.1)?.name).toBe('Karachi');
    expect(nearestCity(index, 0, 0)).toBeNull();
  });
});
