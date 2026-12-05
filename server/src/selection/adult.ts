/** Filtre de contenu adulte : un jeu portant l'une de ces étiquettes Steam est masqué des comptes qui l'ont activé (`accounts.hide_adult`). */
export const ADULT_TAG_IDS: readonly number[] = [
  12095, // Sexual Content
  6650, // Nudity
  24904, // NSFW
  9130, // Hentai
];

const IDS = ADULT_TAG_IDS.join(",");

/** Vrai pour un jeu à masquer : compte (`account`) qui filtre et jeu (`info`, ligne de `game_infos`) à étiquette adulte. */
export const adultClause = (info = "i", account = "a") => `(${account}.hide_adult AND ${info}.tag_ids && ARRAY[${IDS}]::int[])`;
