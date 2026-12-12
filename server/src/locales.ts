/**
 * Les langues d'interface : celles de la boutique Steam. Fichier sans import, partagé avec l'application web.
 * `steam` : le nom de la langue chez Steam (étiquettes, noms de jeux) ; `native` : son nom dans sa propre langue.
 */
export const LOCALES = [
  { code: "fr", steam: "french", native: "Français", flag: "🇫🇷", tag: "fr-FR" },
  { code: "en", steam: "english", native: "English", flag: "🇬🇧", tag: "en-US" },
  { code: "de", steam: "german", native: "Deutsch", flag: "🇩🇪", tag: "de-DE" },
  { code: "es", steam: "spanish", native: "Español (España)", flag: "🇪🇸", tag: "es-ES" },
  { code: "es-419", steam: "latam", native: "Español (Latinoamérica)", flag: "🇲🇽", tag: "es-419" },
  { code: "pt", steam: "portuguese", native: "Português (Portugal)", flag: "🇵🇹", tag: "pt-PT" },
  { code: "pt-BR", steam: "brazilian", native: "Português (Brasil)", flag: "🇧🇷", tag: "pt-BR" },
  { code: "it", steam: "italian", native: "Italiano", flag: "🇮🇹", tag: "it-IT" },
  { code: "nl", steam: "dutch", native: "Nederlands", flag: "🇳🇱", tag: "nl-NL" },
  { code: "pl", steam: "polish", native: "Polski", flag: "🇵🇱", tag: "pl-PL" },
  { code: "ru", steam: "russian", native: "Русский", flag: "🇷🇺", tag: "ru-RU" },
  { code: "uk", steam: "ukrainian", native: "Українська", flag: "🇺🇦", tag: "uk-UA" },
  { code: "tr", steam: "turkish", native: "Türkçe", flag: "🇹🇷", tag: "tr-TR" },
  { code: "sv", steam: "swedish", native: "Svenska", flag: "🇸🇪", tag: "sv-SE" },
  { code: "da", steam: "danish", native: "Dansk", flag: "🇩🇰", tag: "da-DK" },
  { code: "no", steam: "norwegian", native: "Norsk", flag: "🇳🇴", tag: "nb-NO" },
  { code: "fi", steam: "finnish", native: "Suomi", flag: "🇫🇮", tag: "fi-FI" },
  { code: "cs", steam: "czech", native: "Čeština", flag: "🇨🇿", tag: "cs-CZ" },
  { code: "hu", steam: "hungarian", native: "Magyar", flag: "🇭🇺", tag: "hu-HU" },
  { code: "ro", steam: "romanian", native: "Română", flag: "🇷🇴", tag: "ro-RO" },
  { code: "bg", steam: "bulgarian", native: "Български", flag: "🇧🇬", tag: "bg-BG" },
  { code: "el", steam: "greek", native: "Ελληνικά", flag: "🇬🇷", tag: "el-GR" },
  { code: "ja", steam: "japanese", native: "日本語", flag: "🇯🇵", tag: "ja-JP" },
  { code: "ko", steam: "koreana", native: "한국어", flag: "🇰🇷", tag: "ko-KR" },
  { code: "zh-CN", steam: "schinese", native: "简体中文", flag: "🇨🇳", tag: "zh-CN" },
  { code: "zh-TW", steam: "tchinese", native: "繁體中文", flag: "🇹🇼", tag: "zh-TW" },
  { code: "th", steam: "thai", native: "ไทย", flag: "🇹🇭", tag: "th-TH" },
  { code: "vi", steam: "vietnamese", native: "Tiếng Việt", flag: "🇻🇳", tag: "vi-VN" },
  { code: "id", steam: "indonesian", native: "Bahasa Indonesia", flag: "🇮🇩", tag: "id-ID" },
  { code: "ar", steam: "arabic", native: "العربية", flag: "🇸🇦", tag: "ar" },
] as const;

export type Locale = (typeof LOCALES)[number]["code"];
export const LOCALE_CODES: readonly Locale[] = LOCALES.map((l) => l.code);
/** Langues écrites de droite à gauche. */
const RTL: readonly Locale[] = ["ar"];

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && (LOCALE_CODES as readonly string[]).includes(value);
/** Une langue lue dans une adresse ou une base : inconnue, elle devient l'anglais. */
export const toLocale = (value: unknown): Locale => (isLocale(value) ? value : "en");
export const steamLanguage = (locale: Locale): string => LOCALES.find((l) => l.code === locale)!.steam;
export const intlTag = (locale: Locale): string => LOCALES.find((l) => l.code === locale)!.tag;
export const directionOf = (locale: Locale): "rtl" | "ltr" => (RTL.includes(locale) ? "rtl" : "ltr");

const ALIASES: Record<string, Locale> = { nb: "no", nn: "no", "zh-hans": "zh-CN", "zh-hant": "zh-TW", "zh-hk": "zh-TW", "zh-mo": "zh-TW", "zh-sg": "zh-CN", in: "id" };
const LATAM = new Set(["419", "mx", "ar", "cl", "co", "pe", "ve", "uy", "ec", "bo", "py", "cr", "gt", "pa", "do", "pr", "us", "hn", "ni", "sv", "cu"]);

/** La langue qui correspond le mieux à une préférence du navigateur (« fr-CA », « pt-BR », « zh-Hant »…) ; `null` si aucune. */
export function matchLocale(tag: string): Locale | null {
  const lower = tag.trim().toLowerCase().replace(/_/g, "-");
  if (!lower) return null;
  const exact = LOCALE_CODES.find((code) => code.toLowerCase() === lower);
  if (exact) return exact;
  if (ALIASES[lower]) return ALIASES[lower]!;
  const [base = "", region = ""] = lower.split("-");
  if (base === "es") return LATAM.has(region) ? "es-419" : "es";
  if (base === "pt") return region === "br" ? "pt-BR" : "pt";
  if (base === "zh") return ["tw", "hk", "mo"].includes(region) || lower.includes("hant") ? "zh-TW" : "zh-CN";
  return ALIASES[base] ?? LOCALE_CODES.find((code) => code.toLowerCase() === base) ?? null;
}

/** Les préférences du navigateur, de la première à la dernière : la première langue disponible, sinon l'anglais. */
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const found = matchLocale(tag);
    if (found) return found;
  }
  return "en";
}
