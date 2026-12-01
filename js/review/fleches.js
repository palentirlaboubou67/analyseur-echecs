// Flèches et cases du coach sur l'échiquier (revue de partie), avec un code couleur :
//  - vert   : le meilleur coup qu'il fallait jouer à la place (si le coup joué n'était pas le meilleur) ;
//  - orange : l'idée du coup joué (fourchette, clouage, découverte, prise gratuite, échec, mat) ;
//  - rouge  : le danger créé par une erreur (la réponse qui la punit, les pièces laissées en prise) ;
//  - bleu   : la réponse probable de l'adversaire après un bon coup.
// Comme les explications, tout vient de faits vérifiés sur l'échiquier ou des lignes de Stockfish.
// Fonction pure, testée dans tests/tests.js.

import { Chess, Position, jouerUci } from "../echecs.js";
import { piecesEnPrise, tactiqueDuCoup } from "../explication/faits.js";
import { BONNES_CATEGORIES } from "./classification.js";

export const COULEURS_COACH = { meilleur: "green", idee: "yellow", danger: "red", reponse: "blue" };
export const LIBELLES_COACH = {
  meilleur: "Meilleur coup", idee: "Idée du coup", danger: "Danger", reponse: "Réponse probable de l'adversaire",
};
// Pinceaux de chessground, adoucis (mêmes couleurs que la légende dans css/app.css).
export const BROSSES = {
  green: { key: "g", color: "#5fa83a", opacity: 0.85, lineWidth: 10 },
  red: { key: "r", color: "#e0473a", opacity: 0.85, lineWidth: 10 },
  blue: { key: "b", color: "#3d8fdc", opacity: 0.85, lineWidth: 10 },
  yellow: { key: "y", color: "#f29b1d", opacity: 0.9, lineWidth: 10 },
  paleBlue: { key: "pb", color: "#3d8fdc", opacity: 0.45, lineWidth: 15 }, // coup suivant d'une ligne
};
// Coups sans flèche « il fallait jouer » : le meilleur coup a été joué, ou c'est de la théorie.
const SANS_CORRECTION = new Set(["brillant", "tresbon", "meilleur", "livre"]);

/**
 * fenAvant : position avant le coup ; uci : le coup joué ; classification : sa catégorie ;
 * meilleur : {uci} du meilleur coup (ou null) ; lignesApres : lignes de Stockfish après le coup.
 * -> [{orig, dest?, role}] (sans dest : la case est entourée). role : meilleur | idee | danger | reponse.
 */
export function flechesCoach({ fenAvant, uci, classification, meilleur = null, lignesApres = [] }) {
  const partie = new Chess(fenAvant);
  const coup = jouerUci(partie, uci);
  if (!coup) return [];
  const fenApres = partie.fen();
  const camp = coup.color;
  const adverse = camp === "w" ? "b" : "w";
  const apres = new Position(fenApres);
  const bonCoup = BONNES_CATEGORIES.has(classification);
  const formes = [];
  const fleche = (orig, dest, role) => formes.push({ orig, dest, role });
  const cercle = (orig, role) => formes.push({ orig, role });

  // Vert : ce qu'il fallait jouer.
  if (meilleur && meilleur.uci !== uci && !SANS_CORRECTION.has(classification)) {
    fleche(meilleur.uci.slice(0, 2), meilleur.uci.slice(2, 4), "meilleur");
  }

  // Orange : l'idée tactique d'un bon coup.
  if (bonCoup && classification !== "livre") {
    const t = tactiqueDuCoup(fenAvant, uci);
    const roiAdverse = apres.roi(adverse);
    if (t?.type === "mat") {
      if (roiAdverse) cercle(roiAdverse, "idee");
    } else if (t?.type === "fourchette") {
      for (const [, sq] of t.cibles) fleche(t.case, sq, "idee");
    } else if (t?.type === "clouage") {
      const [, cloue] = t.cibles[0];
      fleche(t.case, cloue, "idee");
      if (roiAdverse) cercle(roiAdverse, "idee");
    } else if (t?.type === "decouverte") {
      for (const [, sq] of t.cibles) fleche(t.case, sq, "idee");
    } else if (t?.type === "prise_gratuite") {
      cercle(t.case, "idee");
    } else if (t?.type === "echec" && roiAdverse) {
      fleche(t.case, roiAdverse, "idee");
    }
  }

  // Rouge (après une erreur) ou bleu (après un bon coup) : la meilleure réponse de l'adversaire.
  const reponse = lignesApres[0]?.uci?.[0];
  if (reponse && !partie.isGameOver()) {
    fleche(reponse.slice(0, 2), reponse.slice(2, 4), bonCoup ? "reponse" : "danger");
  }
  // Rouge : les pièces que l'erreur laisse en prise.
  if (!bonCoup) for (const [, sq] of piecesEnPrise(apres, camp)) cercle(sq, "danger");

  // Une même flèche (ou case) n'est dessinée qu'une fois : la première couleur l'emporte.
  const vues = new Set();
  return formes.filter(({ orig, dest }) => {
    const cle = `${orig}-${dest ?? ""}`;
    if (vues.has(cle)) return false;
    vues.add(cle);
    return true;
  });
}
