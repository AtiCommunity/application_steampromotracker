import type { Locale } from "../../../server/src/api.ts";
import { en } from "./en.ts";
import { fr, type MessageKey } from "./fr.ts";

export type { MessageKey } from "./fr.ts";
export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { fr, en };

export function translator(locale: Locale): Translate {
  const messages = DICTIONARIES[locale];
  return (key, params = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (hole, name: string) => String(params[name] ?? hole));
}
