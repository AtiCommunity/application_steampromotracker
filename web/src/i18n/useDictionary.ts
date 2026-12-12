import { useEffect, useState } from "react";
import type { Locale } from "../../../server/src/api.ts";
import { isLoaded, loadDictionary } from "./index.ts";

/** Charge la langue demandée ; la valeur change quand elle est prête (à mettre dans les dépendances de `translator`). */
export function useDictionary(locale: Locale): Locale | null {
  const [ready, setReady] = useState<Locale | null>(isLoaded(locale) ? locale : null);
  useEffect(() => {
    let current = true;
    void loadDictionary(locale).then(() => { if (current) setReady(locale); });
    return () => { current = false; };
  }, [locale]);
  return ready;
}
