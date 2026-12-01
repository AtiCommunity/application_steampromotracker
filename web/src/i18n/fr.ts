export const fr = {
  "week.title": "Semaine du {date}",

  "error.invalid_request": "La demande a été refusée.",
  "error.too_many_requests": "Trop d'essais : attendez une minute.",
  "error.internal": "Le serveur a rencontré une erreur. Réessayez plus tard.",
  "error.not_signed_in": "Votre session est terminée : reconnectez-vous.",
  "error.bad_origin": "Demande refusée : ouvrez l'application à son adresse habituelle.",
  "error.not_found": "Introuvable.",
  "error.signup_expired": "Délai dépassé : reconnectez-vous avec Steam.",
  "error.invalid_code": "Code refusé : vérifiez-le ou demandez-en un nouveau.",
  "error.invalid_key_format": "Cette clé n'a pas la forme attendue : 32 chiffres et lettres de A à F.",
  "error.unsupported_push_service": "Le service de notification de ce navigateur n'est pas pris en charge.",
  "error.unknown_subscription": "Cet abonnement n'est plus valable : réactivez les notifications.",
  "error.offline": "Pas de connexion au réseau.",
  "error.unreachable": "Le serveur est injoignable. Réessayez plus tard.",

  "failure.steam_unavailable": "Steam ne répondait pas.",
  "failure.steam_key_rejected": "Steam a refusé la clé d'API du serveur : prévenez la personne qui l'administre.",
  "failure.steam_format": "La réponse de Steam n'a pas été comprise.",
  "failure.library_inaccessible": "Votre bibliothèque Steam est inaccessible.",
  "failure.internal": "Le serveur a rencontré une erreur.",
};

export type MessageKey = keyof typeof fr;
