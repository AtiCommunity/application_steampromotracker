/**
 * Sur quel genre d'appareil on est, pour choisir le texte de l'aide aux notifications.
 * Jamais utilisé pour décider d'un comportement : seules les capacités le font.
 */
export type Platform = "ios" | "android" | "desktop";

export interface PlatformInfo {
  platform: Platform;
  /** Le site est ouvert comme une application installée (écran d'accueil, fenêtre dédiée). */
  installed: boolean;
}

export interface PlatformEnv {
  agent: string;
  touchPoints: number;
  standalone: boolean;
}

export function platformOf({ agent, touchPoints, standalone }: PlatformEnv): PlatformInfo {
  // Un iPad récent se présente comme un Mac, mais il a un écran tactile.
  const ios = /iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && touchPoints > 1);
  const platform: Platform = ios ? "ios" : /Android/i.test(agent) ? "android" : "desktop";
  return { platform, installed: standalone };
}

export function browserPlatformEnv(): PlatformEnv {
  const legacy = navigator as Navigator & { standalone?: boolean };
  return {
    agent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints ?? 0,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches === true || legacy.standalone === true,
  };
}
