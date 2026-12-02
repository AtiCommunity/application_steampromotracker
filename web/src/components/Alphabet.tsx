import type { Translate } from "../i18n/index.ts";

/** Les lettres proposées : « 0-9 » pour les chiffres, « # » pour tout autre début de nom. */
export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const KEYS = ["", "0-9", ...LETTERS, "#"];

/** Un jeu par première lettre : un clic sur la lettre choisie filtre la liste, un second clic la retire. */
export function Alphabet({ letter, disabled, t, onPick }: {
  letter: string; disabled: boolean; t: Translate; onPick(letter: string): void;
}) {
  return (
    <div className="alphabet" role="group" aria-label={t("alphabet.label")}>
      {KEYS.map((key) => (
        <button key={key} type="button" className="button button-quiet" disabled={disabled}
          aria-pressed={key === letter} onClick={() => onPick(key === letter ? "" : key)}>
          {key === "" ? t("alphabet.all") : key}
        </button>
      ))}
    </div>
  );
}
