import type { MessageKey } from "./fr.ts";

export const en: Record<MessageKey, string> = {
  "week.title": "Week of {date}",

  "error.invalid_request": "The request was refused.",
  "error.too_many_requests": "Too many attempts: wait a minute.",
  "error.internal": "The server ran into an error. Try again later.",
  "error.not_signed_in": "Your session has ended: sign in again.",
  "error.bad_origin": "Request refused: open the app at its usual address.",
  "error.not_found": "Not found.",
  "error.signup_expired": "Time ran out: sign in with Steam again.",
  "error.invalid_code": "Code refused: check it or ask for a new one.",
  "error.invalid_key_format": "This key does not have the expected form: 32 digits and letters from A to F.",
  "error.unsupported_push_service": "This browser's notification service is not supported.",
  "error.unknown_subscription": "This subscription is no longer valid: turn notifications on again.",
  "error.offline": "No network connection.",
  "error.unreachable": "The server cannot be reached. Try again later.",

  "failure.steam_unavailable": "Steam was not responding.",
  "failure.steam_key_rejected": "Steam refused the server's API key: tell the person who runs it.",
  "failure.steam_format": "Steam's answer could not be understood.",
  "failure.library_inaccessible": "Your Steam library cannot be read.",
  "failure.internal": "The server ran into an error.",
};
