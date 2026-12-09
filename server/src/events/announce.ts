import type { FastifyRequest } from "fastify";
import type { EventHub, LiveEvent } from "./hub.ts";

const ORIGIN = /^[A-Za-z0-9_-]{8,64}$/;

/** L'identifiant de la page qui écrit (en-tête `X-Live-Id`) : ce flux-là ne reçoit pas son propre changement. */
export function liveIdOf(request: FastifyRequest): string | undefined {
  const value = request.headers["x-live-id"];
  return typeof value === "string" && ORIGIN.test(value) ? value : undefined;
}

/** Après une écriture réussie : prévient les autres pages ouvertes du même compte. */
export function announce(events: EventHub, request: FastifyRequest, scope: Extract<LiveEvent, { type: "account" }>["scope"]): void {
  events.publish({ type: "account", scope }, request.account!.id, liveIdOf(request));
}
