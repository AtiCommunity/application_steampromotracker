import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { GameMedia } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

type Slide =
  | { kind: "image"; src: string; thumb: string; label: string }
  | { kind: "video"; src: string; type: string; poster: string | null; thumb: string | null; label: string };

/** Premier média : l'image du jeu (affiche du premier trailer s'il y en a un), puis les autres trailers, puis les captures. */
function slides(media: GameMedia, cover: string | null, t: Translate): Slide[] {
  const list: Slide[] = media.trailers.map((trailer, i) => ({
    kind: "video", src: trailer.src, type: trailer.type, poster: i === 0 ? cover ?? trailer.poster : trailer.poster,
    thumb: i === 0 ? cover ?? trailer.poster : trailer.poster, label: trailer.name || t("media.trailer"),
  }));
  if (media.trailers.length === 0 && cover) list.push({ kind: "image", src: cover, thumb: cover, label: t("media.cover") });
  media.screenshots.forEach((shot, i) => list.push({ kind: "image", src: shot.full, thumb: shot.thumb, label: t("media.shot", { n: i + 1 }) }));
  return list;
}

/** Galerie de la fiche : un grand média, des flèches et une rangée de miniatures. Une vidéo ne se charge qu'au clic. */
export function Gallery({ media, cover, t }: { media: GameMedia; cover: string | null; t: Translate }) {
  const list = slides(media, cover, t);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Une vidéo que le navigateur ne sait pas lire (ou que le réseau refuse) : un message, pas un lecteur figé à 0 s.
  const [broken, setBroken] = useState<string | null>(null);
  const go = (to: number) => { setIndex((to + list.length) % list.length); setPlaying(false); setBroken(null); };
  const slide = list[index]!;
  const strip = useRef<HTMLUListElement>(null);
  // La rangée défile (horizontalement seulement, pas la page) pour garder la miniature active au milieu.
  useEffect(() => {
    const row = strip.current;
    const thumb = row?.querySelector<HTMLElement>("[aria-current='true']");
    if (!row || !thumb || typeof row.scrollTo !== "function") return;
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({ left: thumb.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2, behavior: reduce ? "auto" : "smooth" });
  }, [index]);
  const key = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLVideoElement) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
    if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
  };
  return (
    <section className="gallery" aria-label={t("media.gallery")} onKeyDown={key}>
      <div className="gallery-main">
        {slide.kind === "image" && <img src={slide.src} alt="" />}
        {slide.kind === "video" && playing && (
          <video controls autoPlay playsInline preload="auto" poster={slide.poster ?? undefined} src={slide.src}
            onError={() => setBroken(slide.src)} />
        )}
        {slide.kind === "video" && playing && broken === slide.src && <p className="gallery-error" role="alert">{t("media.videoError")}</p>}
        {slide.kind === "video" && !playing && (
          <button type="button" className="gallery-play" onClick={() => setPlaying(true)} aria-label={t("media.play", { name: slide.label })}>
            {slide.poster && <img src={slide.poster} alt="" />}
            <span aria-hidden="true" />
          </button>
        )}
        {list.length > 1 && (
          <>
            <button type="button" className="gallery-arrow gallery-prev" onClick={() => go(index - 1)} aria-label={t("media.prev")}>‹</button>
            <button type="button" className="gallery-arrow gallery-next" onClick={() => go(index + 1)} aria-label={t("media.next")}>›</button>
            <span className="gallery-count" aria-live="polite">{t("media.count", { n: index + 1, total: list.length })} · {slide.label}</span>
          </>
        )}
      </div>
      {list.length > 1 && (
        <ul className="gallery-thumbs" ref={strip}>
          {list.map((item, i) => (
            <li key={item.src}>
              <button type="button" className={`gallery-thumb${item.kind === "video" ? " is-video" : ""}`} aria-label={item.label}
                aria-current={i === index ? "true" : undefined} onClick={() => go(i)}>
                {item.kind === "video" ? (item.thumb && <img src={item.thumb} alt="" loading="lazy" />) : <img src={item.thumb} alt="" loading="lazy" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
