import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface City {
  id: string;
  name: string;
  country: string;
  region: string;
  latitude: number;
  longitude: number;
  timezone: string;
  population: number;
  search: string;
}

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
let citiesPromise: Promise<City[]> | undefined;

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function getCities(): Promise<City[]> {
  if (!citiesPromise) {
    const dataDir = join(process.cwd(), 'data');
    citiesPromise = Promise.all([
      readFile(join(dataDir, 'cities1000.txt'), 'utf8'),
      readFile(join(dataDir, 'admin1CodesASCII.txt'), 'utf8'),
      readFile(join(dataDir, 'countryInfo.txt'), 'utf8'),
    ])
      .then(([text, regionsText, countriesText]) => {
        const regions = new Map<string, string>();
        for (const line of regionsText.split('\n')) {
          const [code, name] = line.split('\t');
          if (code && name) regions.set(code, name);
        }
        const countries = new Map<string, string>();
        const displayNames = new Map<string, Intl.DisplayNames>();
        for (const line of countriesText.split('\n')) {
          if (!line || line.startsWith('#')) continue;
          const fields = line.split('\t');
          const countryCode = fields[0];
          const languages = (fields[15] || '').split(',').filter(Boolean);
          const locale = Intl.DisplayNames.supportedLocalesOf(languages)[0];
          if (!countryCode || !locale) continue;
          if (!displayNames.has(locale)) {
            displayNames.set(locale, new Intl.DisplayNames([locale], { type: 'region' }));
          }
          const name = displayNames.get(locale)!.of(countryCode);
          if (name && name !== countryCode) countries.set(countryCode, name);
        }
        const cities: City[] = [];
        for (const line of text.split('\n')) {
          const fields = line.split('\t');
          if (fields.length < 19 || !fields[17]) continue;
          const [id, name, asciiName, , lat, lon, , , countryCode, , regionCode] = fields;
          const latitude = Number(lat);
          const longitude = Number(lon);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
          const englishCountry = countryNames.of(countryCode) ?? countryCode;
          const country = countries.get(countryCode) ?? englishCountry;
          const region = regions.get(`${countryCode}.${regionCode}`) ?? regionCode;
          cities.push({
            id, name, country, region, latitude, longitude,
            timezone: fields[17],
            population: Number(fields[14]),
            search: normalize(`${name} ${asciiName} ${region} ${regionCode} ${country} ${englishCountry} ${countryCode}`),
          });
        }
        if (!cities.length) throw new Error('GeoNames dataset contains no cities');
        return cities.sort((a, b) => b.population - a.population);
      })
      .catch((error: unknown) => {
        citiesPromise = undefined;
        throw error;
      });
  }
  return citiesPromise;
}

let cityIndexPromise: Promise<Map<string, City>> | undefined;

/** GeoNames id → city, built once from the same dataset as getCities(). */
export function getCityIndex(): Promise<Map<string, City>> {
  if (!cityIndexPromise) {
    cityIndexPromise = getCities()
      .then((cities) => new Map(cities.map((city) => [city.id, city])))
      .catch((error: unknown) => {
        cityIndexPromise = undefined;
        throw error;
      });
  }
  return cityIndexPromise;
}

export async function searchCities(query: string) {
  const words = normalize(query).trim().split(/\s+/);
  if (query.trim().length < 2) return [];
  return (await getCities())
    .filter((city) => words.every((word) => city.search.includes(word)))
    .slice(0, 50)
    .map(({ id, name, country, region }) => ({
      id,
      label: [name, region, country].filter(Boolean).join(', '),
    }));
}

/** `Jundiaí, São Paulo, Brasil` — the label the people CSV round-trips. */
export function cityLabel(city: Pick<City, 'name' | 'region' | 'country'>): string {
  return [city.name, city.region, city.country].filter(Boolean).join(', ');
}

export interface CityMatch {
  city: City;
  /** The query that produced the match; shorter than the input when words were dropped. */
  query: string;
}

function findCity(cities: City[], words: string[]): City | null {
  return cities.find((city) => words.every((word) => city.search.includes(word))) ?? null;
}

/**
 * Resolve a free-text place label to a city. Tries the whole label first, then
 * drops trailing words until something matches, so extra qualifiers
 * ("Jundiaí São Paulo Brasil") do not defeat the lookup. The result is sorted
 * by population, so the first match is the most populous candidate.
 */
export async function resolveCity(label: string): Promise<CityMatch | null> {
  const words = normalize(label.replace(/[,;]/g, ' ')).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  const cities = await getCities();
  for (let count = words.length; count >= 1; count--) {
    const query = words.slice(0, count).join(' ');
    if (query.length < 2) continue;
    const city = findCity(cities, words.slice(0, count));
    if (city) return { city, query };
  }
  return null;
}
