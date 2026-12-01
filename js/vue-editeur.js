// Éditeur de position (route #/editeur) : on pose les pièces librement, on règle le trait, les
// roques et la prise en passant, puis « Analyser cette position » ouvre l'échiquier d'analyse.
//
// Poser une pièce : la glisser depuis la réserve, ou la choisir dans la réserve puis cliquer sur
// les cases (un 2e clic sur la même pièce la retire). Retirer : la sortir de l'échiquier, ou
// l'outil « Effacer ». « Déplacer » : glisser les pièces d'une case à l'autre.

import { Chessground } from "../vendor/chessground.js";
import { FEN_DEPART } from "./echecs.js";
import {
  PLACEMENT_DEPART, PLACEMENT_VIDE, casesEnPassant, construireFen, lireFenEditeur, problemePosition, roquesPossibles,
} from "./editeur/position.js";

const $ = (sel) => document.querySelector(sel);
const ROLES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const NOMS = { k: "roi", q: "dame", r: "tour", b: "fou", n: "cavalier", p: "pion" };
const COULEURS = { w: "white", b: "black" };

let cg = null;
const etat = {
  trait: "w",
  roques: { K: true, Q: true, k: true, q: true },
  enPassant: "-",
  outil: "deplacer",   // "deplacer" | "effacer" | "wq", "bn"… (pièce à poser)
  orientation: "white",
};

/** Ouvre l'éditeur sur une position (FEN complète, ou seulement le placement). */
export function afficherEditeur(fen = FEN_DEPART) {
  const lue = lireFenEditeur(fen) ?? lireFenEditeur(FEN_DEPART);
  if (!cg) creerEchiquier();
  etat.trait = lue.trait;
  etat.roques = lue.roques;
  etat.enPassant = lue.enPassant;
  etat.orientation = lue.trait === "b" ? "black" : "white";
  choisirOutil("deplacer");
  cg.set({ fen: lue.placement, orientation: etat.orientation });
  remplirPalettes();
  // L'échiquier vient d'apparaître : chessground doit recalculer sa taille.
  requestAnimationFrame(() => cg.redrawAll());
  maj();
}

function creerEchiquier() {
  cg = Chessground($("#plateau-editeur"), {
    coordinates: true,
    animation: { duration: 120 },
    highlight: { lastMove: false, check: false },
    movable: { free: true, color: "both", showDests: false },
    premovable: { enabled: false },
    draggable: { showGhost: true, deleteOnDropOff: true },
    drawable: { enabled: false },
    events: { change: maj },
  });
  window.addEventListener("resize", () => cg.redrawAll());

  // Outil « poser une pièce » ou « effacer » : un clic sur une case agit à la place du glisser.
  const surCase = (e) => {
    if (etat.outil === "deplacer") return;
    const point = e.touches?.[0] ?? e;
    const cle = cg.getKeyAtDomPos([point.clientX, point.clientY]);
    if (!cle) return;
    e.preventDefault();
    e.stopPropagation();
    const actuelle = cg.state.pieces.get(cle);
    const piece = etat.outil === "effacer" ? undefined : pieceDe(etat.outil);
    const memePiece = piece && actuelle && actuelle.role === piece.role && actuelle.color === piece.color;
    cg.setPieces(new Map([[cle, memePiece ? undefined : piece]]));
    maj();
  };
  const plateau = $("#plateau-editeur");
  plateau.addEventListener("mousedown", surCase, true);
  plateau.addEventListener("touchstart", surCase, { capture: true, passive: false });
}

const pieceDe = (outil) => ({ color: COULEURS[outil[0]], role: ROLES[outil[1]] });

// --- Réserve de pièces ------------------------------------------------------------------

function remplirPalettes() {
  // La réserve du haut a la couleur du camp affiché en haut.
  const haut = etat.orientation === "white" ? "b" : "w";
  remplirPalette($("#palette-haut"), haut);
  remplirPalette($("#palette-bas"), haut === "w" ? "b" : "w");
}

function remplirPalette(zone, couleur) {
  zone.replaceChildren();
  for (const lettre of "kqrbnp") {
    const outil = couleur + lettre;
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "case-palette";
    bouton.dataset.outil = outil;
    bouton.title = `${NOMS[lettre]} ${couleur === "w" ? "blanc" : "noir"}`.replace(/^./, (c) => c.toUpperCase());
    bouton.setAttribute("aria-label", bouton.title);
    bouton.classList.toggle("actif", etat.outil === outil);
    const piece = document.createElement("piece");
    piece.className = `${COULEURS[couleur]} ${ROLES[lettre]}`;
    bouton.append(piece);
    // Glisser depuis la réserve : chessground suit la pièce jusqu'à la case où on la lâche.
    const glisser = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      cg.dragNewPiece(pieceDe(outil), e, true);
    };
    bouton.addEventListener("mousedown", glisser);
    bouton.addEventListener("touchstart", glisser, { passive: true });
    // Simple clic : la pièce devient l'outil (un 2e clic revient à « Déplacer »).
    bouton.addEventListener("click", () => choisirOutil(etat.outil === outil ? "deplacer" : outil));
    zone.append(bouton);
  }
}

function choisirOutil(outil) {
  etat.outil = outil;
  document.querySelectorAll("#vue-editeur [data-outil]").forEach((b) => b.classList.toggle("actif", b.dataset.outil === outil));
  $("#plateau-editeur").classList.toggle("pose", outil !== "deplacer");
}

document.querySelectorAll(".outils [data-outil]").forEach((b) =>
  b.addEventListener("click", () => choisirOutil(b.dataset.outil)),
);

// --- Réglages et FEN -------------------------------------------------------------------------

function fenActuelle() {
  return construireFen({ placement: cg.getFen(), trait: etat.trait, roques: etat.roques, enPassant: etat.enPassant });
}

/** Met à jour les réglages possibles, la FEN affichée et le message d'erreur. */
function maj() {
  if (!cg) return;
  const placement = cg.getFen();
  $("#editeur-trait").value = etat.trait;

  const possibles = roquesPossibles(placement);
  document.querySelectorAll("[data-roque]").forEach((caseACocher) => {
    const r = caseACocher.dataset.roque;
    caseACocher.disabled = !possibles[r];
    caseACocher.checked = possibles[r] && etat.roques[r];
    caseACocher.closest("label").classList.toggle("inactif", !possibles[r]);
    caseACocher.closest("label").title = possibles[r] ? "" : "Le roi et la tour ne sont plus sur leurs cases de départ.";
  });

  const ep = $("#editeur-ep");
  const cases = casesEnPassant(placement, etat.trait);
  if (!cases.includes(etat.enPassant)) etat.enPassant = "-";
  ep.replaceChildren(new Option("aucune", "-"), ...cases.map((c) => new Option(c, c)));
  ep.value = etat.enPassant;
  ep.disabled = !cases.length;

  const fen = fenActuelle();
  if (document.activeElement !== $("#editeur-fen")) $("#editeur-fen").value = fen;
  const probleme = problemePosition(fen);
  $("#editeur-erreur").textContent = probleme ?? "";
  $("#editeur-analyser").disabled = Boolean(probleme);
}

$("#editeur-trait").addEventListener("change", (e) => { etat.trait = e.target.value; maj(); });
document.querySelectorAll("[data-roque]").forEach((caseACocher) =>
  caseACocher.addEventListener("change", () => { etat.roques[caseACocher.dataset.roque] = caseACocher.checked; maj(); }),
);
$("#editeur-ep").addEventListener("change", (e) => { etat.enPassant = e.target.value; maj(); });

// FEN tapée ou collée : appliquée quand on valide (Entrée) ou qu'on quitte le champ.
function appliquerFenSaisie() {
  const lue = lireFenEditeur($("#editeur-fen").value);
  if (!lue) {
    $("#editeur-erreur").textContent = "Cette FEN est illisible : vérifie les 8 rangées séparées par des « / ».";
    $("#editeur-analyser").disabled = true;
    return;
  }
  Object.assign(etat, { trait: lue.trait, roques: lue.roques, enPassant: lue.enPassant });
  cg.set({ fen: lue.placement });
  maj();
}
$("#editeur-fen").addEventListener("change", appliquerFenSaisie);
$("#editeur-fen").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    appliquerFenSaisie();
  }
});

$("#editeur-depart").addEventListener("click", () => {
  Object.assign(etat, { trait: "w", roques: { K: true, Q: true, k: true, q: true }, enPassant: "-" });
  cg.set({ fen: PLACEMENT_DEPART });
  maj();
});
$("#editeur-vider").addEventListener("click", () => {
  etat.enPassant = "-";
  cg.set({ fen: PLACEMENT_VIDE });
  maj();
});
$("#editeur-retourner").addEventListener("click", () => {
  etat.orientation = etat.orientation === "white" ? "black" : "white";
  cg.set({ orientation: etat.orientation });
  remplirPalettes();
});

// Les boutons du bas : app.js s'occupe de la navigation.
$("#editeur-analyser").addEventListener("click", () => {
  const fen = fenActuelle();
  if (problemePosition(fen)) return;
  document.dispatchEvent(new CustomEvent("analyser-position", { detail: fen }));
});
$("#editeur-annuler").addEventListener("click", () => document.dispatchEvent(new CustomEvent("quitter-editeur")));
