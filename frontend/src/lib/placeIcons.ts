import {
  Bed,
  Bus,
  Camera,
  Car,
  Church,
  Coffee,
  Landmark,
  MapPin,
  Mountain,
  Music,
  Plane,
  ShoppingBag,
  Ship,
  TrainFront,
  Trees,
  Umbrella,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from 'lucide-react';

/**
 * Ikona punktu planu zgadywana z nazwy (dane z API nie mają kategorii – kontrakt bez zmian).
 * Kolejność ma znaczenie: pierwsze dopasowanie wygrywa.
 */
const RULES: [RegExp, LucideIcon][] = [
  [/lot\b|lotnisk|przylot|wylot|airport|odlot/i, Plane],
  [/hotel|nocleg|zameldowan|check-?in|apartament|hostel/i, Bed],
  [/prom|rejs|statek|łódź|lodz|port\b|ferry/i, Ship],
  [/pociąg|pociag|dworzec|kolej(?!ka)/i, TrainFront],
  [/autobus|bus\b|metro|tramwaj/i, Bus],
  [/przejazd|auto\b|samoch|wynajem|odbiór auta|transfer|taxi|taksówk/i, Car],
  [/kolacj|obiad|lunch|śniadan|sniadan|restaur|trattori|pizz|tapas|jedzeni|targ rybny|street food|arancin/i, UtensilsCrossed],
  [/kaw|cafe|kawiarn|cukierni|lody|gelat/i, Coffee],
  [/win[oa]|degustac|bar\b|pub\b|piw/i, Wine],
  [/muzeum|galeri|museo|museum|teatr|amfiteatr|zamek|pałac|palac|ruiny|archeolog|koloseum|forum|panteon/i, Landmark],
  [/katedr|kości|kosci|bazylik|duomo|klasztor|świątyn|swiatyn|meczet|cerkiew/i, Church],
  [/plaż|plaz|beach|zatok|isola|wysp/i, Umbrella],
  [/park|ogród|ogrod|las\b|rezerwat/i, Trees],
  [/gór|gor[ay]|szczyt|etna|wulkan|krater|szlak|kolejka|wędrów|wedrow|trekking/i, Mountain],
  [/zakup|sklep|market|bazar|outlet|shopping/i, ShoppingBag],
  [/koncert|stadion|mecz|klub|show|festiwal/i, Music],
  [/punkt widokowy|widok|zdjęc|zdjec|panoram/i, Camera],
];

export const iconForPlace = (title: string): LucideIcon => RULES.find(([re]) => re.test(title))?.[1] ?? MapPin;
