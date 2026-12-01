/** L'installation proposée par le navigateur, quand il en propose une. */
export interface Installer {
  available(): boolean;
  prompt(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

type Invite = Event & { prompt(): Promise<unknown> };

/** À créer dès le démarrage : l'invitation du navigateur n'est envoyée qu'une fois. */
export function createInstaller(target: EventTarget, standalone: () => boolean): Installer {
  let invite: Invite | null = null;
  const listeners = new Set<() => void>();
  const keep = (next: Invite | null) => {
    invite = next;
    for (const listener of listeners) listener();
  };
  target.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    keep(event as Invite);
  });
  target.addEventListener("appinstalled", () => keep(null));

  return {
    available: () => invite !== null && !standalone(),
    async prompt() {
      const current = invite;
      if (!current) return;
      keep(null);
      await current.prompt();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
