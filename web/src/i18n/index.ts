import type { Locale } from "../../../server/src/api.ts";
import { en } from "./en.ts";
import { fr, type MessageKey } from "./fr.ts";

export type { MessageKey } from "./fr.ts";
export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;
export type Dictionary = Partial<Record<MessageKey, string>>;

/** Le français et l'anglais sont dans l'application ; les autres langues sont des fichiers de `langs/`, lus à la demande. */
const loaded: Partial<Record<Locale, Dictionary>> = { fr, en };
const files = import.meta.glob<{ default: Dictionary }>("./langs/*.ts");

/** Charge le dictionnaire d'une langue ; sans fichier (pas encore traduite) ou en cas d'échec, l'anglais sert. */
export async function loadDictionary(locale: Locale): Promise<void> {
  if (loaded[locale]) return;
  try {
    const load = files[`./langs/${locale}.ts`];
    loaded[locale] = load ? (await load()).default : {};
  } catch {
    // Hors connexion sans ce fichier : l'anglais, sans rien mémoriser, pour réessayer plus tard.
  }
}

export const isLoaded = (locale: Locale): boolean => loaded[locale] !== undefined;

/** Une phrase qui manque à une langue retombe sur l'anglais. */
export function translator(locale: Locale): Translate {
  const messages: Record<MessageKey, string> = { ...en, ...loaded[locale] };
  return (key, params = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (hole, name: string) => String(params[name] ?? hole));
}
