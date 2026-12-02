import type { Translate } from "../i18n/index.ts";

/** Les numéros affichés : la première et la dernière page, la page courante et ses voisines, « … » entre deux. */
export function pageItems(page: number, pages: number): (number | null)[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1]);
  const numbers = [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const items: (number | null)[] = [];
  numbers.forEach((n, i) => {
    if (i > 0 && n - numbers[i - 1]! > 1) items.push(null);
    items.push(n);
  });
  return items;
}

/** Les pages d'une liste : précédent, numéros, suivant. Rien à montrer quand tout tient sur une page. */
export function Pagination({ page, pages, busy, t, onGo }: {
  page: number; pages: number; busy: boolean; t: Translate; onGo(page: number): void;
}) {
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label={t("pagination.label")}>
      <button type="button" className="button button-quiet" disabled={busy || page <= 1} onClick={() => onGo(page - 1)}>
        {t("pagination.previous")}
      </button>
      <ol>
        {pageItems(page, pages).map((item, index) => item === null
          ? <li key={`gap${index}`} aria-hidden="true">…</li>
          : (
            <li key={item}>
              <button type="button" className="button button-quiet" disabled={busy}
                aria-current={item === page ? "page" : undefined}
                aria-label={t("pagination.page", { page: item })} onClick={() => onGo(item)}>
                {item}
              </button>
            </li>
          ))}
      </ol>
      <button type="button" className="button button-quiet" disabled={busy || page >= pages} onClick={() => onGo(page + 1)}>
        {t("pagination.next")}
      </button>
      <p className="muted pagination-status">{t("pagination.status", { page, pages })}</p>
    </nav>
  );
}
