import { useCallback, useEffect, useRef, useState } from "react";
import type { GameTrailer } from "../../../server/src/api.ts";
import { readSound, saveSound } from "../device/player.ts";
import type { Translate } from "../i18n/index.ts";

const HLS = "application/vnd.apple.mpegurl";

/**
 * Lit un trailer : ses sources sont essayées dans l'ordre, la suivante prenant le relais dès qu'une échoue.
 * Un flux HLS se lit tel quel là où le navigateur le sait (Safari), sinon par hls.js, chargé seulement à ce moment-là.
 * Quand plus rien ne marche, un message remplace le lecteur figé.
 */
export function TrailerPlayer({ trailer, poster, t }: { trailer: GameTrailer; poster: string | null; t: Translate }) {
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const source = trailer.sources[attempt];
  // Le son choisi sur une vidéo vaut pour les suivantes ; sans choix, un volume modéré (jamais à fond).
  const sound = useRef<{ stop(): void } | null>(null);
  const attach = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    sound.current?.stop();
    sound.current = null;
    if (!element) return;
    const kept = readSound();
    element.volume = kept.volume;
    element.muted = kept.muted;
    const save = () => saveSound({ volume: element.volume, muted: element.muted });
    element.addEventListener("volumechange", save);
    sound.current = { stop: () => element.removeEventListener("volumechange", save) };
  }, []);
  useEffect(() => {
    const element = video.current;
    if (!element || !source) return;
    let current = true;
    let stream: { destroy(): void } | null = null;
    const next = () => { if (current) setAttempt((n) => n + 1); };
    if (source.type !== HLS || element.canPlayType(HLS)) {
      element.src = source.src;
    } else {
      import("hls.js").then(({ default: Hls }) => {
        if (!current) return;
        if (!Hls.isSupported()) return next();
        // Sans « worker » : la politique de contenu n'autorise pas ceux qui passent par une adresse blob:.
        const player = new Hls({ enableWorker: false });
        stream = player;
        player.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) next(); });
        player.loadSource(source.src);
        player.attachMedia(element);
        void element.play().catch(() => {});
      }).catch(next);
    }
    return () => {
      current = false;
      stream?.destroy();
      element.removeAttribute("src");
      element.load();
    };
  }, [source]);
  if (!source) return <p className="gallery-error" role="alert">{t("media.videoError")}</p>;
  return <video ref={attach} controls autoPlay playsInline poster={poster ?? undefined} onError={() => setAttempt((n) => n + 1)} />;
}
