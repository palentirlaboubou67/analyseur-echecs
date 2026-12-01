// Onglet « Revue » (bilan de partie) :
//  - lancement de l'analyse Stockfish de toute la partie, avec progression ;
//  - bilan : phrase du coach, graphique, précision et niveau estimé de chaque joueur, compteurs ;
//  - revue coup par coup : bulle du coach pour le coup affiché, navigation par moments clés,
//    « Voir la ligne » et « Réessayer » (rejouer la position pour trouver un meilleur coup).
// Gère aussi ce qui dépend de l'analyse sur l'échiquier : barre d'évaluation, flèches, badge du coup.

import * as api from "./api.js";
import {
  aller, capterCoups, definirFleches, etatPlateau, montrerPosition, surChangementPosition, surNouvellePartie, tempsDuCoup,
} from "./plateau.js";
import { COUP_RAPIDE, TEMPS_CONFORTABLE, bilanTemps, formaterDuree } from "./review/temps.js";
import { Chess, jouerUci } from "./echecs.js";
import { BONNES_CATEGORIES, CATEGORIES } from "./review/classification.js";
import { momentsCles, niveauEstime, resumeDeroule } from "./review/bilan.js";
import { jugerCoup } from "./review/juger.js";
import { COULEURS_COACH, LIBELLES_COACH, flechesCoach } from "./review/fleches.js";
import { estTerminee } from "./moteur/analyse.js";
import { moteur } from "./moteur/stockfish.js";
import { memoriserLignes, ouvrirLigne } from "./vue-ligne.js";
import { son } from "./sons.js";
import { arreterVoix, boutonLecture, lireSiAuto } from "./voix.js";

const $ = (sel) => document.querySelector(sel);
const CLE_REGLAGE = "analyseur.reglage";
const CLE_SUIVANT = "analyseur.suivant";
const CLE_FLECHES = "analyseur.fleches";
const CLE_TEMPS = "analyseur.temps";
const REGLAGES = ["profonde", "normale", "rapide"]; // du plus précis au moins précis
const NS_SVG = "http://www.w3.org/2000/svg";
const L_GRAPHIQUE = 560, H_GRAPHIQUE = 110;
// Catégories signalées par un symbole dans la liste des coups et un point sur le graphique.
const SIGNALEES = new Set(["brillant", "tresbon", "imprecision", "erreur", "manquee", "gaffe"]);
// Coups qu'on peut « réessayer ».
const A_REESSAYER = new Set(["imprecision", "erreur", "manquee", "gaffe"]);
// Un essai est réussi s'il est au moins excellent (≤ 2 % de chances perdues).
const ESSAI_REUSSI = new Set(["brillant", "tresbon", "meilleur", "excellent"]);
const REGLAGE_ESSAI = { profondeur: 14, tempsMax: 800 };
const PRIORITE_ESSAI = 10;

let analyse = null; // analyse affichée
let jeton = 0;      // change à chaque partie : les sondages d'une partie précédente s'arrêtent
let mode = "bilan"; // "bilan" | "coach"
let moments = [];   // plies des moments clés (selon le camp choisi)
let reessai = null; // {ply, fenAvant, lignesAvant, essai: {uci, san, fen, avis, lignesApres} | null}
let dernierLu = null; // dernier coup lu automatiquement (pour ne pas le relire à chaque réaffichage)

// --- Stockage local (préférences seulement) ---------------------------------

function lire(cle, defaut) {
  try { return localStorage.getItem(cle) ?? defaut; } catch { return defaut; }
}
function ecrire(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch { /* navigation privée */ }
}

// --- Lancement et suivi --------------------------------------------------------

surNouvellePartie(async ({ id, partie, resume }) => {
  analyse = null;
  moments = [];
  const monJeton = ++jeton;
  quitterReessai();
  changerMode("bilan");
  // Moments clés : par défaut ceux du joueur dont on revoit la partie (import chess.com).
  $("#camp-moments").value = resume?.couleur ?? "";
  reinitialiser();
  const vide = !partie.coups.length;
  $("#revue-vide").hidden = !vide;
  $("#revue-lancement").hidden = vide;
  if (vide) return;
  // Une analyse déjà faite (au réglage le plus précis disponible) s'affiche directement.
  for (const reglage of REGLAGES) {
    const etat = await api.etatAnalyse(id, reglage).catch(() => null);
    if (monJeton !== jeton) return;
    if (etat?.statut === "terminee") {
      $("#reglage-analyse").value = reglage;
      afficherAnalyse(etat.analyse);
      return;
    }
  }
  lancer();
});

async function lancer() {
  const { id, partie } = etatPlateau();
  if (!partie?.coups.length) return;
  const reglage = $("#reglage-analyse").value;
  const monJeton = ++jeton;
  ecrire(CLE_REGLAGE, reglage);
  $("#bouton-analyser").disabled = true;
  $("#etat-analyse").classList.remove("erreur");
  try {
    suivre(await api.lancerAnalyse(id, reglage), monJeton, id, reglage);
  } catch (err) {
    erreur(err.message);
  }
}

function suivre(etat, monJeton, id, reglage) {
  if (monJeton !== jeton) return;
  if (etat.statut === "terminee") return afficherAnalyse(etat.analyse);
  if (etat.statut === "erreur") return erreur(etat.message);

  const prog = $("#progression-analyse");
  prog.hidden = false;
  const pct = etat.total ? (100 * etat.fait) / etat.total : 0;
  prog.querySelector(".barre").style.width = `${pct}%`;
  prog.querySelector("span").textContent = etat.statut === "en_cours" && etat.total
    ? `Stockfish analyse la partie… ${etat.fait} / ${etat.total} positions`
    : "Démarrage de Stockfish…";
  $("#etat-analyse").textContent = "";
  setTimeout(async () => {
    try {
      suivre(await api.etatAnalyse(id, reglage), monJeton, id, reglage);
    } catch (err) {
      if (monJeton === jeton) erreur(err.message);
    }
  }, 700);
}

function erreur(message) {
  $("#progression-analyse").hidden = true;
  $("#bouton-analyser").disabled = false;
  $("#etat-analyse").textContent = message;
  $("#etat-analyse").classList.add("erreur");
}

function reinitialiser() {
  $("#onglet-revue").classList.remove("analysee");
  $("#progression-analyse").hidden = true;
  $("#bouton-analyser").disabled = false;
  $("#bouton-analyser").textContent = "Lancer la revue";
  $("#etat-analyse").textContent = "";
  $("#etat-analyse").classList.remove("erreur");
  $("#resume-coach").replaceChildren();
  $("#resume-analyse").replaceChildren();
  $("#compteurs").replaceChildren();
  $("#revue-bilan").hidden = true;
  $("#revue-coach").hidden = true;
  $("#graphique").setAttribute("hidden", ""); // un <svg> n'a pas de propriété .hidden
  $("#carte-coup").replaceChildren();
  $("#legende-fleches").replaceChildren();
  $("#legende-fleches").hidden = true;
  $("#badge-coup").hidden = true;
  document.querySelectorAll("#liste-coups .coup").forEach((el) => {
    delete el.dataset.classe;
    el.querySelector(".symbole")?.remove();
  });
}

function afficherAnalyse(donnees) {
  reinitialiser();
  analyse = donnees;
  const { profondeur } = donnees.reglage;
  $("#onglet-revue").classList.add("analysee");
  $("#bouton-analyser").textContent = "Relancer";
  $("#etat-analyse").textContent = `${donnees.moteur} · profondeur ${profondeur} max.`;
  // Les lignes déjà calculées servent aussi aux variantes jouées à la main.
  const { partie } = etatPlateau();
  const fens = [partie.fen_depart, ...partie.coups.map((c) => c.fen)];
  donnees.positions.forEach((position, i) => memoriserLignes(fens[i], position.lignes));
  calculerMoments();
  afficherBilan();
  annoterListe();
  dessinerGraphique();
  changerMode(mode);
  majPosition(etatPlateau());
}

/** Analyse de la partie affichée (pour l'export PGN), ou null si la revue n'est pas faite. */
export const analyseAffichee = () => analyse;

// --- Modes : bilan / revue coup par coup ---------------------------------------------

function changerMode(nouveau) {
  if (mode === "coach" && nouveau !== "coach") arreterVoix();
  if (nouveau === "coach") dernierLu = null; // en (re)commençant la revue, le coup affiché est lu
  mode = nouveau;
  $("#panneau").dataset.mode = mode;
  $("#revue-bilan").hidden = !analyse || mode !== "bilan";
  $("#revue-coach").hidden = !analyse || mode !== "coach";
  if (mode === "bilan") quitterReessai();
}

$("#bouton-commencer").addEventListener("click", () => {
  changerMode("coach");
  aller(moments[0] ?? 1);
});
$("#retour-bilan").addEventListener("click", () => changerMode("bilan"));
$("#moment-suivant").addEventListener("click", () => {
  const suivant = moments.find((p) => p > etatPlateau().ply);
  if (suivant) aller(suivant);
});
$("#moment-precedent").addEventListener("click", () => {
  const precedent = [...moments].reverse().find((p) => p < etatPlateau().ply);
  if (precedent) aller(precedent);
});
$("#camp-moments").addEventListener("change", () => {
  calculerMoments();
  majPosition(etatPlateau());
});

function calculerMoments() {
  if (!analyse) return;
  moments = momentsCles(etatPlateau().partie, analyse.coups, $("#camp-moments").value || null);
}

// L'onglet change (app.js) : un essai en cours s'arrête, il n'a de sens que dans la revue.
document.addEventListener("onglet", (e) => {
  if (e.detail === "revue") return;
  quitterReessai();
  arreterVoix();
  dernierLu = null;
});

// --- Bilan de la partie --------------------------------------------------------------------

function afficherBilan() {
  const { partie } = etatPlateau();
  const { precision, compteurs } = analyse.resume;
  const { entetes } = partie;

  // Bulle du coach : comment la partie s'est jouée (avec un bouton pour l'écouter).
  const bulle = $("#resume-coach");
  const resume = resumeDeroule(partie, analyse);
  const bouton = boutonLecture(() => resume.join(" "), `bilan-${etatPlateau().id}`);
  bouton.classList.add("dans-resume");
  bulle.append(bouton);
  for (const phrase of resume) bulle.append(el("p", "", phrase));

  // Joueurs : précision et niveau estimé
  const joueurs = el("div", "joueurs-bilan");
  for (const [couleur, nom, elo] of [["blancs", entetes.White, entetes.WhiteElo], ["noirs", entetes.Black, entetes.BlackElo]]) {
    const bloc = el("div", `joueur-bilan ${couleur}`);
    const nbCoups = partie.coups.filter((c) => c.couleur === couleur).length;
    const eloConnu = elo && elo !== "?" ? elo : null;
    const niveau = niveauEstime(precision[couleur], nbCoups, eloConnu);
    bloc.append(
      el("span", "nom", `${nom || (couleur === "blancs" ? "Blancs" : "Noirs")}${elo && elo !== "?" ? ` (${elo})` : ""}`),
      el("strong", "precision-valeur", precision[couleur] != null ? nombre(precision[couleur]) : "–"),
      el("small", "", "précision"),
    );
    const niv = el("span", "niveau", niveau ? `≈ ${niveau.toLocaleString("fr-FR")} Elo` : "–");
    niv.title = !niveau ? "Trop peu de coups pour estimer un niveau."
      : eloConnu ? `Niveau de jeu estimé pour CETTE partie : la précision comparée à celle attendue à ${eloConnu} Elo (écart limité à 400 points). C'est une approximation, qui varie beaucoup d'une partie à l'autre.`
        : "Niveau de jeu estimé pour CETTE partie, d'après la précision seule (Elo du joueur inconnu). C'est une approximation, qui varie beaucoup d'une partie à l'autre.";
    bloc.append(niv, el("small", "", "niveau estimé"));
    const temps = bilanTemps(partie, partie.coups.map((c) => tempsDuCoup(c.ply)), couleur);
    if (temps) {
      const ligne = el("span", "temps-bilan", `⏱ ${formaterDuree(temps.moyenne)} par coup`);
      const long = partie.coups[temps.plyMax - 1];
      ligne.title = `Temps moyen sur ${temps.n} coups. Plus longue réflexion : ${formaterDuree(temps.max)} `
        + `(${long.numero}${long.couleur === "blancs" ? "." : "…"} ${long.san}).`;
      bloc.append(ligne);
    }
    joueurs.append(bloc);
  }
  const conteneur = $("#resume-analyse");
  conteneur.append(joueurs);
  if (analyse.ouverture) {
    const { nom_fr, eco } = analyse.ouverture;
    conteneur.append(el("p", "ouverture-bilan", `📖 ${nom_fr} (${eco})`));
  }

  // Compteurs par catégorie
  const table = el("table", "compteurs");
  const entete = document.createElement("tr");
  entete.append(el("th"), el("th", "nombre", "Blancs"), el("th", "nombre", "Noirs"));
  table.append(entete);
  for (const [cle, cat] of Object.entries(CATEGORIES)) {
    const tr = document.createElement("tr");
    tr.className = `cat-${cle}`;
    const libelle = el("td", "libelle");
    libelle.append(el("span", `pastille cat-${cle}`, cat.symbole), document.createTextNode(` ${cat.libelle}`));
    tr.append(libelle, el("td", "nombre", compteurs.blancs[cle]), el("td", "nombre", compteurs.noirs[cle]));
    table.append(tr);
  }
  $("#compteurs").replaceChildren(table);
}

function annoterListe() {
  for (const coup of analyse.coups) {
    const bouton = document.querySelector(`#liste-coups .coup[data-ply="${coup.ply}"]`);
    if (!bouton) continue;
    bouton.dataset.classe = coup.classification;
    bouton.title = CATEGORIES[coup.classification].libelle;
    if (SIGNALEES.has(coup.classification)) {
      bouton.append(el("span", "symbole", CATEGORIES[coup.classification].symbole));
    }
  }
}

// --- Graphique d'évaluation ---------------------------------------------------------

function dessinerGraphique() {
  const svg = $("#graphique");
  const n = analyse.positions.length - 1;
  if (n < 1) return;
  const L = L_GRAPHIQUE, H = H_GRAPHIQUE;
  const x = (i) => (i * L) / n;
  const y = (gain) => H - (gain * H) / 100;

  svg.setAttribute("viewBox", `0 0 ${L} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.replaceChildren();
  svg.append(svgEl("rect", { x: 0, y: 0, width: L, height: H, class: "fond" }));
  const points = analyse.positions.map((p, i) => `${x(i).toFixed(1)},${y(p.gain_blancs).toFixed(1)}`);
  svg.append(svgEl("path", { d: `M0,${H} L${points.join(" L")} L${L},${H} Z`, class: "aire" }));
  svg.append(svgEl("line", { x1: 0, y1: H / 2, x2: L, y2: H / 2, class: "milieu" }));
  svg.append(svgEl("line", { id: "curseur-graphique", x1: 0, y1: 0, x2: 0, y2: H, class: "curseur" }));
  for (const coup of analyse.coups) {
    if (!SIGNALEES.has(coup.classification)) continue;
    const point = svgEl("circle", {
      cx: x(coup.ply), cy: y(analyse.positions[coup.ply].gain_blancs), r: 4,
      class: `point cat-${coup.classification}`,
    });
    point.append(svgEl("title", {}, `${CATEGORIES[coup.classification].libelle}`));
    svg.append(point);
  }
  svg.onclick = (e) => {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 0) aller(Math.round(((e.clientX - rect.left) / rect.width) * n));
  };
  svg.removeAttribute("hidden");
}

// --- Position courante : barre, flèches, badge, coach ------------------------------

surChangementPosition(majPosition);
$("#option-suivant").checked = lire(CLE_SUIVANT, "0") === "1";
$("#option-suivant").addEventListener("change", (e) => {
  ecrire(CLE_SUIVANT, e.target.checked ? "1" : "0");
  majPosition(etatPlateau());
});
$("#reglage-analyse").value = lire(CLE_REGLAGE, "normale");
// Temps passé par coup : liste des coups et bulle du coach (réglage dans l'onglet Analyse).
const tempsVisibles = () => $("#option-temps").checked;
$("#option-temps").checked = lire(CLE_TEMPS, "1") === "1";
$("#liste-coups").classList.toggle("masquer-temps", !tempsVisibles());
$("#option-temps").addEventListener("change", (e) => {
  ecrire(CLE_TEMPS, e.target.checked ? "1" : "0");
  $("#liste-coups").classList.toggle("masquer-temps", !e.target.checked);
  majPosition(etatPlateau());
});
$("#fleches-revue").value = lire(CLE_FLECHES, "tout");
if (!$("#fleches-revue").value) $("#fleches-revue").value = "tout"; // valeur enregistrée inconnue
$("#fleches-revue").addEventListener("change", (e) => {
  ecrire(CLE_FLECHES, e.target.value);
  majPosition(etatPlateau());
});
$("#bouton-analyser").addEventListener("click", lancer);

function majPosition(etat) {
  if (reessai) quitterReessai(); // on a navigué ailleurs : l'essai s'arrête
  if (document.body.classList.contains("en-ligne")) return; // une variante est affichée
  const barre = $("#barre-eval");
  barre.classList.toggle("inverse", etat.orientation === "black");
  if (!analyse) {
    majBarre({ eval: null, gain_blancs: 50 }, etat.orientation);
    definirFleches([]);
    return;
  }
  const { ply, partie } = etat;
  const position = analyse.positions[ply];
  const coupJoue = partie.coups[ply - 1];
  const infoCoup = analyse.coups[ply - 1];
  majBarre(position, etat.orientation);

  // Flèches du coach (vert, orange, rouge, bleu), selon le réglage choisi.
  const reglage = $("#fleches-revue").value;
  let coach = [];
  if (coupJoue && reglage !== "aucune") {
    const fenAvant = ply > 1 ? partie.coups[ply - 2].fen : partie.fen_depart;
    coach = flechesCoach({
      fenAvant, uci: coupJoue.uci, classification: infoCoup.classification,
      meilleur: infoCoup.meilleur, lignesApres: position.lignes,
    }).filter((f) => reglage === "tout" || (reglage === "meilleur" ? f.role === "meilleur" : f.role !== "meilleur"));
  }
  const formes = coach.map(({ orig, dest, role }) => ({ orig, dest, brush: COULEURS_COACH[role] }));
  const suivant = position.lignes[0]?.uci[0];
  if ($("#option-suivant").checked && suivant && !formes.some((f) => f.orig === suivant.slice(0, 2) && f.dest === suivant.slice(2, 4))) {
    formes.push(fleche(suivant, "blue")); // meilleur coup dans la position affichée
  }
  definirFleches(formes);
  afficherLegende(coach);

  placerBadge(coupJoue, infoCoup, etat.orientation);
  const xCurseur = (ply * L_GRAPHIQUE) / (analyse.positions.length - 1);
  $("#curseur-graphique")?.setAttribute("x1", xCurseur);
  $("#curseur-graphique")?.setAttribute("x2", xCurseur);
  majNavigationMoments(ply);
  afficherDetailCoup(etat, coupJoue, infoCoup);
}

/** Légende des couleurs réellement présentes sur l'échiquier. */
function afficherLegende(coach) {
  const roles = ["meilleur", "idee", "danger", "reponse"].filter((r) => coach.some((f) => f.role === r));
  const legende = $("#legende-fleches");
  legende.replaceChildren(...roles.map((r) => {
    const li = el("li", `legende-${r}`);
    li.append(el("span", "pastille-fleche"), document.createTextNode(LIBELLES_COACH[r]));
    return li;
  }));
  legende.hidden = !roles.length;
}

function majNavigationMoments(ply) {
  const index = moments.indexOf(ply);
  $("#compteur-moments").textContent = !moments.length
    ? "Aucun moment clé"
    : index >= 0 ? `Moment clé ${index + 1} / ${moments.length}` : `${moments.length} moment${moments.length > 1 ? "s" : ""} clé${moments.length > 1 ? "s" : ""}`;
  $("#moment-precedent").disabled = !moments.some((p) => p < ply);
  $("#moment-suivant").disabled = !moments.some((p) => p > ply);
}

function fleche(uci, brush) {
  return { orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush };
}

export function majBarre(position, orientation) {
  const barre = $("#barre-eval");
  const gainBas = orientation === "white" ? position.gain_blancs : 100 - position.gain_blancs;
  barre.querySelector(".part-bas").style.height = `${gainBas}%`;
  const valeur = barre.querySelector(".valeur");
  valeur.textContent = position.eval ? texteEval(position.eval) : "";
  valeur.classList.toggle("en-haut", gainBas < 50);
}

function placerBadge(coupJoue, infoCoup, orientation) {
  const badge = $("#badge-coup");
  if (!coupJoue || !infoCoup) {
    badge.hidden = true;
    return;
  }
  const dest = coupJoue.uci.slice(2, 4);
  const colonne = "abcdefgh".indexOf(dest[0]);
  const rangee = Number(dest[1]);
  const col = orientation === "white" ? colonne : 7 - colonne;
  const lig = orientation === "white" ? 8 - rangee : rangee - 1;
  badge.style.left = `${(col + 1) * 12.5}%`;
  badge.style.top = `${lig * 12.5}%`;
  badge.className = `badge-coup cat-${infoCoup.classification}`;
  badge.textContent = CATEGORIES[infoCoup.classification].symbole;
  badge.title = CATEGORIES[infoCoup.classification].libelle;
  badge.hidden = false;
}

const nomCoup = (c) => `${c.numero}${c.couleur === "blancs" ? "." : "…"} ${c.san}`;

function afficherDetailCoup({ ply, partie }, coupJoue, infoCoup) {
  const carte = $("#carte-coup");
  carte.replaceChildren();

  const bulle = el("div", `bulle-coach${infoCoup ? ` cat-${infoCoup.classification}` : ""}`);
  if (!coupJoue) {
    bulle.append(el("div", "tete-bulle", "Position de départ"),
      el("p", "", "Avance avec ▶ ou passe directement au moment clé suivant."));
    carte.append(bulle);
  } else {
    const cat = CATEGORIES[infoCoup.classification];
    const tete = el("div", "tete-bulle");
    tete.append(el("span", `pastille cat-${infoCoup.classification}`, cat.symbole),
      el("strong", "", nomCoup(coupJoue)), el("span", "libelle-cat", cat.libelle));
    const evalApres = analyse.positions[ply]?.eval;
    if (evalApres) tete.append(el("span", "eval-bulle", texteEval(evalApres)));
    bulle.append(tete);
    // Explications rédigées à partir des faits de la position et des lignes de Stockfish.
    const phrases = analyse.explications?.[ply - 1];
    const aLire = [...(phrases?.length ? phrases : [phraseCoup(infoCoup)])]; // copie : on y ajoute le conseil
    for (const phrase of aLire) bulle.append(el("p", "", phrase));
    // Temps de réflexion (parties avec pendules) ; une erreur jouée très vite avec du temps en réserve
    // mérite un conseil, c'est souvent là que se perdent les parties à ce niveau.
    const temps = tempsDuCoup(ply);
    const fautif = ["erreur", "gaffe", "manquee"].includes(infoCoup.classification);
    if (temps != null && fautif && temps < COUP_RAPIDE && coupJoue.pendule >= TEMPS_CONFORTABLE) {
      const conseil = `Joué en ${formaterDuree(temps)} alors qu'il restait ${formaterDuree(coupJoue.pendule)} à la pendule : `
        + "quelques secondes pour vérifier les menaces adverses auraient pu éviter cette erreur.";
      bulle.append(el("p", "", conseil));
      aLire.push(conseil);
    }
    // Voix : bouton 🔊, et lecture automatique quand on arrive sur un nouveau coup en revue guidée.
    const texteLu = `${nomCoup(coupJoue)}. ${cat.libelle}. ${aLire.join(" ")}`;
    const idVoix = `coup-${etatPlateau().id}-${ply}`;
    tete.append(boutonLecture(() => texteLu, idVoix));
    if (mode === "coach" && $("#panneau").dataset.onglet === "revue" && dernierLu !== idVoix) {
      dernierLu = idVoix;
      lireSiAuto(texteLu, idVoix);
    }
    if (!BONNES_CATEGORIES.has(infoCoup.classification)) {
      bulle.append(el("p", "chances", `Chances de gain : ${nombre(infoCoup.gain_avant)} % → ${nombre(infoCoup.gain_apres)} %`));
    }
    if (temps != null && tempsVisibles()) {
      const reste = coupJoue.pendule != null ? ` · il restait ${formaterDuree(coupJoue.pendule)}` : "";
      bulle.append(el("p", "chances", `⏱ Réflexion : ${formaterDuree(temps)}${reste}`));
    }
    carte.append(bulle);
  }

  // Lignes du moteur dans la position d'où partait le coup (ou la position de départ).
  const positionAvant = analyse.positions[Math.max(0, ply - 1)];
  const fenAvant = ply > 1 ? partie.coups[ply - 2].fen : partie.fen_depart;
  const fenApres = coupJoue ? coupJoue.fen : partie.fen_depart;

  // Actions : Réessayer, Voir ce qu'il fallait jouer, Voir la suite.
  const actions = el("div", "actions-ligne");
  if (coupJoue && A_REESSAYER.has(infoCoup.classification) && positionAvant.lignes.length) {
    const b = el("button", "bouton-ligne principal", "↻ Réessayer");
    b.title = "Rejoue cette position et cherche un meilleur coup";
    b.addEventListener("click", () => commencerReessai(ply));
    actions.append(b);
  }
  const meilleure = positionAvant.lignes[0];
  const correction = coupJoue && meilleure && infoCoup.meilleur && infoCoup.meilleur.uci !== coupJoue.uci
    && infoCoup.classification !== "livre";
  if (correction) {
    const mat = matDe(meilleure.eval);
    const bonCoup = BONNES_CATEGORIES.has(infoCoup.classification); // excellent ou bon : il y avait juste mieux
    actions.append(boutonLigne(
      mat ? `♚ Voir le mat en ${mat.n} manqué` : bonCoup ? "▶ Voir le meilleur coup" : "▶ Voir ce qu'il fallait jouer",
      mat ? "Le mat qu'il fallait jouer" : bonCoup ? `Le choix de Stockfish à la place de ${coupJoue.san}` : `Ce qu'il fallait jouer à la place de ${coupJoue.san}`,
      fenAvant, meilleure, Boolean(mat),
    ));
  }
  const suite = analyse.positions[ply]?.lignes?.[0];
  if (suite) {
    const mat = matDe(suite.eval);
    const titre = coupJoue ? `La suite après ${coupJoue.san}` : "La suite";
    actions.append(boutonLigne(
      mat ? `♚ Voir le mat en ${mat.n} ${mat.camp}` : "▶ Voir la suite",
      mat ? `Mat en ${mat.n} ${mat.camp}` : titre, fenApres, suite, Boolean(mat),
    ));
  }
  if (actions.children.length) carte.append(actions);

  if (positionAvant.lignes.length) {
    carte.append(el("h4", "", coupJoue ? "Ce que proposait Stockfish" : "Lignes de Stockfish"));
    carte.append(listeLignes(fenAvant, positionAvant.lignes));
  }
}

/** Liste de lignes de Stockfish cliquables (▶ rejoue la ligne sur l'échiquier). */
export function listeLignes(fen, lignes) {
  const liste = el("ol", "lignes-moteur");
  for (const ligne of lignes) {
    const li = document.createElement("li");
    const voir = el("button", "voir-ligne", "▶");
    voir.title = "Rejouer cette ligne sur l'échiquier";
    voir.addEventListener("click", () => ouvrirLigne("Ligne de Stockfish", fen, ligne));
    const ev = el("span", `eval-ligne ${evalPositive(ligne.eval) ? "blanc" : "noir"}`, texteEval(ligne.eval));
    li.append(voir, ev, el("span", "coups-moteur", numeroter(fen, ligne.san)));
    liste.append(li);
  }
  return liste;
}

const evalPositive = (ev) => (ev.type === "mat" ? ev.valeur > 0 || (ev.valeur === 0 && ev.vainqueur === "blancs") : ev.valeur >= 0);

/** Mat annoncé par une évaluation : {n, camp: "des Blancs"|"des Noirs"} ou null. */
function matDe(ev) {
  if (ev?.type !== "mat" || !ev.valeur) return null;
  return { n: Math.abs(ev.valeur), camp: ev.valeur > 0 ? "des Blancs" : "des Noirs" };
}

function boutonLigne(texte, titre, fen, ligne, estMat) {
  const b = el("button", `bouton-ligne${estMat ? " mat" : ""}`, texte);
  b.addEventListener("click", () => ouvrirLigne(titre, fen, ligne));
  return b;
}

function phraseCoup(info) {
  switch (info.classification) {
    case "brillant": return "Un sacrifice qui tient selon Stockfish : bien vu !";
    case "tresbon": return "Très bon coup : c'était le seul bon coup selon Stockfish.";
    case "meilleur": return "C'était le meilleur coup selon Stockfish.";
    case "livre": return "Un coup connu de la théorie des ouvertures.";
    case "excellent":
    case "bon":
      return `Bon choix. Stockfish préférait ${info.meilleur?.san ?? "?"}, mais la différence est faible (−${nombre(info.perte)} %).`;
    default:
      return `Stockfish recommandait ${info.meilleur?.san ?? "?"}. Ce coup fait perdre ${nombre(info.perte)} % de chances de gain.`;
  }
}

// --- Réessayer : retrouver le bon coup dans la position d'une erreur ------------------------

function commencerReessai(ply) {
  const { partie } = etatPlateau();
  aller(ply - 1); // déclenche majPosition, qui arrête un éventuel essai précédent
  const fenAvant = ply > 1 ? partie.coups[ply - 2].fen : partie.fen_depart;
  reessai = { ply, fenAvant, lignesAvant: analyse.positions[ply - 1].lignes, essai: null, jeton: 0 };
  document.body.classList.add("en-reessai");
  capterCoups(coupEssai);
  montrerPosition(fenAvant, partie.coups[ply - 2]?.uci ?? null, []); // sans flèche : ce serait la réponse
  $("#badge-coup").hidden = true;
  $("#legende-fleches").hidden = true; // pas de flèches pendant l'essai, donc pas de légende
  afficherReessai();
  lireSiAuto(texteReessai(), "reessai"); // remplace la lecture du coup précédent, lancée par aller()
}

export function quitterReessai() {
  if (!reessai) return;
  reessai = null;
  capterCoups(null);
  document.body.classList.remove("en-reessai");
}

/** Coup joué sur l'échiquier pendant un essai. Renvoie true : le coup ne crée pas de variante. */
function coupEssai(fen, uci) {
  if (!reessai) return false;
  if (fen !== reessai.fenAvant) { // on a bougé une pièce dans la position d'après l'essai : on revient
    recommencerEssai();
    return true;
  }
  const partie = new Chess(fen);
  const coup = jouerUci(partie, uci);
  if (!coup) return true;
  const essai = { uci, san: coup.san, fen: partie.fen(), avis: null, lignesApres: null };
  reessai.essai = essai;
  const monJeton = ++reessai.jeton;
  montrerPosition(essai.fen, uci, []);
  afficherReessai();
  (async () => {
    let lignesApres = [];
    if (!estTerminee(essai.fen)) {
      lignesApres = await moteur.analyser(essai.fen, REGLAGE_ESSAI, 3, PRIORITE_ESSAI).catch(() => []);
    }
    if (!reessai || reessai.jeton !== monJeton) return; // essai abandonné ou remplacé
    const { partie: p } = etatPlateau();
    const precedent = reessai.ply > 1 ? { fen: reessai.ply > 2 ? p.coups[reessai.ply - 3].fen : p.fen_depart, uci: p.coups[reessai.ply - 2].uci } : null;
    essai.lignesApres = lignesApres;
    essai.avis = jugerCoup(reessai.fenAvant, uci, reessai.lignesAvant, lignesApres, precedent)
      ?? { classification: "bon", phrases: [], meilleur: null };
    if (ESSAI_REUSSI.has(essai.avis.classification)) son("succes");
    afficherReessai();
    lireSiAuto(texteReessai(), "reessai");
  })();
  return true;
}

/** Ce que dit la bulle « Réessaie » (consigne, ou verdict de l'essai), pour la voix. */
function texteReessai() {
  if (!reessai) return "";
  const coupRate = etatPlateau().partie.coups[reessai.ply - 1];
  const { essai } = reessai;
  if (!essai?.avis) return `Réessaie : trouve mieux que ${nomCoup(coupRate)}.`;
  const { classification, phrases } = essai.avis;
  const debut = ESSAI_REUSSI.has(classification) ? "Bien trouvé" : classification === "bon" ? "Pas mal" : "Pas encore";
  const suite = classification === "bon" ? " C'est jouable, mais il y avait mieux." : "";
  return `${debut} : ${essai.san}.${suite} ${phrases.join(" ")}`;
}

function recommencerEssai() {
  if (!reessai) return;
  reessai.essai = null;
  reessai.jeton++;
  const { partie } = etatPlateau();
  montrerPosition(reessai.fenAvant, partie.coups[reessai.ply - 2]?.uci ?? null, []);
  afficherReessai();
}

function afficherReessai() {
  const { partie } = etatPlateau();
  const coupRate = partie.coups[reessai.ply - 1];
  const camp = coupRate.couleur === "blancs" ? "aux Blancs" : "aux Noirs";
  const carte = $("#carte-coup");
  carte.replaceChildren();

  const bulle = el("div", "bulle-coach essai");
  const teteEssai = el("div", "tete-bulle", `↻ Réessaie : trouve mieux que ${nomCoup(coupRate)}`);
  teteEssai.append(boutonLecture(texteReessai, "reessai"));
  bulle.append(teteEssai);
  const { essai } = reessai;
  const actions = el("div", "actions-ligne");

  if (!essai) {
    bulle.append(el("p", "", `C'est ${camp} de jouer. Déplace une pièce sur l'échiquier.`));
  } else if (!essai.avis) {
    bulle.append(el("p", "", `Tu as joué ${essai.san}. Le coach vérifie avec Stockfish…`));
  } else {
    const { classification, phrases } = essai.avis;
    const cat = CATEGORIES[classification];
    const reussi = ESSAI_REUSSI.has(classification);
    const presque = classification === "bon";
    const tete = el("div", "verdict-essai");
    tete.append(el("span", `pastille cat-${classification}`, cat.symbole),
      el("strong", "", reussi ? `Bien trouvé ! ${essai.san}` : presque ? `Pas mal : ${essai.san}` : `Pas encore : ${essai.san}`),
      el("span", "libelle-cat", cat.libelle));
    bulle.append(tete);
    if (presque) bulle.append(el("p", "", "C'est jouable, mais il y avait mieux. Essaie encore !"));
    for (const phrase of phrases) bulle.append(el("p", "", phrase));

    if (reussi) {
      const ligneEssai = reessai.lignesAvant.find((l) => l.uci[0] === essai.uci)
        ?? (essai.lignesApres?.[0] ? { uci: [essai.uci, ...essai.lignesApres[0].uci], eval: essai.lignesApres[0].eval } : null);
      if (ligneEssai) {
        actions.append(boutonAction("▶ Voir la suite", () => {
          const { fenAvant } = reessai;
          quitterReessai();
          ouvrirLigne(`Ton coup ${essai.san} et la suite`, fenAvant, ligneEssai);
        }));
      }
    } else {
      actions.append(boutonAction("↻ Réessayer", recommencerEssai, "principal"));
    }
  }

  if (!essai?.avis || !ESSAI_REUSSI.has(essai.avis.classification)) {
    const meilleure = reessai.lignesAvant[0];
    if (meilleure) {
      actions.append(boutonAction("Voir le meilleur coup", () => {
        const { fenAvant } = reessai;
        quitterReessai();
        ouvrirLigne(`Le meilleur coup : ${meilleure.san[0]}`, fenAvant, meilleure);
      }));
    }
  }
  actions.append(boutonAction("Arrêter", () => aller(reessai.ply)));
  carte.append(bulle, actions);
}

function boutonAction(texte, action, classe = "") {
  const b = el("button", `bouton-ligne ${classe}`.trim(), texte);
  b.addEventListener("click", action);
  return b;
}

// --- Petits utilitaires ----------------------------------------------------------------

/** 11.3 -> "11,3" */
function nombre(valeur) {
  return valeur.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

/** Évaluation lisible, du point de vue des Blancs : +1.2, −0.4, M3, −M2, 1-0. */
export function texteEval(ev) {
  if (ev.type === "mat") {
    if (ev.valeur === 0) return ev.vainqueur === "blancs" ? "1-0" : "0-1";
    return ev.valeur > 0 ? `M${ev.valeur}` : `−M${-ev.valeur}`;
  }
  const pions = ev.valeur / 100;
  return `${pions > 0 ? "+" : pions < 0 ? "−" : ""}${Math.abs(pions).toFixed(1)}`;
}

/** ["Nf3", "Nc6", "Bb5"] depuis une FEN où les Noirs jouent au coup 3 -> "3… Nf3 4. Nc6 Bb5". */
export function numeroter(fen, sans, maximum = 8) {
  const [, trait, , , , numero] = fen.split(" ");
  let n = Number(numero);
  let blancs = trait === "w";
  const morceaux = [];
  sans.slice(0, maximum).forEach((san, i) => {
    if (blancs) morceaux.push(`${n}. ${san}`);
    else morceaux.push(i === 0 ? `${n}… ${san}` : san);
    if (!blancs) n += 1;
    blancs = !blancs;
  });
  return morceaux.join(" ");
}

function el(balise, classe = "", texte = null) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== null && texte !== undefined) e.textContent = texte;
  return e;
}

function svgEl(balise, attributs, texte) {
  const e = document.createElementNS(NS_SVG, balise);
  for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
  if (texte) e.textContent = texte;
  return e;
}
