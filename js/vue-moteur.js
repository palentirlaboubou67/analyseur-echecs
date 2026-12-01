// Onglet « Analyse » : Stockfish en direct sur la position affichée (partie, variante ou ligne),
// avec le nombre de lignes et le temps de calcul réglables, et l'option « Afficher les menaces ».
// Le calcul ne tourne que lorsque l'onglet est ouvert, pour ne pas ralentir la revue.

import { afficherMenaces, surAffichage } from "./plateau.js";
import { Chess } from "./echecs.js";
import { estTerminee } from "./moteur/analyse.js";
import { moteur } from "./moteur/stockfish.js";
import { listeLignes } from "./vue-analyse.js";

const $ = (sel) => document.querySelector(sel);
const CLE = "analyseur.moteur-direct";
const PRIORITE = 5;          // après le coach (10), avant l'analyse de la partie (0)
const PROFONDEUR_MAX = 40;   // c'est le temps qui arrête la recherche
const DELAI = 150;           // ms : on attend que la navigation se calme avant de lancer le moteur

const prefs = { actif: true, lignes: 3, temps: 2000, menaces: false, ...lirePrefs() };
const cache = new Map();     // "fen|lignes|temps" -> lignes (recherches complètes seulement)
let fenCourante = null;
let jeton = 0;
let minuteur = null;

function lirePrefs() {
  try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; }
}
function ecrirePrefs() {
  try { localStorage.setItem(CLE, JSON.stringify(prefs)); } catch { /* navigation privée */ }
}

// --- Réglages ---------------------------------------------------------------------

$("#moteur-actif").checked = prefs.actif;
$("#moteur-lignes").value = String(prefs.lignes);
$("#moteur-temps").value = String(prefs.temps);
$("#option-menaces").checked = prefs.menaces;
afficherMenaces(prefs.menaces);

$("#moteur-actif").addEventListener("change", (e) => { prefs.actif = e.target.checked; ecrirePrefs(); planifier(); });
$("#moteur-lignes").addEventListener("change", (e) => { prefs.lignes = Number(e.target.value); ecrirePrefs(); planifier(); });
$("#moteur-temps").addEventListener("change", (e) => { prefs.temps = Number(e.target.value); ecrirePrefs(); planifier(); });
$("#option-menaces").addEventListener("change", (e) => {
  prefs.menaces = e.target.checked;
  ecrirePrefs();
  afficherMenaces(prefs.menaces);
});

// --- Suivi de la position affichée ------------------------------------------------------

surAffichage((fen) => {
  fenCourante = fen;
  clearTimeout(minuteur);
  minuteur = setTimeout(planifier, DELAI);
});
document.addEventListener("onglet", () => planifier());

const ongletOuvert = () => $("#panneau").dataset.onglet === "analyse";

function message(texte) {
  $("#lignes-direct").replaceChildren(el("p", "doux", texte));
  $("#profondeur-direct").textContent = "";
}

function planifier() {
  const fen = fenCourante;
  const monJeton = ++jeton;
  moteur.interrompre(); // la position a changé : le calcul en cours ne sert plus
  if (!fen) return;
  if (document.body.classList.contains("en-reessai")) return message("Lignes masquées pendant l'essai : à toi de trouver !");
  if (!prefs.actif) return message("Analyse en direct désactivée.");
  if (!ongletOuvert()) return;
  if (estTerminee(fen)) {
    const partie = new Chess(fen);
    return message(partie.isCheckmate() ? "Échec et mat : la partie est terminée."
      : partie.isStalemate() ? "Pat : partie nulle." : "Matériel insuffisant : partie nulle.");
  }
  const cle = `${fen}|${prefs.lignes}|${prefs.temps}`;
  if (cache.has(cle)) return rendre(fen, cache.get(cle));

  $("#lignes-direct").classList.add("en-calcul");
  $("#profondeur-direct").textContent = "Stockfish réfléchit…";
  moteur.analyser(fen, { profondeur: PROFONDEUR_MAX, tempsMax: prefs.temps }, prefs.lignes, PRIORITE, { interruptible: true })
    .then((lignes) => {
      if (monJeton !== jeton) return; // recherche interrompue ou position changée : on ne garde rien
      if (lignes.length) cache.set(cle, lignes);
      rendre(fen, lignes);
    })
    .catch((err) => { if (monJeton === jeton) message(err.message); });
}

function rendre(fen, lignes) {
  const zone = $("#lignes-direct");
  zone.classList.remove("en-calcul");
  if (!lignes.length) return message("Pas de ligne trouvée pour cette position.");
  zone.replaceChildren(listeLignes(fen, lignes));
  const profondeur = Math.max(...lignes.map((l) => l.profondeur ?? 0));
  $("#profondeur-direct").textContent = profondeur ? `profondeur ${profondeur} · Stockfish 19 lite` : "Stockfish 19 lite";
}

function el(balise, classe = "", texte = null) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== null) e.textContent = texte;
  return e;
}
