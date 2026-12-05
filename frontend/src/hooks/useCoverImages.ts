import { useEffect, useState } from 'react';
import type { TripSummary } from '../types/trip';

/**
 * Zastępcze okładki podróży z Wikipedii – dla podróży bez zdjęcia (np. utworzonych w kreatorze).
 * Tylko do wyświetlania: niczego nie zapisujemy w podróży ani nie wysyłamy do API.
 *
 * Licencje: bierzemy WYŁĄCZNIE pliki z Wikimedia Commons (wolne licencje: CC BY, CC BY-SA, domena
 * publiczna). Pliki lokalne Wikipedii (często „non-free”, np. loga, plakaty) i oznaczone jako NonFree
 * odrzucamy. Do każdej okładki pobieramy autora i licencję – interfejs pokazuje je przy zdjęciu
 * (ikonka ⓘ), bo CC BY / CC BY-SA wymagają uznania autorstwa.
 *
 * Szukamy po pierwszym członie lokalizacji („Barcelona, Hiszpania” → „Barcelona”), najpierw w polskiej,
 * potem w angielskiej Wikipedii. Wyniki (także „brak zdjęcia”) trzymamy w sessionStorage.
 */

export interface CoverImage {
  url: string;
  /** Autor zdjęcia (dla okładek z Wikimedia Commons). */
  author?: string;
  /** Skrót licencji, np. „CC BY-SA 4.0”. */
  license?: string;
  licenseUrl?: string;
  /** Strona pliku na Wikimedia Commons. */
  sourceUrl?: string;
}

// v3: okładki z autorem i licencją (v2 trzymał same adresy – bez danych do podpisu)
const CACHE_KEY = 'ta.coverCache.v3';
const memory = new Map<string, CoverImage | null>(readCache());

function readCache(): [string, CoverImage | null][] {
  try {
    return Object.entries(JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, CoverImage | null>);
  } catch {
    return [];
  }
}

function writeCache() {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(memory)));
  } catch {
    /* brak miejsca / tryb prywatny – trudno, pobierzemy ponownie */
  }
}

const pending = new Map<string, Promise<CoverImage | null>>();

/** Nazwa pliku z adresu Commons (…/wikipedia/commons/thumb/8/8d/Plik.jpg/330px-Plik.jpg → Plik.jpg); null dla plików spoza Commons. */
const commonsFileName = (url: string): string | null => {
  const match = /\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
};

/** Tekst bez znaczników HTML (pole Artist w Commons bywa linkiem do profilu autora). */
const plainText = (html: string): string =>
  (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();

interface CommonsMeta {
  Artist?: { value?: string };
  LicenseShortName?: { value?: string };
  LicenseUrl?: { value?: string };
  NonFree?: { value?: string };
}

/** Autor i licencja pliku z Commons; null, gdy plik nie jest wolny albo brak danych o licencji. */
async function fetchCommonsLicense(fileName: string): Promise<Omit<CoverImage, 'url'> | null> {
  const params = new URLSearchParams({
    action: 'query',
    titles: `File:${fileName}`,
    prop: 'imageinfo',
    iiprop: 'extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|NonFree',
    format: 'json',
    origin: '*',
  });
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error(`Commons ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, { imageinfo?: { extmetadata?: CommonsMeta }[] }> } };
  const meta = Object.values(data.query?.pages ?? {})[0]?.imageinfo?.[0]?.extmetadata;
  const license = meta?.LicenseShortName?.value?.trim();
  if (!meta || !license || meta.NonFree?.value === 'true') return null;
  // Przy kolażach pole autora bywa odsyłaczem („wyżej”, „see above”) – wtedy wskazujemy stronę pliku
  const artist = plainText(meta.Artist?.value ?? '').slice(0, 120);
  const isReference = artist.length < 3 || /^(zob\.?\s*|patrz\s*)?(wyżej|powyżej|see above|above|unknown|nieznany)\.?$/i.test(artist);
  return {
    author: isReference ? 'autorzy na stronie pliku' : artist,
    license,
    licenseUrl: meta.LicenseUrl?.value,
    sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName.replace(/ /g, '_'))}`,
  };
}

async function fetchSummaryImage(lang: 'pl' | 'en', title: string): Promise<CoverImage | null> {
  const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
  if (res.status === 404) return null; // nie ma takiej strony – to pewna odpowiedź, można ją zapamiętać
  // 429 (za dużo zapytań), 5xx – chwilowy problem: nie zapamiętujemy, spróbujemy przy kolejnym wejściu
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  const data = (await res.json()) as {
    type?: string;
    thumbnail?: { source?: string };
    originalimage?: { width?: number };
  };
  if (data.type === 'disambiguation') return null;
  const thumb = data.thumbnail?.source ?? '';
  // Tylko pliki z Wikimedia Commons – lokalne pliki Wikipedii bywają „non-free” i nie wolno ich używać poza nią
  const fileName = thumb ? commonsFileName(thumb) : null;
  if (!fileName) return null;
  const license = await fetchCommonsLicense(fileName);
  if (!license) return null;
  // Miniatura 330 px jest za mała na dymek mapy – prosimy o 500 px (Wikimedia przyjmuje tylko wybrane
  // szerokości, np. 330/500/960, i nie powiększa zdjęć węższych od żądanej szerokości)
  const url = (data.originalimage?.width ?? 0) > 500 ? thumb.replace(/\/\d+px-/, '/500px-') : thumb;
  return { url, ...license };
}

export function lookupCover(location: string): Promise<CoverImage | null> {
  const query = location.split(',')[0].trim();
  if (!query) return Promise.resolve(null);
  const cached = memory.get(query);
  if (cached !== undefined) return Promise.resolve(cached);
  let promise = pending.get(query);
  if (!promise) {
    promise = fetchSummaryImage('pl', query)
      .then((cover) => cover ?? fetchSummaryImage('en', query))
      .then(
        (cover) => {
          memory.set(query, cover);
          writeCache();
          return cover;
        },
        () => null, // błąd sieci / limit zapytań – bez zapisu w pamięci podręcznej
      )
      .finally(() => pending.delete(query));
    pending.set(query, promise);
  }
  return promise;
}

/**
 * Zwraca mapę id podróży → okładka: własne zdjęcie podróży (bez podpisu) albo zastępcze z Wikimedia Commons
 * (z autorem i licencją); null, gdy nie ma żadnego.
 */
export function useCoverImages(trips: TripSummary[]): Record<string, CoverImage | null> {
  const [found, setFound] = useState<Record<string, CoverImage>>({});
  const missingKey = trips
    .filter((t) => !t.imageUrl)
    .map((t) => `${t.id}\u0001${t.location}`)
    .join('\u0002');

  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    for (const entry of missingKey.split('\u0002')) {
      const [id, location] = entry.split('\u0001');
      lookupCover(location).then((cover) => {
        if (!cancelled && cover) setFound((prev) => (prev[id]?.url === cover.url ? prev : { ...prev, [id]: cover }));
      });
    }
    return () => { cancelled = true; };
  }, [missingKey]);

  return Object.fromEntries(trips.map((t) => [t.id, t.imageUrl ? { url: t.imageUrl } : found[t.id] ?? null]));
}
