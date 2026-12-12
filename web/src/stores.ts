import type { Country } from "../../server/src/api.ts";

/**
 * Les magasins proposés (un par grille de prix), dans l'ordre d'affichage : devise et signe court pour la barre étroite.
 * Même liste que `server/src/catalog/stores.ts` : un essai vérifie qu'elles concordent.
 */
export const STORES: Record<Country, { currency: string; symbol: string }> = {
  FR: { currency: "EUR", symbol: "€" },
  US: { currency: "USD", symbol: "$" },
  GB: { currency: "GBP", symbol: "£" },
  CA: { currency: "CAD", symbol: "C$" },
  AU: { currency: "AUD", symbol: "A$" },
  CH: { currency: "CHF", symbol: "CHF" },
  PL: { currency: "PLN", symbol: "zł" },
  BR: { currency: "BRL", symbol: "R$" },
  JP: { currency: "JPY", symbol: "¥" },
  DE: { currency: "EUR", symbol: "€" },
  NO: { currency: "NOK", symbol: "kr" },
  ID: { currency: "IDR", symbol: "Rp" },
  MY: { currency: "MYR", symbol: "RM" },
  PH: { currency: "PHP", symbol: "₱" },
  SG: { currency: "SGD", symbol: "S$" },
  TH: { currency: "THB", symbol: "฿" },
  VN: { currency: "VND", symbol: "₫" },
  KR: { currency: "KRW", symbol: "₩" },
  TR: { currency: "TRY", symbol: "₺" },
  UA: { currency: "UAH", symbol: "₴" },
  MX: { currency: "MXN", symbol: "Mex$" },
  NZ: { currency: "NZD", symbol: "NZ$" },
  CN: { currency: "CNY", symbol: "CN¥" },
  IN: { currency: "INR", symbol: "₹" },
  CL: { currency: "CLP", symbol: "CLP$" },
  PE: { currency: "PEN", symbol: "S/" },
  CO: { currency: "COP", symbol: "COL$" },
  ZA: { currency: "ZAR", symbol: "R" },
  HK: { currency: "HKD", symbol: "HK$" },
  TW: { currency: "TWD", symbol: "NT$" },
  SA: { currency: "SAR", symbol: "SR" },
  AE: { currency: "AED", symbol: "AED" },
  IL: { currency: "ILS", symbol: "₪" },
  KZ: { currency: "KZT", symbol: "₸" },
  KW: { currency: "KWD", symbol: "KD" },
  QA: { currency: "QAR", symbol: "QR" },
  CR: { currency: "CRC", symbol: "₡" },
  UY: { currency: "UYU", symbol: "$U" },
  RU: { currency: "RUB", symbol: "₽" },
};
export const STORE_LIST = Object.keys(STORES) as Country[];
