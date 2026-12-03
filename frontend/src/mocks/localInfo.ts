import type { AverageCost, PackingSuggestion } from '../types/localInfo';

/**
 * Ręcznie przygotowane informacje lokalne dla kilku krajów (dane demo).
 * Docelowo generuje je model językowy po stronie backendu; ceny są orientacyjne.
 */
interface CountryDemoInfo {
  /** Kod kraju ISO 3166-1 alfa-2. */
  code: string;
  /** Rozpoznawanie po nazwie celu, gdy nie znamy współrzędnych. */
  match: RegExp;
  culture: string[];
  law: string[];
  averageCosts: AverageCost[];
  /** Rzeczy do spakowania wynikające z przepisów i zwyczajów w danym kraju. */
  packing: PackingSuggestion[];
}

const cost = (label: string, min: number, max: number, currency: string): AverageCost => ({ label, min, max, currency });

const COUNTRIES: CountryDemoInfo[] = [
  {
    code: 'GB',
    match: /wielka brytania|zjednoczone królestwo|\buk\b|anglia|england|szkocj|scotland|walia|wales|londyn|london/i,
    culture: [
      'Ruch lewostronny – przechodząc przez ulicę, patrz najpierw w prawo.',
      'Kolejki są traktowane bardzo poważnie, wpychanie się jest źle widziane.',
      'Napiwek w restauracji to zwykle 10–12,5%; sprawdź, czy rachunek nie zawiera już „service charge”.',
    ],
    law: [
      'Do wjazdu potrzebny jest paszport (dowód osobisty nie wystarcza) oraz elektroniczne zezwolenie ETA.',
      'Obowiązuje zakaz palenia w pubach, restauracjach i innych zamkniętych miejscach publicznych.',
    ],
    averageCosts: [
      cost('Kawa na wynos', 3, 4.5, 'GBP'),
      cost('Pinta piwa w pubie', 5, 8, 'GBP'),
      cost('Przejazd metrem w Londynie (strefa 1)', 2.8, 3.2, 'GBP'),
      cost('Obiad w restauracji', 15, 30, 'GBP'),
    ],
    packing: [
      { text: 'Paszport', reason: 'dowód osobisty nie wystarcza do wjazdu do Wielkiej Brytanii' },
      { text: 'Adapter do gniazdek typu G', reason: 'w Wielkiej Brytanii są inne gniazdka elektryczne' },
    ],
  },
  {
    code: 'IT',
    match: /włochy|wlochy|italy|italia|sycyli|sardyni|rzym|mediolan|wenecj|florencj|neapol/i,
    culture: [
      'Do rachunku w restauracji często doliczane jest „coperto”, czyli opłata za nakrycie stołu.',
      'Cappuccino pije się zwykle rano; po obiedzie zamawia się raczej espresso.',
      'Napiwki nie są obowiązkowe – zaokrąglenie rachunku jest mile widziane.',
    ],
    law: [
      'Centra wielu miast to strefy ZTL – wjazd autem bez zezwolenia kończy się mandatem.',
      'Hotele pobierają opłatę turystyczną (tassa di soggiorno), zwykle płatną na miejscu.',
      'W Rzymie nie wolno siadać na Schodach Hiszpańskich ani wchodzić do fontann.',
    ],
    averageCosts: [
      cost('Espresso przy barze', 1.2, 1.5, 'EUR'),
      cost('Pizza w pizzerii', 8, 14, 'EUR'),
      cost('Bilet komunikacji miejskiej', 1.5, 2.2, 'EUR'),
      cost('Obiad w trattorii', 20, 35, 'EUR'),
    ],
    packing: [{ text: 'Strój zakrywający ramiona i kolana', reason: 'wymagany przy wejściu do kościołów' }],
  },
  {
    code: 'ES',
    match: /hiszpani|spain|españa|espana|barcelon|madryt|madrid|sewill|walencj|malag|majork|teneryf/i,
    culture: [
      'Posiłki jada się późno: obiad ok. 14–16, kolacja często po 21.',
      'W mniejszych miejscowościach część sklepów zamyka się na sjestę w środku dnia.',
      'Napiwki nie są obowiązkowe – drobne zaokrąglenie jest mile widziane.',
    ],
    law: [
      'W wielu miastach obowiązuje zakaz picia alkoholu na ulicy.',
      'W niektórych miastach (np. w Barcelonie) nie wolno chodzić w stroju kąpielowym poza plażą.',
      'W Katalonii i na Balearach hotele pobierają opłatę turystyczną.',
    ],
    averageCosts: [
      cost('Kawa (café con leche)', 1.5, 2.5, 'EUR'),
      cost('Menu del día (obiad dnia)', 12, 18, 'EUR'),
      cost('Tapas w barze (porcja)', 3, 6, 'EUR'),
      cost('Bilet komunikacji miejskiej', 1.5, 2.6, 'EUR'),
    ],
    packing: [],
  },
  {
    code: 'PL',
    match: /polska|poland|kraków|krakow|warszaw|gdańsk|gdansk|wrocław|wroclaw|poznań|poznan|zakopane/i,
    culture: [
      'W restauracjach przy dobrej obsłudze zwyczajowo zostawia się ok. 10% napiwku.',
      'Większość sklepów jest zamknięta w niedziele niehandlowe.',
    ],
    law: [
      'Obowiązuje zakaz spożywania alkoholu w miejscach publicznych (poza wyznaczonymi).',
      'Bilet komunikacji miejskiej trzeba skasować lub aktywować zaraz po wejściu do pojazdu.',
    ],
    averageCosts: [
      cost('Kawa w kawiarni', 12, 20, 'PLN'),
      cost('Obiad w restauracji', 40, 80, 'PLN'),
      cost('Bilet komunikacji miejskiej', 4, 6, 'PLN'),
    ],
    packing: [],
  },
];

/** Dane demo kraju: po kodzie ISO, a gdy go nie znamy – po nazwie celu (np. „Sycylia, Włochy”). */
export const findCountryDemoInfo = (countryCode: string | null, destination: string): CountryDemoInfo | undefined =>
  countryCode ? COUNTRIES.find((c) => c.code === countryCode) : COUNTRIES.find((c) => c.match.test(destination));
