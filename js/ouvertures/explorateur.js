// Explorateur d'ouvertures, entièrement hors ligne :
//  - « Théorie » : les coups de la base d'ouvertures Lichess (CC0) depuis la position, avec le nom
//    de l'ouverture où chacun mène ;
//  - « Mes parties » : ce qui a été joué depuis cette position dans les parties chess.com importées
//    du joueur, avec ses résultats (victoires / nulles / défaites de SON point de vue).
// Fonctions pures, testées dans tests/tests.js.

import { Chess, cle, jouerUci } from "../echecs.js";
import { lirePgn } from "../importation/pgn.js";

export const DEMI_COUPS_MAX = 30; // l'explorateur couvre les 15 premiers coups
const PARTIES_PAR_POSITION = 8;

/** Coups de théorie depuis `fen` : [{uci, san, nb, nom}], du plus répertorié au moins répertorié. */
export function coupsTheorie(base, fen) {
  return base.coupsLivre(fen)
    .map(({ uci, nb }) => {
      const partie = new Chess(fen);
      const coup = jouerUci(partie, uci);
      if (!coup) return null;
      return { uci, san: coup.san, nb, nom: base.nomPosition(partie.fen())?.nom_fr ?? null };
    })
    .filter(Boolean)
    .sort((a, b) => b.nb - a.nb);
}

/**
 * Index des positions atteintes dans les parties de `pseudo` (les autres sont ignorées).
 * parties : [{pgn, resume}] tels qu'enregistrés à l'import chess.com.
 * -> Map clé de position -> {total, coups: Map uci -> {uci, san, n, victoires, nulles, defaites}, parties: [...]}
 */
export function indexerParties(parties, pseudo, { cadence = null, demiCoupsMax = DEMI_COUPS_MAX } = {}) {
  const index = new Map();
  const moi = (pseudo ?? "").trim().toLowerCase();
  if (!moi) return index;
  // Les plus récentes d'abord : la liste « tes parties passées par ici » commence par elles.
  const miennes = parties
    .filter((p) => p?.resume && p.pgn && p.resume.joueur?.pseudo?.toLowerCase() === moi)
    .filter((p) => !cadence || p.resume.cadence?.classe === cadence)
    .sort((a, b) => (b.resume.date ?? "").localeCompare(a.resume.date ?? ""));

  for (const { pgn, resume } of miennes) {
    let partie;
    try {
      partie = lirePgn(pgn);
    } catch {
      continue; // PGN abîmé : on l'ignore
    }
    const fens = [partie.fen_depart, ...partie.coups.map((c) => c.fen)];
    const vues = new Set(); // une partie ne compte qu'une fois par position (répétitions)
    for (let ply = 0; ply < Math.min(fens.length, demiCoupsMax + 1); ply++) {
      const k = cle(fens[ply]);
      if (vues.has(k)) continue;
      vues.add(k);
      if (!index.has(k)) index.set(k, { total: 0, coups: new Map(), parties: [] });
      const entree = index.get(k);
      entree.total += 1;
      if (entree.parties.length < PARTIES_PAR_POSITION) entree.parties.push({ id: resume.id, ply, resume });
      const suivant = partie.coups[ply];
      if (!suivant || ply >= demiCoupsMax) continue;
      if (!entree.coups.has(suivant.uci)) {
        entree.coups.set(suivant.uci, { uci: suivant.uci, san: suivant.san, n: 0, victoires: 0, nulles: 0, defaites: 0 });
      }
      const stats = entree.coups.get(suivant.uci);
      stats.n += 1;
      if (resume.resultat === "victoire") stats.victoires += 1;
      else if (resume.resultat === "nulle") stats.nulles += 1;
      else stats.defaites += 1;
    }
  }
  return index;
}

/** Statistiques de la position `fen` : {total, coups (les plus joués d'abord), parties}. */
export function statsPosition(index, fen) {
  const entree = index.get(cle(fen));
  if (!entree) return { total: 0, coups: [], parties: [] };
  return {
    total: entree.total,
    coups: [...entree.coups.values()].sort((a, b) => b.n - a.n || a.san.localeCompare(b.san)),
    parties: entree.parties,
  };
}

/** Pourcentages arrondis {v, n, d} dont la somme fait 100 (méthode du plus grand reste). */
export function pourcentages({ victoires, nulles, defaites }) {
  const total = victoires + nulles + defaites;
  if (!total) return { v: 0, n: 0, d: 0 };
  const bruts = [victoires, nulles, defaites].map((x) => (100 * x) / total);
  const entiers = bruts.map(Math.floor);
  let reste = 100 - entiers.reduce((a, b) => a + b, 0);
  const ordre = bruts.map((b, i) => [b - entiers[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of ordre) {
    if (reste <= 0) break;
    entiers[i] += 1;
    reste -= 1;
  }
  return { v: entiers[0], n: entiers[1], d: entiers[2] };
}
