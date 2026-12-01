// Point d'entrée : onglets du panneau, chargement des parties (PGN, FEN, chess.com),
// routage par #hash, raccourcis clavier.
//
// Routes : #/ ou #/analyse (échiquier d'analyse), #/parties (onglet Charger),
//          #/partie/<id> (revue d'une partie), #/editeur (éditeur de position), #/entrainement.

import * as api from "./api.js";
import { afficherPartie, afficherPositionLibre, aller, etatPlateau, idAffiche, naviguer, redessiner } from "./plateau.js";
import "./vue-analyse.js"; // onglet Revue : s'abonne aux changements de partie et de position
import "./vue-moteur.js";  // onglet Analyse : Stockfish en direct
import "./vue-explorateur.js"; // onglet Ouvertures : explorateur
import "./vue-export.js";       // fenêtre Exporter (PGN, FEN, image)
import "./vue-voix.js";         // réglages de la voix du coach
import { afficherEditeur } from "./vue-editeur.js";
import { afficherEntrainement } from "./entrainement.js";
import { FEN_DEPART } from "./echecs.js";
import { activerSons, son, sonsActifs } from "./sons.js";

const $ = (sel) => document.querySelector(sel);
const CLE_PSEUDO = "analyseur.pseudo";
const PAR_PAGE = 50;
// Une FEN commence par les 8 rangées séparées par des « / ». Les champs suivants (trait, roques,
// prise en passant, compteurs) sont souvent omis : on complète avec les valeurs par défaut.
const RE_PLACEMENT = /^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+$/;
const CHAMPS_PAR_DEFAUT = [null, "w", "-", "-", "0", "1"];

class ErreurFEN extends Error {}

/** Texte collé -> FEN complète, ou null si ce n'est pas une FEN (c'est alors un PGN). */
function lireFen(texte) {
  const champs = texte.trim().split(/\s+/);
  if (!RE_PLACEMENT.test(champs[0])) return null;
  if (champs.length > 6) throw new ErreurFEN("Cette FEN a trop de champs (6 au maximum).");
  return CHAMPS_PAR_DEFAUT.map((defaut, i) => champs[i] ?? defaut).join(" ");
}

const accueil = { pseudo: "", nombre: PAR_PAGE, parties: [] };

// --- Stockage local (pratique seulement : l'appli marche sans) -------------

function lireStockage(cle) {
  try { return localStorage.getItem(cle) || ""; } catch { return ""; }
}
function ecrireStockage(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch { /* navigation privée */ }
}

// --- Onglets du panneau ---------------------------------------------------------

export function ouvrirOnglet(nom) {
  const panneau = $("#panneau");
  if (panneau.dataset.onglet === nom) return;
  panneau.dataset.onglet = nom;
  document.querySelectorAll("[data-onglet-bouton]").forEach((b) => {
    const actif = b.dataset.ongletBouton === nom;
    b.classList.toggle("actif", actif);
    b.setAttribute("aria-selected", String(actif));
  });
  document.querySelectorAll("[data-contenu]").forEach((c) => { c.hidden = c.dataset.contenu !== nom; });
  $(".corps-panneau").scrollTop = 0;
  document.dispatchEvent(new CustomEvent("onglet", { detail: nom }));
}

document.querySelectorAll("[data-onglet-bouton]").forEach((b) =>
  b.addEventListener("click", () => ouvrirOnglet(b.dataset.ongletBouton)),
);

// --- Charger : parties chess.com -------------------------------------------

async function chargerParties() {
  const etatListe = $("#etat-liste");
  etatListe.textContent = "Chargement des parties…";
  etatListe.classList.remove("erreur");
  $("#bouton-plus").hidden = true;
  try {
    const donnees = await api.partiesChessCom(accueil.pseudo, accueil.nombre);
    accueil.parties = donnees.parties;
    ecrireStockage(CLE_PSEUDO, accueil.pseudo);
    afficherListe();
    document.dispatchEvent(new CustomEvent("parties-importees")); // l'explorateur refait ses statistiques
  } catch (err) {
    etatListe.textContent = err.message;
    etatListe.classList.add("erreur");
  }
}

function afficherListe() {
  const cadence = $("#filtre-cadence").value;
  const resultat = $("#filtre-resultat").value;
  const visibles = accueil.parties.filter(
    (p) => (!cadence || p.cadence.classe === cadence) && (!resultat || p.resultat === resultat),
  );

  const liste = $("#liste-parties");
  liste.replaceChildren(...visibles.map(elementPartie));
  $("#etat-liste").textContent = accueil.parties.length
    ? `${visibles.length} partie${visibles.length > 1 ? "s" : ""} affichée${visibles.length > 1 ? "s" : ""} sur ${accueil.parties.length} chargée${accueil.parties.length > 1 ? "s" : ""}.`
    : "Aucune partie trouvée pour ce pseudo.";
  // S'il y avait moins de parties que demandé, on a tout récupéré.
  $("#bouton-plus").hidden = accueil.parties.length < accueil.nombre;
}

function elementPartie(p) {
  const li = document.createElement("li");
  const a = document.createElement("a");
  a.href = `#/partie/${encodeURIComponent(p.id)}`;
  a.className = `partie ${p.resultat}`;

  const pion = document.createElement("span");
  pion.className = `pion ${p.couleur}`;
  pion.title = p.couleur === "blancs" ? "Tu avais les Blancs" : "Tu avais les Noirs";

  const centre = document.createElement("span");
  centre.className = "centre";
  const adv = document.createElement("strong");
  adv.textContent = `${p.adversaire.pseudo} (${p.adversaire.elo ?? "?"})`;
  const details = document.createElement("small");
  details.textContent = [p.cadence.libelle, p.ouverture, dateCourte(p.date)].filter(Boolean).join(" · ");
  centre.append(adv, details);

  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = { victoire: "Victoire", defaite: "Défaite", nulle: "Nulle" }[p.resultat];
  badge.title = p.motif;

  a.append(pion, centre, badge);
  li.append(a);
  return li;
}

function dateCourte(iso) {
  const d = new Date(iso);
  const minutes = (Date.now() - d.getTime()) / 60000;
  if (minutes < 60) return `il y a ${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 24 * 60) return `il y a ${Math.round(minutes / 60)} h`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// --- Charger : PGN ou FEN collé, nouvelle analyse -------------------------------

async function chargerTexte() {
  const etatPgn = $("#etat-pgn");
  etatPgn.textContent = "";
  etatPgn.classList.remove("erreur");
  const texte = $("#texte-pgn").value;
  try {
    const fen = lireFen(texte);
    if (fen) {
      try {
        afficherPositionLibre(fen);
      } catch (err) {
        throw new ErreurFEN(`Cette FEN est invalide (${err.message}).`);
      }
      allerAnalyseLibre();
      return;
    }
    const donnees = await api.importerPGN(texte);
    afficherPartie(donnees, accueil.pseudo);
    ouvrirOnglet("revue");
    location.hash = `#/partie/${encodeURIComponent(donnees.id)}`;
  } catch (err) {
    etatPgn.textContent = err.message;
    etatPgn.classList.add("erreur");
  }
}

function allerAnalyseLibre() {
  ouvrirOnglet("analyse");
  if (location.hash !== "#/analyse") location.hash = "#/analyse";
}

// --- Routage ----------------------------------------------------------------

// Position à ouvrir dans l'éditeur (choisie par le lien qui y mène), sinon la position affichée.
let fenPourEditeur = null;

async function router() {
  let hash = location.hash;
  if (hash === "#mes-parties") hash = "#/parties"; // ancien lien
  const correspondance = hash.match(/^#\/partie\/(.+)$/);
  const surEntrainement = hash.startsWith("#/entrainement");
  const surEditeur = hash === "#/editeur";
  const partieCachee = $("#vue-partie").hidden;
  $("#vue-partie").hidden = surEntrainement || surEditeur;
  $("#vue-editeur").hidden = !surEditeur;
  $("#vue-entrainement").hidden = !surEntrainement;
  const menu = surEntrainement ? "entrainement" : hash === "#/parties" ? "parties" : "analyse";
  document.querySelectorAll("[data-menu]").forEach((lien) => lien.classList.toggle("actif", lien.dataset.menu === menu));
  if (surEntrainement) return afficherEntrainement();
  if (surEditeur) {
    afficherEditeur(fenPourEditeur ?? etatPlateau().fenAffichee ?? FEN_DEPART);
    fenPourEditeur = null;
    return;
  }
  // L'échiquier d'analyse réapparaît : chessground doit recalculer sa taille.
  if (partieCachee) requestAnimationFrame(redessiner);

  if (correspondance) {
    // #/partie/<id> ou #/partie/<id>@<demi-coup> (lien de l'explorateur : ouvrir à cette position)
    const [id, texteDemiCoup] = decodeURIComponent(correspondance[1]).split("@");
    const demiCoup = texteDemiCoup !== undefined && /^\d+$/.test(texteDemiCoup) ? Number(texteDemiCoup) : null;
    if (idAffiche() === id) { // déjà affichée (ex. juste après un import PGN)
      if (demiCoup !== null) aller(demiCoup);
      return;
    }
    try {
      afficherPartie(await api.lirePartie(id), accueil.pseudo);
      ouvrirOnglet("revue");
      if (demiCoup !== null) aller(demiCoup);
    } catch (err) {
      if (!idAffiche()) afficherPositionLibre();
      ouvrirOnglet("charger");
      $("#etat-pgn").textContent = err.message;
      $("#etat-pgn").classList.add("erreur");
    }
    return;
  }

  // Échiquier d'analyse : rien d'affiché encore -> position de départ.
  const premiere = !idAffiche();
  if (premiere) afficherPositionLibre();
  if (hash === "#/parties") ouvrirOnglet("charger");
  else if (hash === "#/analyse") ouvrirOnglet("analyse");
  else if (premiere) ouvrirOnglet("charger");
}

// --- Branchements -----------------------------------------------------------

$("#form-pseudo").addEventListener("submit", (e) => {
  e.preventDefault();
  accueil.pseudo = $("#pseudo").value.trim();
  accueil.nombre = PAR_PAGE;
  chargerParties();
});
$("#bouton-plus").addEventListener("click", () => {
  accueil.nombre += PAR_PAGE;
  chargerParties();
});
$("#filtre-cadence").addEventListener("change", afficherListe);
$("#filtre-resultat").addEventListener("change", afficherListe);
$("#bouton-pgn").addEventListener("click", chargerTexte);
$("#bouton-nouvelle-analyse").addEventListener("click", () => {
  afficherPositionLibre();
  allerAnalyseLibre();
});

// Sons : bouton de la barre latérale (le réglage est gardé sur l'appareil).
function majBoutonSons() {
  const actifs = sonsActifs();
  const bouton = $("#bouton-sons");
  bouton.setAttribute("aria-pressed", String(actifs));
  bouton.classList.toggle("muet", !actifs);
  bouton.title = actifs ? "Sons activés : cliquer pour les couper" : "Sons coupés : cliquer pour les activer";
  bouton.querySelector("span").textContent = actifs ? "Sons" : "Muet";
}
$("#bouton-sons").addEventListener("click", () => {
  activerSons(!sonsActifs());
  majBoutonSons();
  son("coup"); // petit retour sonore quand on (ré)active
});
majBoutonSons();

// Éditeur de position : liens d'accès, « Analyser cette position », « Annuler ».
document.querySelectorAll("[data-editeur]").forEach((lien) => lien.addEventListener("click", (e) => {
  e.preventDefault();
  fenPourEditeur = lien.dataset.editeur === "depart" ? FEN_DEPART : etatPlateau().fenAffichee ?? FEN_DEPART;
  if (location.hash === "#/editeur") router();
  else location.hash = "#/editeur";
}));
document.addEventListener("analyser-position", (e) => {
  afficherPositionLibre(e.detail);
  allerAnalyseLibre();
});
document.addEventListener("quitter-editeur", () => { location.hash = "#/analyse"; });

document.querySelectorAll("[data-nav]").forEach((bouton) =>
  bouton.addEventListener("click", () => naviguer(bouton.dataset.nav)),
);
document.addEventListener("keydown", (e) => {
  const dansUnChamp = e.target instanceof Element && e.target.closest("input, textarea, select");
  // Une fenêtre (Exporter) est ouverte : les touches sont pour elle, pas pour l'échiquier derrière.
  if (document.querySelector("dialog[open]")) return;
  if ($("#vue-partie").hidden || dansUnChamp || e.ctrlKey || e.metaKey || e.altKey) return;
  const actions = { ArrowLeft: "precedent", ArrowRight: "suivant", Home: "debut", End: "fin", f: "retourner", Escape: "quitter" };
  if (actions[e.key] && etatPlateau().partie) {
    e.preventDefault();
    naviguer(actions[e.key]);
  }
});
window.addEventListener("hashchange", router);

// Démarrage : on recharge la liste du dernier pseudo utilisé.
accueil.pseudo = lireStockage(CLE_PSEUDO);
if (accueil.pseudo) {
  $("#pseudo").value = accueil.pseudo;
  chargerParties();
}
router();

// Service worker : l'appli s'installe sur l'écran d'accueil et marche hors ligne
// (sauf l'import chess.com, qui a besoin d'internet).
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
