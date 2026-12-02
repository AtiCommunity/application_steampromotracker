import type { Profile } from "../../../server/src/api.ts";
import type { AppDeps } from "../App.tsx";
import type { Translate } from "../i18n/index.ts";
import type { SessionState } from "../session/session.ts";

export interface ViewProps {
  deps: AppDeps;
  profile: Profile;
  t: Translate;
  offline: boolean;
  /** La session a expiré : l'application vide l'appareil et le dit. */
  onExpired(): void;
  /** Le profil a changé : il est gardé sur l'appareil et réaffiché. */
  onProfile(profile: Profile): void;
  /** Après une déconnexion ou une suppression de compte. */
  onSession(state: SessionState): void;
}
