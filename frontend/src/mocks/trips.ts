import { DAY_COLORS } from '../lib/constants';
import type { BudgetCategory, BudgetItem } from '../types/budget';
import type { Place } from '../types/place';
import type { PackingItem, ScheduleItem, ScheduleItemType, Trip, TripDay } from '../types/trip';

/**
 * Wspólne źródło danych dla Dashboardu i Planera (docelowo zastąpi je REST API).
 * Kształt = kontrakt API: Trip (GET /api/trips/{id}), BudgetItem (…/budget), PackingItem (…/packing).
 * Ceny w PLN (orientacyjnie, przeliczone z cen biletów w EUR/GBP), współrzędne prawdziwych miejsc.
 */

// ---------- helpery ----------

type ItemSpec = [time: string, title: string, lat: number, lng: number, cost: number, type?: ScheduleItemType];
type DaySpec = { title: string; items: ItemSpec[] };

const addDaysIso = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
};

const todayIso = (): string => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().split('T')[0];
};

/** Buduje dni podróży od `startDate` – każdy wpis `specs` to kolejny dzień. */
const buildDays = (tripId: string, startDate: string, specs: DaySpec[]): TripDay[] =>
  specs.map((spec, i) => ({
    id: `d${i + 1}`,
    date: addDaysIso(startDate, i),
    dayNumber: i + 1,
    customTitle: spec.title,
    color: DAY_COLORS[i % DAY_COLORS.length],
    items: spec.items.map(([time, title, lat, lng, cost, type = 'activity'], k): ScheduleItem => ({
      id: `t${tripId}-d${i + 1}-i${k + 1}`,
      title,
      time,
      type,
      lat,
      lng,
      cost,
    })),
  }));

const budgetItem = (tripId: string, n: number, title: string, category: BudgetCategory, cost: number): BudgetItem => ({
  id: `t${tripId}-b${n}`,
  title,
  category,
  cost,
  currency: 'PLN',
});

const packing = (tripId: string, entries: [text: string, packed: boolean][]): PackingItem[] =>
  entries.map(([text, packed], i) => ({ id: `t${tripId}-p${i + 1}`, text, packed }));

// ---------- 1. Sycylia (wyjazd zakończony – pogoda z archiwum) ----------

const SICILY_START = '2026-05-25';

export const SICILY_TRIP: Trip = {
  id: '1',
  title: 'Włoskie Wakacje',
  location: 'Sycylia, Włochy',
  startDate: SICILY_START,
  endDate: '2026-05-29',
  status: 'past',
  imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Taormina_Teatro_Greco.jpg?width=800',
  lat: 37.5999,
  lng: 14.0154,
  zoom: 8,
  budget: 4500,
  currency: 'PLN',
  days: buildDays('1', SICILY_START, [
    {
      title: 'Przylot i Katania',
      items: [
        ['10:00', 'Przylot do Katanii (CTA) i odbiór auta', 37.4668, 15.0664, 0, 'transport'],
        ['12:30', 'Piazza del Duomo i Fontanna Słonia', 37.5027, 15.0873, 0],
        ['13:30', 'Targ rybny La Pescheria – lunch', 37.5013, 15.0857, 60],
        ['16:00', 'Przejazd do Taorminy', 37.8516, 15.2853, 40, 'transport'],
      ],
    },
    {
      title: 'Taormina',
      items: [
        ['09:30', 'Teatr Grecki w Taorminie (bilet)', 37.8523, 15.2922, 65],
        ['12:00', 'Corso Umberto i Piazza IX Aprile', 37.8526, 15.2869, 0],
        ['15:00', 'Isola Bella – rezerwat przyrody (bilet)', 37.8501, 15.3003, 20],
        ['19:30', 'Kolacja: arancini i granita', 37.852, 15.287, 90],
      ],
    },
    {
      title: 'Etna',
      items: [
        ['08:30', 'Przejazd na Etnę (Rifugio Sapienza)', 37.6993, 14.9996, 30, 'transport'],
        ['09:30', 'Kolejka Funivia dell’Etna (bilet)', 37.6995, 15.0005, 230],
        ['13:00', 'Kratery Silvestri', 37.6983, 15.005, 0],
        ['17:00', 'Degustacja wina na zboczach Etny', 37.6176, 15.0219, 110],
      ],
    },
    {
      title: 'Syrakuzy',
      items: [
        ['09:00', 'Przejazd do Syrakuz', 37.0755, 15.2866, 40, 'transport'],
        ['10:00', 'Park Archeologiczny Neapolis (bilet)', 37.0755, 15.2743, 80],
        ['13:00', 'Ortygia i Katedra w Syrakuzach (bilet)', 37.0597, 15.2933, 10],
        ['15:00', 'Źródło Aretuzy', 37.059, 15.2908, 0],
      ],
    },
    {
      title: 'Wylot',
      items: [
        ['09:00', 'Castelmola – punkt widokowy', 37.8597, 15.2785, 0],
        ['13:00', 'Zwrot auta i wylot z Katanii', 37.4668, 15.0664, 0, 'transport'],
      ],
    },
  ]),
};

// ---------- 2. Londyn (za kilka miesięcy – „typowa pogoda”) ----------

const LONDON_START = '2027-04-10';

export const LONDON_TRIP: Trip = {
  id: '2',
  title: 'Mecz Chelsea',
  location: 'Londyn, UK',
  startDate: LONDON_START,
  endDate: '2027-04-12',
  status: 'upcoming',
  imageUrl: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=800&q=80',
  lat: 51.5074,
  lng: -0.1278,
  zoom: 11,
  budget: 3500,
  currency: 'PLN',
  days: buildDays('2', LONDON_START, [
    {
      title: 'Przylot i mecz',
      items: [
        ['09:30', 'Przylot na Luton (LTN) i transfer do centrum', 51.8747, -0.3683, 0, 'transport'],
        ['13:00', 'Westminster i Big Ben', 51.5007, -0.1246, 0],
        ['15:30', 'Mecz Chelsea – Stamford Bridge (bilet)', 51.4817, -0.191, 650],
        ['19:30', 'Kolacja w pubie przy Stamford Bridge', 51.4806, -0.1907, 90],
      ],
    },
    {
      title: 'Zwiedzanie centrum',
      items: [
        ['10:00', 'British Museum (wstęp wolny)', 51.5194, -0.127, 0],
        ['13:00', 'Covent Garden – lunch', 51.5117, -0.124, 70],
        ['15:00', 'London Eye (bilet)', 51.5033, -0.1196, 175],
        ['18:00', 'Tower Bridge o zachodzie słońca', 51.5055, -0.0754, 0],
      ],
    },
    {
      title: 'Camden i wylot',
      items: [
        ['10:00', 'Camden Market', 51.5414, -0.1462, 50],
        ['13:30', 'Hyde Park', 51.5073, -0.1657, 0],
        ['17:00', 'Transfer na Luton i wylot', 51.8747, -0.3683, 0, 'transport'],
      ],
    },
  ]),
};

// ---------- 3. Barcelona (od dziś przez 16 dni – pełne okno prognozy Open-Meteo) ----------

/** Daty liczone od dzisiaj, więc podróż zawsze mieści się w prognozie (dziś + 15 dni). */
const BARCELONA_START = todayIso();
const BARCELONA_DAYS = 16;

export const BARCELONA_TRIP: Trip = {
  id: '3',
  title: 'Zima w Barcelonie',
  location: 'Barcelona, Katalonia, Hiszpania',
  startDate: BARCELONA_START,
  endDate: addDaysIso(BARCELONA_START, BARCELONA_DAYS - 1),
  status: 'ongoing',
  imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Sagrada_Familia_01.jpg?width=800',
  lat: 41.3874,
  lng: 2.1686,
  zoom: 12,
  budget: 9500,
  currency: 'PLN',
  days: buildDays('3', BARCELONA_START, [
    {
      title: 'Przylot i La Rambla',
      items: [
        ['12:00', 'Przylot na lotnisko El Prat (BCN) i Aerobús do centrum', 41.2974, 2.0833, 0, 'transport'],
        ['15:00', 'Spacer po La Rambli', 41.3809, 2.1735, 0],
        ['16:30', 'Mercat de la Boqueria', 41.3818, 2.1716, 60],
      ],
    },
    {
      title: 'Dzielnica Gotycka',
      items: [
        ['10:00', 'Katedra w Barcelonie (bilet)', 41.3839, 2.1763, 70],
        ['12:00', 'Plaça Reial', 41.3801, 2.1754, 0],
        ['15:00', 'Muzeum Picassa (bilet)', 41.3852, 2.181, 70],
      ],
    },
    {
      title: 'Sagrada Família',
      items: [
        ['09:30', 'Sagrada Família (bilet z wejściem na wieżę)', 41.4036, 2.1744, 160],
        ['13:00', 'Recinte Modernista de Sant Pau (bilet)', 41.4114, 2.1744, 75],
      ],
    },
    {
      title: 'Śladami Gaudíego',
      items: [
        ['10:00', 'Casa Batlló (bilet)', 41.3917, 2.1649, 160],
        ['12:30', 'Casa Milà – La Pedrera (bilet)', 41.3954, 2.162, 125],
        ['15:00', 'Passeig de Gràcia – spacer', 41.392, 2.165, 0],
      ],
    },
    {
      title: 'Park Güell i Gràcia',
      items: [
        ['09:30', 'Park Güell (bilet)', 41.4145, 2.1527, 80],
        ['13:00', 'Gràcia – lunch', 41.4036, 2.1567, 70],
        ['17:00', 'Bunkers del Carmel – punkt widokowy', 41.419, 2.1617, 0],
      ],
    },
    {
      title: 'Montjuïc',
      items: [
        ['10:00', 'Kolejka linowa Telefèric de Montjuïc (bilet)', 41.3716, 2.1659, 65],
        ['11:00', 'Zamek Montjuïc (bilet)', 41.3634, 2.1663, 25],
        ['14:00', 'Muzeum Sztuki Katalonii – MNAC (bilet)', 41.3685, 2.1534, 55],
      ],
    },
    {
      title: 'Plaże i port',
      items: [
        ['10:30', 'Plaża Barceloneta', 41.3784, 2.1925, 0],
        ['13:30', 'Paella w Barcelonecie', 41.38, 2.189, 90],
        ['16:00', 'Port Olímpic', 41.387, 2.198, 0],
      ],
    },
    {
      title: 'Wycieczka: Montserrat',
      items: [
        ['08:30', 'Pociąg R5 z Plaça d’Espanya (bilet łączony z kolejką)', 41.375, 2.149, 200, 'transport'],
        ['10:30', 'Klasztor Montserrat', 41.5934, 1.8378, 0],
        ['15:00', 'Powrót do Barcelony', 41.375, 2.149, 0, 'transport'],
      ],
    },
    {
      title: 'Ciutadella i El Born',
      items: [
        ['11:00', 'Parc de la Ciutadella', 41.3881, 2.1873, 0],
        ['13:00', 'El Born – tapas', 41.3851, 2.1834, 80],
        ['16:00', 'Palau de la Música Catalana (bilet)', 41.3876, 2.1753, 100],
      ],
    },
    {
      title: 'Camp Nou i Pedralbes',
      items: [
        ['10:00', 'Spotify Camp Nou – muzeum i stadion (bilet)', 41.3809, 2.1228, 135],
        ['15:00', 'Klasztor Pedralbes (bilet)', 41.3953, 2.1124, 25],
      ],
    },
    {
      title: 'Wycieczka: Girona',
      items: [
        ['09:00', 'Pociąg do Girony z Barcelona Sants (bilet)', 41.3792, 2.14, 130, 'transport'],
        ['10:30', 'Stare miasto w Gironie', 41.9869, 2.8256, 0],
        ['14:00', 'Katedra w Gironie (bilet)', 41.9874, 2.8261, 30],
        ['18:00', 'Powrót do Barcelony', 41.3792, 2.14, 0, 'transport'],
      ],
    },
    {
      title: 'Wycieczka: Sitges',
      items: [
        ['10:00', 'Pociąg do Sitges (bilet)', 41.392, 2.165, 45, 'transport'],
        ['11:00', 'Plaża i stare miasto w Sitges', 41.235, 1.811, 0],
        ['17:00', 'Powrót do Barcelony', 41.392, 2.165, 0, 'transport'],
      ],
    },
    {
      title: 'Tibidabo',
      items: [
        ['11:00', 'Park rozrywki Tibidabo (bilet)', 41.4224, 2.1186, 155],
        ['16:00', 'Świątynia Sagrat Cor – punkt widokowy', 41.422, 2.119, 0],
      ],
    },
    {
      title: 'Nauka i zakupy',
      items: [
        ['10:00', 'CosmoCaixa – muzeum nauki (bilet)', 41.413, 2.1312, 30],
        ['15:00', 'Zakupy na Passeig de Gràcia', 41.392, 2.165, 0],
      ],
    },
    {
      title: 'Sant Antoni i Poble Espanyol',
      items: [
        ['10:00', 'Mercat de Sant Antoni', 41.3786, 2.162, 0],
        ['13:00', 'Poble Espanyol (bilet)', 41.3693, 2.147, 70],
        ['19:00', 'Kolacja pożegnalna w El Born', 41.3851, 2.1834, 150],
      ],
    },
    {
      title: 'Wylot',
      items: [
        ['10:00', 'Ostatni spacer po Port Vell', 41.3755, 2.1817, 0],
        ['14:00', 'Transfer na lotnisko El Prat i wylot', 41.2974, 2.0833, 0, 'transport'],
      ],
    },
  ]),
};

// BARCELONA_TRIP (trwająca podróż od dziś) wyłączona z listy w wersji testowej UI – zostaje Barcelona z kreatora
export const MOCK_TRIPS: Trip[] = [SICILY_TRIP, LONDON_TRIP];

export const getTripById = (id: string | undefined): Trip | undefined =>
  MOCK_TRIPS.find((t) => t.id === id);

// ---------- rezerwacje i koszty stałe (GET /api/trips/{id}/budget → fixedExpenses) ----------

const TRIP_BUDGET_ITEMS: Record<string, BudgetItem[]> = {
  '1': [
    budgetItem('1', 1, 'Lot Kraków (KRK) – Katania (CTA), w obie strony', 'Loty', 980),
    budgetItem('1', 2, 'Hotel w Taorminie, 4 noce', 'Hotel', 1650),
    budgetItem('1', 3, 'Wynajem auta (Fiat Panda), 5 dni', 'Wynajem auta', 620),
    budgetItem('1', 4, 'Ubezpieczenie podróżne', 'Ubezpieczenie', 60),
  ],
  '2': [
    budgetItem('2', 1, 'Lot Kraków (KRK) – Londyn Luton (LTN), w obie strony', 'Loty', 650),
    budgetItem('2', 2, 'Hotel w Earl’s Court, 2 noce', 'Hotel', 1200),
    budgetItem('2', 3, 'Transfer Luton – centrum, w obie strony', 'Transport', 90),
    budgetItem('2', 4, 'Ubezpieczenie podróżne', 'Ubezpieczenie', 50),
  ],
  '3': [
    budgetItem('3', 1, 'Lot Katowice (KTW) – Barcelona (BCN), w obie strony', 'Loty', 1100),
    budgetItem('3', 2, `Apartament w Eixample, ${BARCELONA_DAYS - 1} nocy`, 'Hotel', 5400),
    budgetItem('3', 3, 'Bilety komunikacji miejskiej (T-casual) i Aerobús', 'Transport', 180),
    budgetItem('3', 4, 'Ubezpieczenie podróżne', 'Ubezpieczenie', 120),
  ],
};

/** Domyślne koszty dla nowo planowanej podróży. */
export const DEFAULT_BUDGET_ITEMS: BudgetItem[] = [
  { id: 'flight-default', title: 'Loty w obie strony', category: 'Loty', cost: 1200, currency: 'PLN' },
  { id: 'hotel-default', title: 'Hotel / Nocleg', category: 'Hotel', cost: 1500, currency: 'PLN' },
];

export const getTripBudgetItems = (tripId: string | undefined): BudgetItem[] =>
  (tripId && TRIP_BUDGET_ITEMS[tripId]) || DEFAULT_BUDGET_ITEMS;

// ---------- lista rzeczy (GET /api/trips/{id}/packing) ----------

const TRIP_PACKING_ITEMS: Record<string, PackingItem[]> = {
  '1': packing('1', [['Dowód osobisty', true], ['Prawo jazdy', true], ['Ładowarka do telefonu', true], ['Krem z filtrem', true]]),
  '2': packing('2', [['Paszport', false], ['Bilet na mecz (aplikacja Chelsea FC)', false], ['Adapter do gniazdek typu G', false]]),
  '3': packing('3', [['Dowód osobisty', true], ['Ładowarka do telefonu', true], ['Wygodne buty do chodzenia', false], ['Kurtka na chłodne wieczory', false]]),
};

export const DEFAULT_PACKING_ITEMS: PackingItem[] = [
  { id: 'p1', text: 'Paszport / Dowód osobisty', packed: false },
  { id: 'p2', text: 'Ładowarka do telefonu', packed: true },
];

export const getTripPackingItems = (tripId: string | undefined): PackingItem[] =>
  (tripId && TRIP_PACKING_ITEMS[tripId]) || DEFAULT_PACKING_ITEMS;

// ---------- odwiedzone miejsca (GET /api/visited-places) ----------

export const VISITED_PLACES: Place[] = [
  { id: 'v1', name: 'Londyn', displayName: 'Londyn, UK', lat: 51.5074, lng: -0.1278 },
  { id: 'v2', name: 'Wrocław', displayName: 'Wrocław, Polska', lat: 51.1079, lng: 17.0385 },
];
