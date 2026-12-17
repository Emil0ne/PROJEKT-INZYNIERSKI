/**
 * Paleta „Morski turkus” (układ „Mapa w centrum”).
 *
 * Kolory są zmiennymi CSS (src/theme.css), a Tailwind tylko z nich korzysta – dzięki temu
 * ciemny motyw („Noc”) będzie nadpisaniem zmiennych, bez zmian w komponentach.
 * Nazwy skal zostały te same co wcześniej (zinc / stone / emerald), więc istniejące klasy
 * w całej aplikacji automatycznie przyjmują nową paletę:
 *   zinc    → atrament (granatowo-morski) – tekst, ciemne elementy
 *   stone   → neutralne szarości z nutą morską – tła, obramowania, tekst pomocniczy
 *   emerald → turkus – kolor marki: przyciski, trasa, aktywne elementy
 */
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const scale = (name) =>
  Object.fromEntries(SHADES.map((s) => [s, `rgb(var(--${name}-${s}) / <alpha-value>)`]));

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        zinc: scale('ink'),
        stone: scale('neutral'),
        emerald: scale('brand'),
        brand: scale('brand'),
        ink: scale('ink'),
        map: {
          water: 'rgb(var(--map-water) / <alpha-value>)',
          land: 'rgb(var(--map-land) / <alpha-value>)',
          park: 'rgb(var(--map-park) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(var(--ink-900) / 0.06)',
        float: '0 10px 40px -6px rgb(var(--ink-900) / 0.20)',
        pin: '0 2px 10px rgb(var(--ink-900) / 0.14)',
      },
    },
  },
  plugins: [],
}
