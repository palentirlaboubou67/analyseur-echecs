// Éditeur de position : construire une FEN à partir des réglages, et vérifier que la position est
// possible avant de la donner à Stockfish (une position impossible peut le bloquer).
// Fonctions pures, testées dans tests/tests.js.

import { Chess, Position } from "../echecs.js";

export const PLACEMENT_DEPART = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
export const PLACEMENT_VIDE = "8/8/8/8/8/8/8/8";
const RE_RANGEE = /^[pnbrqkPNBRQK1-8]+$/;

/** Placement FEN -> Map "e4" -> lettre de la pièce ("P", "k"…), ou null si illisible. */
export function lirePlacement(placement) {
  const rangees = (placement ?? "").split("/");
  if (rangees.length !== 8) return null;
  const cases = new Map();
  for (let i = 0; i < 8; i++) {
    if (!RE_RANGEE.test(rangees[i])) return null;
    let colonne = 0;
    for (const ch of rangees[i]) {
      if (/\d/.test(ch)) colonne += Number(ch);
      else {
        if (colonne > 7) return null;
        cases.set("abcdefgh"[colonne] + (8 - i), ch);
        colonne += 1;
      }
    }
    if (colonne !== 8) return null;
  }
  return cases;
}

/** Roques encore possibles d'après la place des rois et des tours : {K, Q, k, q}. */
export function roquesPossibles(placement) {
  const c = lirePlacement(placement) ?? new Map();
  return {
    K: c.get("e1") === "K" && c.get("h1") === "R",
    Q: c.get("e1") === "K" && c.get("a1") === "R",
    k: c.get("e8") === "k" && c.get("h8") === "r",
    q: c.get("e8") === "k" && c.get("a8") === "r",
  };
}

/**
 * Cases de prise en passant possibles : le camp adverse vient d'avancer un pion de deux cases.
 * Trait aux Blancs : pion noir en X5, cases X6 et X7 vides -> "X6" (et symétrique pour les Noirs).
 */
export function casesEnPassant(placement, trait) {
  const c = lirePlacement(placement);
  if (!c) return [];
  const [pion, arrivee, cible, depart] = trait === "w" ? ["p", 5, 6, 7] : ["P", 4, 3, 2];
  return [..."abcdefgh"]
    .filter((f) => c.get(f + arrivee) === pion && !c.has(f + cible) && !c.has(f + depart))
    .map((f) => f + cible);
}

/**
 * FEN complète. roques : {K, Q, k, q} souhaités (ceux qui sont impossibles sont ignorés) ;
 * enPassant : "-" ou une case (ignorée si elle n'est pas possible).
 */
export function construireFen({ placement, trait = "w", roques = {}, enPassant = "-" }) {
  const possibles = roquesPossibles(placement);
  const droits = ["K", "Q", "k", "q"].filter((r) => roques[r] && possibles[r]).join("") || "-";
  const ep = casesEnPassant(placement, trait).includes(enPassant) ? enPassant : "-";
  return `${placement} ${trait} ${droits} ${ep} 0 1`;
}

/** Découpe une FEN collée dans le champ : {placement, trait, roques, enPassant} ou null. */
export function lireFenEditeur(texte) {
  const [placement, trait = "w", droits = "-", ep = "-"] = (texte ?? "").trim().split(/\s+/);
  if (!lirePlacement(placement) || !/^[wb]$/.test(trait) || !/^(-|[KQkq]{1,4})$/.test(droits)) return null;
  return {
    placement, trait,
    roques: { K: droits.includes("K"), Q: droits.includes("Q"), k: droits.includes("k"), q: droits.includes("q") },
    enPassant: /^[a-h][36]$/.test(ep) ? ep : "-",
  };
}

/** Pourquoi la position ne peut pas être analysée (phrase en français), ou null si elle est valide. */
export function problemePosition(fen) {
  const [placement, trait] = fen.split(" ");
  const cases = lirePlacement(placement);
  if (!cases) return "La position est illisible.";
  const pieces = [...cases.values()];
  const compte = (lettre) => pieces.filter((p) => p === lettre).length;

  for (const [roi, camp] of [["K", "blanc"], ["k", "noir"]]) {
    const n = compte(roi);
    if (n === 0) return `Il manque le roi ${camp}.`;
    if (n > 1) return `Il ne peut y avoir qu'un seul roi ${camp}.`;
  }
  for (const [sq, p] of cases) {
    if ((p === "P" || p === "p") && (sq[1] === "1" || sq[1] === "8")) {
      return `Un pion ne peut pas être sur la première ou la dernière rangée (${sq}).`;
    }
  }
  for (const [blancs, camp] of [[true, "Blancs"], [false, "Noirs"]]) {
    const siennes = pieces.filter((p) => (p === p.toUpperCase()) === blancs);
    if (siennes.length > 16) return `Les ${camp} ont plus de 16 pièces.`;
    if (compte(blancs ? "P" : "p") > 8) return `Les ${camp} ont plus de 8 pions.`;
  }
  // Le camp qui vient de jouer ne peut pas avoir laissé son roi en échec.
  const position = new Position(fen);
  const autre = trait === "w" ? "b" : "w";
  if (position.attaquants(position.roi(autre), trait).length) {
    const [qui, aQui] = trait === "w" ? ["noir", "aux Blancs"] : ["blanc", "aux Noirs"];
    return `Le roi ${qui} est en échec alors que c'est ${aQui} de jouer : position impossible.`;
  }
  try {
    new Chess(fen); // dernier garde-fou : la bibliothèque d'échecs doit l'accepter
  } catch (err) {
    return `Position refusée (${err.message}).`;
  }
  return null;
}
