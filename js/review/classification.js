// Classification des coups, inspirée de chess.com mais fondée sur le % de gain perdu :
// perte = % de gain du joueur avant le coup - % de gain après le coup joué.

import { Chess, Position, VALEURS, jouerUci } from "../echecs.js";

export const SEUIL_EXCELLENT = 2;
export const SEUIL_BON = 5;
export const SEUIL_IMPRECISION = 10;
export const SEUIL_ERREUR = 20;

// Brillant : vrai sacrifice, position pas déjà gagnée d'avance, et pas perdante ensuite.
const BRILLANT_GAIN_AVANT_MAX = 90;
const BRILLANT_GAIN_APRES_MIN = 45;
const SACRIFICE_MINIMUM = 2;
// Occasion manquée : l'adversaire venait de se tromper et on ne l'a pas puni (sans devenir perdant).
const MANQUEE_GAIN_AVANT_MIN = 60;
const MANQUEE_GAIN_APRES_MIN = 40;
// Très bon coup : le meilleur coup était le SEUL bon coup. Le 2e meilleur coup de Stockfish faisait
// perdre au moins 15 % de chances de gain, et la position n'était ni perdue ni déjà gagnée d'avance.
export const SEUIL_TRES_BON = 15;
const TRES_BON_GAIN_MIN = 25;
const TRES_BON_GAIN_MAX = 97;

export const CATEGORIES = {
  brillant: { libelle: "Brillant", symbole: "!!" },
  tresbon: { libelle: "Très bon coup", symbole: "!" },
  meilleur: { libelle: "Meilleur coup", symbole: "★" },
  excellent: { libelle: "Excellent", symbole: "✓✓" },
  bon: { libelle: "Bon", symbole: "✓" },
  livre: { libelle: "Coup de livre", symbole: "▤" },
  imprecision: { libelle: "Imprécision", symbole: "?!" },
  erreur: { libelle: "Erreur", symbole: "?" },
  manquee: { libelle: "Occasion manquée", symbole: "✗" },
  gaffe: { libelle: "Gaffe", symbole: "??" },
};

/** Catégories qui comptent comme de bons coups (le coach félicite, pas de flèche de correction). */
export const BONNES_CATEGORIES = new Set(["brillant", "tresbon", "meilleur", "excellent", "bon", "livre"]);

/**
 * gainAvant / gainApres : % de gain du joueur avant et après son coup.
 * ecartSecond : % de gain perdu par le 2e meilleur coup de Stockfish par rapport au meilleur (0 si inconnu).
 * reaction : le coup est une reprise ou sauve une pièce attaquée (un « seul coup » évident, pas un très bon coup).
 */
export function classer(gainAvant, gainApres, { estMeilleur = false, coupUnique = false, sacrifice = false,
  erreurAdverseAvant = false, livre = false, ecartSecond = 0, reaction = false } = {}) {
  if (livre) return "livre";
  const perte = Math.max(0, gainAvant - gainApres);
  let categorie;
  if (estMeilleur || coupUnique) categorie = "meilleur";
  else if (perte <= SEUIL_EXCELLENT) categorie = "excellent";
  else if (perte <= SEUIL_BON) categorie = "bon";
  else if (perte <= SEUIL_IMPRECISION) categorie = "imprecision";
  else if (perte <= SEUIL_ERREUR) categorie = "erreur";
  else categorie = "gaffe";

  if (sacrifice && (categorie === "meilleur" || categorie === "excellent")
      && gainAvant <= BRILLANT_GAIN_AVANT_MAX && gainApres >= BRILLANT_GAIN_APRES_MIN) return "brillant";
  if (estMeilleur && !coupUnique && !reaction && ecartSecond >= SEUIL_TRES_BON
      && gainAvant >= TRES_BON_GAIN_MIN && gainAvant <= TRES_BON_GAIN_MAX) return "tresbon";
  if (erreurAdverseAvant && ["imprecision", "erreur", "gaffe"].includes(categorie)
      && gainAvant >= MANQUEE_GAIN_AVANT_MIN && gainApres >= MANQUEE_GAIN_APRES_MIN) return "manquee";
  return categorie;
}

/**
 * Le coup laisse-t-il une pièce (pas un pion) à prendre avec perte d'au moins 2 points ?
 * Estimation simple sur la case d'arrivée ; c'est le moteur qui dit si le sacrifice est bon.
 */
export function estSacrifice(fen, uci) {
  const avant = new Position(fen);
  const piece = avant.piece(uci.slice(0, 2));
  if (!piece || piece.type === "p" || piece.type === "k" || uci.length > 4) return false;
  const partie = new Chess(fen);
  const coup = jouerUci(partie, uci);
  if (!coup) return false;
  const prise = coup.captured ? VALEURS[coup.captured] : 0;
  const apres = new Position(partie.fen());
  const arrivee = uci.slice(2, 4);
  const defenseurs = apres.attaquants(arrivee, piece.color);
  let attaquants = apres.attaquants(arrivee, piece.color === "w" ? "b" : "w").map((c) => apres.piece(c).type);
  if (defenseurs.length) attaquants = attaquants.filter((t) => t !== "k"); // le roi ne prend pas une pièce défendue
  if (!attaquants.length) return false;
  const valeur = VALEURS[piece.type];
  const risque = defenseurs.length
    ? valeur - Math.min(...attaquants.map((t) => VALEURS[t])) - prise
    : valeur - prise;
  return risque >= SACRIFICE_MINIMUM;
}

/**
 * Coup « réflexe » : reprendre sur la case où l'adversaire vient de prendre, ou mettre à l'abri une
 * pièce attaquée (non défendue, ou attaquée par moins cher). Ce sont souvent les seuls bons coups,
 * mais ils sont évidents : on ne les compte pas comme « très bons coups ».
 * uciPrecedent : coup adverse qui vient d'être joué (ou null).
 */
export function estReaction(fen, uci, uciPrecedent = null) {
  const avant = new Position(fen);
  const depart = uci.slice(0, 2), arrivee = uci.slice(2, 4);
  const piece = avant.piece(depart);
  if (!piece) return false;
  if (uciPrecedent && uciPrecedent.slice(2, 4) === arrivee && avant.piece(arrivee)) return true; // reprise
  if (piece.type === "p" || piece.type === "k") return false;
  const adverse = piece.color === "w" ? "b" : "w";
  const attaquants = avant.attaquants(depart, adverse);
  if (!attaquants.length) return false;
  const defenseurs = avant.attaquants(depart, piece.color);
  const moinsCher = Math.min(...attaquants.map((sq) => VALEURS[avant.piece(sq).type] || 100));
  return !defenseurs.length || moinsCher < VALEURS[piece.type];
}
