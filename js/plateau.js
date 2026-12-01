// Vue d'une partie : échiquier, liste des coups, navigation, pendules.

import { Chessground } from "../vendor/chessground.js";
import { Chess, FEN_DEPART, cle, jouerUci } from "./echecs.js";
import { sonDuCoup } from "./sons.js";
import { formaterDuree, tempsParCoup } from "./review/temps.js";
import { menaces } from "./explication/faits.js";
import { BROSSES } from "./review/fleches.js";

const $ = (sel) => document.querySelector(sel);

let cg = null;
const etat = { id: null, partie: null, resume: null, ply: 0, orientation: "white", fenAffichee: null };

// Les autres modules (analyse) s'abonnent aux changements au lieu d'être appelés en dur.
//  - partie : une nouvelle partie est affichée ;
//  - position : le coup courant de la partie change (navigation) ;
//  - affichage : la position dessinée change (partie OU variante / ligne de Stockfish).
const abonnes = { partie: [], position: [], affichage: [] };
export const surNouvellePartie = (fn) => abonnes.partie.push(fn);
export const surChangementPosition = (fn) => abonnes.position.push(fn);
export const surAffichage = (fn) => abonnes.affichage.push(fn);
// Coup joué à la main sur l'échiquier : fn(fenAvant, uci). Géré par vue-ligne.js (variante libre).
let surCoup = null;
export const surCoupJoue = (fn) => { surCoup = fn; };
// Capteur prioritaire (mode « Réessayer ») : s'il renvoie true, le coup ne crée pas de variante.
let capteur = null;
export const capterCoups = (fn) => { capteur = fn; };

export function idAffiche() {
  return etat.id;
}

/** Dernier coup surligné sur l'échiquier ("e2e4"), ou null. */
export function dernierCoupAffiche() {
  const dernier = cg?.state.lastMove;
  return dernier?.length === 2 ? dernier.join("") : null;
}

/** Recalcule la taille de l'échiquier (après qu'il a été caché puis réaffiché). */
export function redessiner() {
  cg?.redrawAll();
  appliquerFormes();
}

/** État courant en lecture : {id, partie, ply, orientation, fenAffichee}. */
export function etatPlateau() {
  return etat;
}

// --- Flèches : celles des modules + les menaces (option) --------------------------------

let formesProgramme = [];
let menacesActives = false;

function appliquerFormes() {
  // Échiquier caché (éditeur, entraînement) : chessground ne peut pas placer les flèches sans taille.
  // Elles seront dessinées par redessiner() quand il réapparaîtra.
  if (!cg || !$("#plateau").offsetWidth) return;
  const rouges = menacesActives && etat.fenAffichee
    ? menaces(etat.fenAffichee).map(({ orig, dest }) => ({ orig, dest, brush: "red" }))
    : [];
  cg.setAutoShapes([...formesProgramme, ...rouges]);
}

/** Flèches et cercles dessinés par le programme (format chessground DrawShape). */
export function definirFleches(formes) {
  formesProgramme = formes;
  appliquerFormes();
}

/** Option « Afficher les menaces » : flèches rouges vers les pièces du camp au trait en danger. */
export function afficherMenaces(actif) {
  menacesActives = actif;
  appliquerFormes();
}

const prevenirAffichage = () => abonnes.affichage.forEach((fn) => fn(etat.fenAffichee));

/** Affiche une partie ({id, partie, resume} renvoyé par l'API). */
export function afficherPartie(donnees, pseudo) {
  etat.id = donnees.id;
  etat.partie = donnees.partie;
  etat.resume = donnees.resume;
  etat.ply = 0;
  etat.orientation = orientationParDefaut(donnees, pseudo);

  if (!cg) {
    cg = Chessground($("#plateau"), {
      coordinates: true,
      animation: { duration: 180 },
      // On peut jouer les deux camps : chaque coup ouvre (ou prolonge) une variante.
      movable: { free: false, showDests: true, events: { after: coupALaMain } },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: { brushes: BROSSES },
    });
    window.addEventListener("resize", () => cg.redrawAll());
  }
  cg.set({ orientation: etat.orientation });
  remplirInfos();
  remplirListeCoups();
  abonnes.partie.forEach((fn) => fn(etat));
  aller(0);
}

/**
 * Échiquier d'analyse libre (« Nouvelle analyse » ou position FEN) : une partie sans coups.
 * Chaque coup joué à la main crée « Ma variante », analysée par Stockfish et jugée par le coach.
 * Lève une erreur si la FEN est invalide.
 */
export function afficherPositionLibre(fen = FEN_DEPART) {
  const fenDepart = new Chess(fen).fen(); // valide la FEN (chess.js lève une erreur sinon)
  const trait = fenDepart.split(" ")[1];
  afficherPartie({
    id: `libre:${fenDepart}`,
    resume: null,
    partie: {
      entetes: { White: "Blancs", Black: "Noirs", Event: "Analyse libre" },
      fen_depart: fenDepart, coups: [], resultat: "*", avertissements: [], libre: true,
    },
  });
  // Les Noirs au trait : on les met en bas, c'est leur position qu'on étudie.
  if (trait === "b" && etat.orientation === "white") naviguer("retourner");
}

function orientationParDefaut({ resume, partie }, pseudo) {
  if (resume) return resume.couleur === "noirs" ? "black" : "white";
  const noirs = (partie.entetes.Black || "").toLowerCase();
  // « Moi » : nom donné au joueur dans les parties d'entraînement.
  return noirs === "moi" || (pseudo && noirs === pseudo.toLowerCase()) ? "black" : "white";
}

// --- Navigation -----------------------------------------------------------

export function aller(ply) {
  if (!etat.partie || !Number.isFinite(ply)) return;
  if (interception) { // on quittait une ligne de Stockfish : elle se referme
    const fn = interception;
    interception = null;
    fn("ferme");
  }
  const { coups, fen_depart } = etat.partie;
  etat.ply = Math.max(0, Math.min(coups.length, ply));
  const coup = coups[etat.ply - 1];
  const fen = coup ? coup.fen : fen_depart;
  if (coup && fen !== etat.fenAffichee) sonDuCoup(coup.san); // seulement si la position change
  etat.fenAffichee = fen;
  cg.set({
    fen,
    ...jouable(fen),
    lastMove: coup ? [coup.uci.slice(0, 2), coup.uci.slice(2, 4)] : undefined,
    check: coup ? /[+#]$/.test(coup.san) : false,
  });
  definirFleches([]); // les modules abonnés redessinent les leurs

  document.querySelectorAll("#liste-coups .coup").forEach((el) => {
    el.classList.toggle("actif", Number(el.dataset.ply) === etat.ply);
  });
  garderVisible(document.querySelector(`#liste-coups .coup[data-ply="${etat.ply}"]`));
  majJoueurs();
  abonnes.position.forEach((fn) => fn(etat));
  prevenirAffichage();
}

/** Affiche une position hors de la partie (ligne de Stockfish), sans changer le coup courant. */
export function montrerPosition(fen, uci = null, formes = []) {
  if (uci && fen !== etat.fenAffichee) sonVers(etat.fenAffichee, uci, fen);
  etat.fenAffichee = fen;
  cg.set({
    fen,
    ...jouable(fen),
    lastMove: uci ? [uci.slice(0, 2), uci.slice(2, 4)] : undefined,
    check: new Chess(fen).inCheck(),
  });
  definirFleches(formes);
  prevenirAffichage();
}

/**
 * Son du coup `uci` qui mène à `fenApres`. Si on vient juste de la position d'avant, on connaît le
 * coup exact (prise, roque…) ; sinon (saut de plusieurs coups dans une ligne), on se contente de
 * ce que montre la position d'arrivée (échec, mat, ou un coup simple).
 */
function sonVers(fenAvant, uci, fenApres) {
  const depuis = fenAvant ? new Chess(fenAvant) : null;
  const coup = depuis ? jouerUci(depuis, uci) : null;
  if (coup && cle(depuis.fen()) === cle(fenApres)) return sonDuCoup(coup.san);
  const arrivee = new Chess(fenApres);
  sonDuCoup(arrivee.isCheckmate() ? "#" : arrivee.inCheck() ? "+" : "-");
}

/** Réglages chessground pour que le camp au trait puisse jouer dans `fen`. */
function jouable(fen) {
  const partie = new Chess(fen);
  const dests = new Map();
  for (const m of partie.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
  }
  const couleur = partie.turn() === "w" ? "white" : "black";
  return { turnColor: couleur, movable: { color: couleur, dests } };
}

function coupALaMain(orig, dest) {
  const fen = etat.fenAffichee;
  const partie = new Chess(fen);
  const piece = partie.get(orig);
  // Promotion : toujours en dame (comme dans l'entraînement).
  const promotion = piece?.type === "p" && (dest[1] === "8" || dest[1] === "1") ? "q" : "";
  jouerCoup(orig + dest + promotion);
}

/**
 * Joue un coup (UCI) dans la position affichée, comme si on l'avait joué sur l'échiquier :
 * le coup suivant de la partie avance dans la partie, un autre coup ouvre « Ma variante ».
 * (Utilisé par l'explorateur d'ouvertures.)
 */
export function jouerCoup(uci) {
  const fen = etat.fenAffichee;
  if (!fen || !jouerUci(new Chess(fen), uci)) return;
  if (capteur?.(fen, uci)) return;
  surCoup?.(fen, uci);
}

// Pendant qu'on regarde une ligne, les boutons ◀ ▶ (et les flèches du clavier) la parcourent.
let interception = null;
export function intercepterNavigation(fn) {
  interception = fn;
}

export function naviguer(action) {
  if (!etat.partie) return;
  if (interception && action !== "retourner" && interception(action)) return;
  const n = etat.partie.coups.length;
  if (action === "debut") aller(0);
  else if (action === "precedent") aller(etat.ply - 1);
  else if (action === "suivant") aller(etat.ply + 1);
  else if (action === "fin") aller(n);
  else if (action === "retourner") {
    etat.orientation = etat.orientation === "white" ? "black" : "white";
    cg.set({ orientation: etat.orientation });
    majJoueurs();
    if (interception?.("retourner")) return;
    abonnes.position.forEach((fn) => fn(etat));
  }
}

/** Fait défiler la liste des coups (et seulement elle, pas la page) jusqu'au coup actif. */
function garderVisible(el) {
  const liste = $("#liste-coups");
  if (!el) {
    liste.scrollTop = 0;
    return;
  }
  const haut = el.offsetTop - liste.offsetTop;
  if (haut < liste.scrollTop) liste.scrollTop = haut;
  else if (haut + el.offsetHeight > liste.scrollTop + liste.clientHeight) {
    liste.scrollTop = haut + el.offsetHeight - liste.clientHeight;
  }
}

// --- Affichage ------------------------------------------------------------

function remplirListeCoups() {
  const conteneur = $("#liste-coups");
  conteneur.replaceChildren();
  // Temps passé sur chaque coup (pendules des parties chess.com) : une petite barre par coup.
  etat.temps = tempsParCoup(etat.partie);
  const connus = etat.temps.filter((t) => t != null);
  const tempsMax = Math.max(1, ...connus);
  conteneur.classList.toggle("avec-temps", connus.length > 0);
  let ligne = null, colonneTemps = null;
  etat.partie.coups.forEach((coup, i) => {
    // Une ligne par numéro de coup ; une partie peut commencer par un coup noir (FEN).
    if (coup.couleur === "blancs" || !ligne) {
      ligne = document.createElement("div");
      ligne.className = "ligne-coup";
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = `${coup.numero}.`;
      ligne.append(num);
      if (coup.couleur === "noirs") ligne.append(celluleVide());
      colonneTemps = document.createElement("span");
      colonneTemps.className = "temps-ligne";
      if (coup.couleur === "noirs") colonneTemps.append(barreTemps(null, tempsMax, "blancs"));
      conteneur.append(ligne);
    }
    const el = document.createElement("button");
    el.className = "coup";
    el.dataset.ply = coup.ply;
    el.textContent = coup.san;
    el.addEventListener("click", () => aller(coup.ply));
    ligne.append(el);
    colonneTemps.append(barreTemps(etat.temps[i], tempsMax, coup.couleur));
    if (coup.couleur === "noirs") {
      ligne.append(colonneTemps);
      ligne = null;
    }
  });
  if (ligne) { // la partie finit sur un coup blanc : on complète la ligne
    ligne.append(celluleVide(""), colonneTemps);
  }
}

/** Petite barre horizontale (longueur relative au coup le plus long) + durée. */
function barreTemps(secondes, tempsMax, couleur) {
  const el = document.createElement("span");
  el.className = `temps ${couleur}`;
  if (secondes == null) return el;
  el.title = `${couleur === "blancs" ? "Blancs" : "Noirs"} : ${formaterDuree(secondes)} de réflexion`;
  const piste = document.createElement("span");
  piste.className = "piste-temps";
  const barre = document.createElement("span");
  barre.className = "barre-temps";
  barre.style.width = `${Math.max(4, (100 * secondes) / tempsMax)}%`;
  piste.append(barre);
  const texte = document.createElement("span");
  texte.className = "valeur-temps";
  texte.textContent = formaterDuree(secondes);
  el.append(piste, texte);
  return el;
}

/** Temps passé sur le coup du demi-coup `ply` (secondes), ou null. */
export function tempsDuCoup(ply) {
  return etat.temps?.[ply - 1] ?? null;
}

function celluleVide(texte = "…") {
  const vide = document.createElement("span");
  vide.className = "coup vide";
  vide.textContent = texte;
  return vide;
}

function remplirInfos() {
  const { entetes, avertissements } = etat.partie;
  const r = etat.resume;
  const infos = $("#infos-partie");
  infos.replaceChildren();

  const titre = document.createElement("h3");
  if (etat.partie.libre) {
    titre.textContent = "Analyse libre";
    const aide = document.createElement("p");
    aide.className = "doux";
    aide.textContent = "Déplace les pièces des deux camps : Stockfish analyse chaque position et le coach juge chaque coup.";
    infos.append(titre, aide);
    return;
  }
  titre.textContent = `${entetes.White || "Blancs"} – ${entetes.Black || "Noirs"}`;
  infos.append(titre);

  const lignes = [];
  if (r) {
    const libelles = { victoire: "Victoire", defaite: "Défaite", nulle: "Nulle" };
    lignes.push(["Résultat", `${libelles[r.resultat]} (${r.motif}) · ${etat.partie.resultat}`]);
    lignes.push(["Cadence", r.cadence.libelle]);
    if (r.ouverture) lignes.push(["Ouverture", r.eco ? `${r.ouverture} (${r.eco})` : r.ouverture]);
    lignes.push(["Date", new Date(r.date).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })]);
  } else {
    lignes.push(["Résultat", entetes.Termination ? `${etat.partie.resultat} · ${entetes.Termination}` : etat.partie.resultat]);
    if (entetes.Opening) lignes.push(["Ouverture", entetes.Opening]);
    if (entetes.Event && entetes.Event !== "?") lignes.push(["Événement", entetes.Event]);
    if (entetes.Date && !entetes.Date.startsWith("?")) lignes.push(["Date", entetes.Date.replaceAll(".", "/")]);
  }
  const dl = document.createElement("dl");
  for (const [cle, valeur] of lignes) {
    const dt = document.createElement("dt");
    dt.textContent = cle;
    const dd = document.createElement("dd");
    dd.textContent = valeur;
    dl.append(dt, dd);
  }
  infos.append(dl);

  if (r?.url) {
    const lien = document.createElement("a");
    lien.href = r.url;
    lien.target = "_blank";
    lien.rel = "noopener";
    lien.textContent = "Voir sur chess.com ↗";
    infos.append(lien);
  }
  for (const texte of avertissements) {
    const p = document.createElement("p");
    p.className = "avertissement";
    p.textContent = texte;
    infos.append(p);
  }
}

function majJoueurs() {
  const { entetes } = etat.partie;
  const bas = etat.orientation;
  const haut = bas === "white" ? "black" : "white";
  remplirJoueur("#joueur-haut", haut, entetes);
  remplirJoueur("#joueur-bas", bas, entetes);
}

function remplirJoueur(sel, couleur, entetes) {
  const el = $(sel);
  const nom = couleur === "white" ? entetes.White : entetes.Black;
  const elo = couleur === "white" ? entetes.WhiteElo : entetes.BlackElo;
  el.querySelector(".nom").textContent = `${couleur === "white" ? "○" : "●"} ${nom || "?"}${elo && elo !== "?" ? ` (${elo})` : ""}`;
  el.querySelector(".pendule").textContent = formaterPendule(penduleA(couleur === "white" ? "blancs" : "noirs"));
}

/** Temps restant d'un camp à la position affichée : sa dernière pendule connue. */
function penduleA(couleur) {
  const { coups, entetes } = etat.partie;
  for (let i = etat.ply - 1; i >= 0; i--) {
    if (coups[i].couleur === couleur && coups[i].pendule != null) return coups[i].pendule;
  }
  const base = Number((entetes.TimeControl || "").split("+")[0]);
  return Number.isFinite(base) && base > 0 && !(entetes.TimeControl || "").includes("/") ? base : null;
}

function formaterPendule(secondes) {
  if (secondes == null) return "";
  const h = Math.floor(secondes / 3600);
  const m = Math.floor((secondes % 3600) / 60);
  const s = secondes % 60;
  const ss = secondes < 20 ? s.toFixed(1).padStart(4, "0") : String(Math.floor(s)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
