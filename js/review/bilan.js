// Bilan d'une partie analysée : niveau estimé de chaque joueur, moments clés, phrase de résumé.
// Fonctions pures (pas de moteur, pas d'affichage) : testées dans tests/tests.js.

import { CATEGORIES, SEUIL_IMPRECISION } from "./classification.js";

// --- Niveau estimé (« Elo de la partie ») ------------------------------------------------
//
// Il n'existe pas de formule officielle publique. C'est une ESTIMATION, affichée comme telle :
//  - Elo du joueur connu (en-tête du PGN) : on part de cet Elo et on le corrige selon l'écart entre
//    la précision obtenue et la précision attendue à ce niveau (30 points d'Elo par point de
//    précision), sans s'en écarter de plus de 400 points. Comme le « Game Rating » de chess.com,
//    c'est une performance relative au niveau habituel : une seule partie (surtout en zeitnot)
//    ne dit pas grand-chose de plus.
//  - Elo inconnu : conversion directe de la précision par interpolation entre des repères
//    (ordres de grandeur : ~70 % vers 950 Elo, ~90 % vers 2 000 Elo).

const REPERES = [
  [0, 100], [40, 250], [50, 400], [60, 650], [70, 950], [75, 1150], [80, 1400],
  [85, 1700], [90, 2000], [94, 2300], [97, 2600], [100, 2900],
];
export const COUPS_MIN_NIVEAU = 8; // en dessous, trop peu de coups pour estimer quoi que ce soit
const ELO_PAR_POINT = 30;
const ECART_MAX = 400;

const interpoler = (x, points) => {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1], [x2, y2] = points[i];
    if (x <= x2) return y1 + ((x - x1) * (y2 - y1)) / (x2 - x1);
  }
  return points.at(-1)[1];
};
const eloDePrecision = (p) => interpoler(p, REPERES);
const precisionAttendue = (elo) => interpoler(elo, REPERES.map(([p, e]) => [e, p]));
const arrondi50 = (x) => Math.round(x / 50) * 50;

/**
 * Précision (0-100), nombre de coups joués par ce joueur et, si connu, son Elo
 * -> Elo estimé pour cette partie, arrondi à 50, ou null.
 */
export function niveauEstime(precision, nbCoups, eloConnu = null) {
  if (precision == null || !Number.isFinite(precision) || nbCoups < COUPS_MIN_NIVEAU) return null;
  const p = Math.max(0, Math.min(100, precision));
  const elo = Number(eloConnu);
  if (eloConnu != null && eloConnu !== "" && Number.isFinite(elo) && elo > 0) {
    const ecart = ELO_PAR_POINT * (p - precisionAttendue(elo));
    return Math.max(100, arrondi50(elo + Math.max(-ECART_MAX, Math.min(ECART_MAX, ecart))));
  }
  return arrondi50(eloDePrecision(p));
}

// --- Moments clés -------------------------------------------------------------------------

/** Catégories qui font d'un coup un moment clé. */
export const CATEGORIES_CLES = new Set(["brillant", "tresbon", "manquee", "erreur", "gaffe"]);

/**
 * Demi-coups (ply) à revoir, dans l'ordre : le dernier coup de théorie (fin de l'ouverture), puis
 * chaque coup brillant, très bon, occasion manquée, erreur ou gaffe.
 * camp : "blancs", "noirs" ou null (les deux). Le dernier coup de théorie compte pour les deux camps.
 */
export function momentsCles(partie, coupsAnalyses, camp = null) {
  const plies = [];
  let dernierLivre = 0;
  coupsAnalyses.forEach((c, i) => { if (c.classification === "livre") dernierLivre = i + 1; });
  if (dernierLivre && dernierLivre < coupsAnalyses.length) plies.push(dernierLivre);
  coupsAnalyses.forEach((c, i) => {
    const couleur = partie.coups[i].couleur;
    if (CATEGORIES_CLES.has(c.classification) && (!camp || couleur === camp)) plies.push(i + 1);
  });
  return [...new Set(plies)].sort((a, b) => a - b);
}

// --- Phrase de résumé ------------------------------------------------------------------------

const GRAVES = new Set(["erreur", "gaffe", "manquee"]);
const nomCamp = (couleur) => (couleur === "blancs" ? "des Blancs" : "des Noirs");

/**
 * Deux ou trois phrases factuelles sur le déroulé de la partie, à partir de la classification
 * et de l'évaluation finale. Rien n'est inventé : chaque phrase s'appuie sur un coup classé.
 */
export function resumeDeroule(partie, analyse) {
  const phrases = [];
  // Une occasion manquée peut venir d'une simple imprécision : on ne garde que les vraies erreurs.
  const graves = analyse.coups.filter((c) => GRAVES.has(c.classification) && c.perte > SEUIL_IMPRECISION);
  const nb = { blancs: 0, noirs: 0 };
  for (const c of graves) nb[partie.coups[c.ply - 1].couleur] += 1;

  if (!graves.length) {
    phrases.push("Partie propre : aucune erreur grave, ni d'un côté ni de l'autre.");
  } else {
    // Le tournant : la première erreur grave qui fait vraiment changer l'évaluation de camp
    // (ou, à défaut, la plus coûteuse).
    const bascule = graves.find((c) => (c.gain_avant >= 40 && c.gain_apres < 40)) ?? [...graves].sort((a, b) => b.perte - a.perte)[0];
    const coup = partie.coups[bascule.ply - 1];
    const libelle = CATEGORIES[bascule.classification].libelle.toLowerCase();
    phrases.push(`Le tournant : ${coup.numero}${coup.couleur === "blancs" ? "." : "…"} ${coup.san}, ${libelle} ${nomCamp(coup.couleur)}.`);
    const detail = (n) => (n ? `${n} erreur${n > 1 ? "s" : ""} grave${n > 1 ? "s" : ""}` : "aucune erreur grave");
    phrases.push(`Les Blancs : ${detail(nb.blancs)} ; les Noirs : ${detail(nb.noirs)}.`);
  }

  const fin = { "1-0": "Victoire des Blancs.", "0-1": "Victoire des Noirs.", "1/2-1/2": "Partie nulle." }[partie.resultat];
  if (fin) phrases.push(fin);
  return phrases;
}
