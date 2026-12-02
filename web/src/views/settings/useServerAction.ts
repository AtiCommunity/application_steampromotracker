import { useState } from "react";
import type { ClientError } from "../../api/client.ts";
import type { ViewProps } from "../types.ts";

export interface Feedback {
  error: boolean;
  text: string;
}

/** Une action qui demande le serveur : attente, message, et retour à la connexion si la session est finie. */
export function useServerAction({ t, onExpired }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function run(action: () => Promise<Feedback | ClientError | null>) {
    setBusy(true);
    setFeedback(null);
    const result = await action();
    setBusy(false);
    if (result === "not_signed_in") return onExpired();
    setFeedback(typeof result === "string" ? { error: true, text: t(`error.${result}`) } : result);
  }

  return { busy, feedback, setFeedback, run };
}
