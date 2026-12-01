// Fenêtre « Exporter » (bouton ⤓ sous l'échiquier) :
//  - PGN de la partie : copier ou télécharger, avec ou sans l'analyse, les pendules et « Ma variante » ;
//  - position affichée : copier la FEN, télécharger une image PNG.

import { dernierCoupAffiche, etatPlateau } from "./plateau.js";
import { cle } from "./echecs.js";
import { ecrirePgn, nomFichier } from "./export/pgn.js";
import { imagePosition } from "./export/image.js";
import { analyseAffichee } from "./vue-analyse.js";
import { varianteAffichee } from "./vue-ligne.js";

const $ = (sel) => document.querySelector(sel);
const dialogue = $("#dialogue-export");

document.querySelectorAll('[data-action="exporter"]').forEach((b) => b.addEventListener("click", ouvrir));
$("#export-fermer").addEventListener("click", () => dialogue.close());
// Clic sur le fond grisé : on ferme.
dialogue.addEventListener("click", (e) => { if (e.target === dialogue) dialogue.close(); });
for (const id of ["#export-analyse", "#export-pendules", "#export-variante"]) $(id).addEventListener("change", majPgn);

function ouvrir() {
  const { partie } = etatPlateau();
  if (!partie) return;
  $("#export-etat").textContent = "";
  $("#export-etat").classList.remove("erreur");

  const analyse = analyseAffichee();
  $("#ligne-export-analyse").hidden = !partie.coups.length;
  $("#export-analyse").disabled = !analyse;
  $("#ligne-export-analyse").title = analyse ? "" : "Lance d'abord la revue de la partie (onglet Revue).";
  $("#ligne-export-pendules").hidden = !partie.coups.some((c) => c.pendule != null);
  const variante = placerVariante(partie, varianteAffichee());
  $("#ligne-export-variante").hidden = !variante || partie.libre; // en analyse libre, la variante EST la partie
  if (variante) $("#texte-export-variante").textContent = `Inclure « ${variante.titre} » (${variante.sans.length} coup${variante.sans.length > 1 ? "s" : ""})`;
  $("#export-titre-pgn").textContent = partie.libre ? "PGN de l'analyse" : "PGN de la partie";

  majPgn();
  $("#export-fen").value = etatPlateau().fenAffichee ?? partie.fen_depart;
  if (!dialogue.open) dialogue.showModal();
}

/**
 * Où brancher la variante dans la partie : {titre, depuis, sans} ou null.
 * Les premiers coups identiques à la partie sont sautés (la variante commence là où elle diffère).
 */
function placerVariante(partie, variante) {
  if (!variante) return null;
  const fens = [partie.fen_depart, ...partie.coups.map((c) => c.fen)];
  let depuis = fens.findIndex((f) => cle(f) === cle(variante.fen));
  if (depuis < 0) return null;
  let sans = variante.sans;
  while (sans.length && partie.coups[depuis]?.san === sans[0]) {
    depuis += 1;
    sans = sans.slice(1);
  }
  return sans.length ? { titre: variante.titre, depuis, sans } : null;
}

function pgnActuel() {
  const { partie } = etatPlateau();
  const analyse = $("#export-analyse").checked && !$("#export-analyse").disabled ? analyseAffichee() : null;
  const variante = placerVariante(partie, varianteAffichee());
  const avecVariante = variante && (partie.libre || $("#export-variante").checked);
  const aujourdhui = new Date();
  const date = `${aujourdhui.getFullYear()}.${String(aujourdhui.getMonth() + 1).padStart(2, "0")}.${String(aujourdhui.getDate()).padStart(2, "0")}`;
  return ecrirePgn(partie, {
    analyse,
    pendules: $("#export-pendules").checked,
    variante: avecVariante ? { depuis: variante.depuis, sans: variante.sans } : null,
    // Les noms « Blancs » / « Noirs » de l'analyse libre ne sont pas de vrais joueurs.
    entetesEnPlus: partie.libre ? { Event: "Analyse libre", Date: date, White: "?", Black: "?" } : {},
  });
}

function majPgn() {
  $("#export-pgn").value = pgnActuel();
}

// --- Copier / télécharger ----------------------------------------------------------------

async function copier(texte, quoi) {
  try {
    await navigator.clipboard.writeText(texte);
  } catch {
    // Presse-papier refusé (page non sécurisée, ancien navigateur) : méthode de secours.
    const zone = document.createElement("textarea");
    zone.value = texte;
    zone.style.cssText = "position:fixed;opacity:0";
    dialogue.append(zone);
    zone.select();
    const ok = document.execCommand("copy");
    zone.remove();
    if (!ok) return etat(`Copie impossible : sélectionne le texte et copie-le à la main.`, true);
  }
  etat(`${quoi} est copié${quoi === "La FEN" ? "e" : ""} dans le presse-papier.`);
}

function telecharger(blob, nom) {
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  etat(`Fichier « ${nom} » téléchargé.`);
}

function etat(message, erreur = false) {
  $("#export-etat").textContent = message;
  $("#export-etat").classList.toggle("erreur", erreur);
}

$("#export-copier-pgn").addEventListener("click", () => copier($("#export-pgn").value, "Le PGN"));
$("#export-telecharger-pgn").addEventListener("click", () => {
  const { partie } = etatPlateau();
  telecharger(new Blob([$("#export-pgn").value], { type: "application/x-chess-pgn" }),
    partie.libre ? "analyse.pgn" : nomFichier(partie.entetes, "pgn"));
});
$("#export-copier-fen").addEventListener("click", () => copier($("#export-fen").value, "La FEN"));
$("#export-image").addEventListener("click", async () => {
  const { partie, orientation } = etatPlateau();
  const bouton = $("#export-image");
  bouton.disabled = true;
  try {
    const blob = await imagePosition($("#export-fen").value, { orientation, dernierCoup: dernierCoupAffiche() });
    telecharger(blob, partie.libre ? "position.png" : nomFichier(partie.entetes, "png"));
  } catch (err) {
    etat(`Image impossible à créer (${err.message}).`, true);
  } finally {
    bouton.disabled = false;
  }
});
