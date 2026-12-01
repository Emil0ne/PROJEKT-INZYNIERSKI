/**
 * Fakty o kraju liczone lokalnie (bez API): nazwy z wbudowanego Intl (dane CLDR),
 * waluta i strona ruchu drogowego z małych tabel. Do tego kurs NBP i różnica czasu.
 * Używane jako fallback, gdy backend (`GET /api/countries/{kod}`) jest niedostępny.
 */
import type { CountryFacts } from '../types/localInfo';

/** Waluty krajów – najczęstsze kierunki; kraj spoza tabeli po prostu nie pokazuje waluty. */
const CURRENCY_BY_COUNTRY: Record<string, string> = {
  ...Object.fromEntries(
    'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK AD MC SM VA ME XK'
      .split(' ')
      .map((c) => [c, 'EUR']),
  ),
  ...Object.fromEntries('US EC SV PR GU VI MH FM PW'.split(' ').map((c) => [c, 'USD'])),
  PL: 'PLN', GB: 'GBP', IM: 'GBP', JE: 'GBP', GG: 'GBP', GI: 'GIP', CH: 'CHF', LI: 'CHF', NO: 'NOK', SE: 'SEK',
  DK: 'DKK', FO: 'DKK', GL: 'DKK', IS: 'ISK', CZ: 'CZK', HU: 'HUF', RO: 'RON', MD: 'MDL', UA: 'UAH',
  BY: 'BYN', RU: 'RUB', RS: 'RSD', BA: 'BAM', MK: 'MKD', AL: 'ALL', TR: 'TRY', GE: 'GEL', AM: 'AMD',
  AZ: 'AZN', IL: 'ILS', JO: 'JOD', LB: 'LBP', EG: 'EGP', MA: 'MAD', TN: 'TND', AE: 'AED', SA: 'SAR',
  QA: 'QAR', OM: 'OMR', KW: 'KWD', BH: 'BHD', JP: 'JPY', CN: 'CNY', KR: 'KRW', TW: 'TWD', HK: 'HKD',
  MO: 'MOP', TH: 'THB', VN: 'VND', KH: 'KHR', LA: 'LAK', ID: 'IDR', MY: 'MYR', SG: 'SGD', PH: 'PHP',
  IN: 'INR', LK: 'LKR', NP: 'NPR', MV: 'MVR', KZ: 'KZT', UZ: 'UZS', KG: 'KGS', MN: 'MNT', AU: 'AUD',
  NZ: 'NZD', FJ: 'FJD', CA: 'CAD', MX: 'MXN', CU: 'CUP', DO: 'DOP', JM: 'JMD', CR: 'CRC', PA: 'PAB',
  GT: 'GTQ', CO: 'COP', PE: 'PEN', BO: 'BOB', CL: 'CLP', AR: 'ARS', UY: 'UYU', PY: 'PYG', BR: 'BRL',
  ZA: 'ZAR', NA: 'NAD', BW: 'BWP', KE: 'KES', TZ: 'TZS', UG: 'UGX', ET: 'ETB', NG: 'NGN', GH: 'GHS',
  SN: 'XOF', CV: 'CVE', MU: 'MUR', SC: 'SCR', MG: 'MGA',
};

/** Kraje i terytoria z ruchem lewostronnym (pozostałe – prawostronny). */
const LEFT_HAND_TRAFFIC = new Set(
  ('AG AI AU BB BD BM BN BS BT BW CC CK CX CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY ' +
    'LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ ' +
    'UG VC VG VI WS ZA ZM ZW')
    .split(' '),
);

const regionNames = new Intl.DisplayNames(['pl'], { type: 'region' });
const languageNames = new Intl.DisplayNames(['pl'], { type: 'language' });
const currencyNames = new Intl.DisplayNames(['pl'], { type: 'currency' });

/** Flaga kraju z flagcdn.com (flagi są w domenie publicznej). */
export const flagUrl = (code: string): string => `https://flagcdn.com/w80/${code.toLowerCase()}.png`;

/** Fakty o kraju bez API – działa dla dowolnego kodu ISO 3166-1 alfa-2. */
export function buildCountryFactsLocally(code: string): CountryFacts {
  const upper = code.toUpperCase();
  let language: string | undefined;
  try {
    // „Najbardziej prawdopodobny” język regionu wg CLDR, np. und-JP → ja.
    language = languageNames.of(new Intl.Locale(`und-${upper}`).maximize().language);
  } catch {
    language = undefined;
  }
  const currency = CURRENCY_BY_COUNTRY[upper];
  return {
    code: upper,
    name: regionNames.of(upper) ?? upper,
    flagUrl: flagUrl(upper),
    languages: language ? [language] : [],
    currencies: currency ? [{ code: currency, name: currencyNames.of(currency) ?? currency }] : [],
    drivingSide: LEFT_HAND_TRAFFIC.has(upper) ? 'left' : 'right',
  };
}

// ---------- kurs NBP ----------

export interface PlnRate {
  /** Ile złotych za 1 jednostkę waluty (kurs średni NBP). */
  rate: number;
  /** Data publikacji kursu 'YYYY-MM-DD'. */
  date: string;
}

interface NbpRateResponse {
  rates?: { mid?: number; effectiveDate?: string }[];
}

const rateCache = new Map<string, Promise<PlnRate | null>>();

const fetchNbpTable = async (table: 'a' | 'b', currency: string): Promise<PlnRate | null> => {
  const res = await fetch(`https://api.nbp.pl/api/exchangerates/rates/${table}/${currency.toLowerCase()}/?format=json`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`NBP HTTP ${res.status}`);
  const data = (await res.json()) as NbpRateResponse;
  const rate = data.rates?.[0];
  return rate?.mid && rate.effectiveDate ? { rate: rate.mid, date: rate.effectiveDate } : null;
};

/** Średni kurs NBP waluty do PLN (tabela A, a dla rzadszych walut tabela B); null dla PLN lub braku kursu. */
export function fetchPlnRate(currency: string): Promise<PlnRate | null> {
  const code = currency.toUpperCase();
  if (code === 'PLN') return Promise.resolve(null);
  const cached = rateCache.get(code);
  if (cached) return cached;
  const promise = fetchNbpTable('a', code).then((r) => r ?? fetchNbpTable('b', code));
  promise.catch(() => rateCache.delete(code));
  rateCache.set(code, promise);
  return promise;
}

// ---------- różnica czasu ----------

/** Przesunięcie strefy względem UTC w minutach w danym dniu (np. Europe/Warsaw latem → 120). */
const utcOffsetMinutes = (timeZone: string, at: Date): number | null => {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    if (!part || part === 'GMT') return 0;
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(part);
    if (!match) return null;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === '-' ? -minutes : minutes;
  } catch {
    return null;
  }
};

/** Różnica czasu celu względem Polski w godzinach (np. Tokio zimą → 8); null, gdy nie da się policzyć. */
export function hoursAheadOfPoland(timeZone: string, at: Date = new Date()): number | null {
  const there = utcOffsetMinutes(timeZone, at);
  const poland = utcOffsetMinutes('Europe/Warsaw', at);
  if (there == null || poland == null) return null;
  return (there - poland) / 60;
}

/** Czytelny opis różnicy czasu, np. „+8 h względem Polski”, „ten sam czas co w Polsce”. */
export function formatTimeDifference(hours: number): string {
  if (hours === 0) return 'ten sam czas co w Polsce';
  const abs = Math.abs(hours);
  const value = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',');
  return `${hours > 0 ? '+' : '−'}${value} h względem Polski`;
}
