/** Texte comparé par toutes les recherches : sans casse ni accents. Aucun import : l'application le partage. */
export const plain = (text: string): string => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
