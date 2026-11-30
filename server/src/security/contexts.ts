/** Contexte lié au chiffrement de la clé personnelle : elle ne se déchiffre que pour son compte. */
export const keyContext = (accountId: number) => `steam-key:${accountId}`;
