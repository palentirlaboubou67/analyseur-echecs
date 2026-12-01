// Onglet « Ouvertures » : explorateur de la position affichée (partie, variante ou ligne).
//  - le nom de l'ouverture (ou la dernière ouverture reconnue dans la partie) ;
//  - « Théorie » : les coups de la base d'ouvertures, cliquables ;
//  - « Mes parties » : les coups joués dans les parties chess.com importées, avec les résultats,
//    et les parties passées par cette position (un clic ouvre la revue à ce coup).
// Rien n'est demandé à internet : tout vient de la base embarquée et des parties déjà importées.

import { etatPlateau, jouerCoup, surAffichage } from "./plateau.js";
import { baseOuvertures } from "./ouvertures/base.js";
import { DEMI_COUPS_MAX, coupsTheorie, indexerParties, pourcentages, statsPosition } from "./ouvertures/explorateur.js";
import * as stockage from "./stockage.js";

const $ = (sel) => document.querySelector(sel);
const CLE_PSEUDO = "analyseur.pseudo";
const CLE_CADENCE = "analyseur.explorateur-cadence";

let jeton = 0;
let cacheIndex = { cle: null, index: null, nbMiennes: 0 };

function lire(cle) {
  try { return localStorage.getItem(cle) || ""; } catch { return ""; }
}
function ecrire(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch { /* navigation privée */ }
}

$("#explorateur-cadence").value = lire(CLE_CADENCE);
if ($("#explorateur-cadence").selectedIndex < 0) $("#explorateur-cadence").value = "";
$("#explorateur-cadence").addEventListener("change", (e) => {
  ecrire(CLE_CADENCE, e.target.value);
  planifier();
});

surAffichage(() => planifier());
document.addEventListener("onglet", () => planifier());
// De nouvelles parties ont été importées (onglet Charger) : l'index est à refaire.
document.addEventListener("parties-importees", () => {
  cacheIndex = { cle: null, index: null, nbMiennes: 0 };
  planifier();
});

async function planifier() {
  if ($("#panneau").dataset.onglet !== "ouvertures") return;
  const fen = etatPlateau().fenAffichee;
  if (!fen) return;
  const monJeton = ++jeton;
  let base;
  try {
    base = await baseOuvertures();
  } catch (err) {
    $("#explorateur-nom").textContent = `Base d'ouvertures indisponible (${err.message}).`;
    return;
  }
  if (monJeton !== jeton) return;
  afficherNom(base, fen);
  afficherTheorie(base, fen);

  const pseudo = lire(CLE_PSEUDO).trim();
  if (!pseudo) {
    mesParties("Indique ton pseudo chess.com dans l'onglet Charger : tes coups et tes résultats apparaîtront ici.");
    return;
  }
  const cadence = $("#explorateur-cadence").value || null;
  const { index, nbMiennes } = await indexDe(pseudo, cadence);
  if (monJeton !== jeton) return;
  afficherMesParties(index, nbMiennes, pseudo, fen);
}

/** Index des parties du joueur, refait seulement si le pseudo, la cadence ou les parties ont changé. */
async function indexDe(pseudo, cadence) {
  const parties = await stockage.lireTout("parties");
  const cle = `${pseudo.toLowerCase()}|${cadence ?? ""}|${parties.length}`;
  if (cacheIndex.cle !== cle) {
    const moi = pseudo.toLowerCase();
    const nbMiennes = parties.filter((p) => p?.resume?.joueur?.pseudo?.toLowerCase() === moi
      && (!cadence || p.resume.cadence?.classe === cadence)).length;
    cacheIndex = { cle, index: indexerParties(parties, pseudo, { cadence }), nbMiennes };
  }
  return cacheIndex;
}

// --- Nom de l'ouverture ----------------------------------------------------------------

function afficherNom(base, fen) {
  let ouverture = base.nomPosition(fen);
  let prefixe = "";
  if (!ouverture) {
    // Position de la partie sans nom propre : on remonte jusqu'à la dernière ouverture reconnue.
    const { partie, ply } = etatPlateau();
    const fens = partie ? [partie.fen_depart, ...partie.coups.map((c) => c.fen)] : [];
    if (fens[ply] === fen) {
      for (let i = ply - 1; i >= 0 && !ouverture; i--) ouverture = base.nomPosition(fens[i]);
      if (ouverture) prefixe = base.estLivre(fen) ? "" : "Sortie de la théorie · ";
    }
  }
  $("#explorateur-eco").textContent = ouverture?.eco ?? "";
  $("#explorateur-eco").hidden = !ouverture;
  $("#explorateur-nom").textContent = ouverture ? prefixe + ouverture.nom_fr
    : base.estLivre(fen) ? "Position de théorie" : "Hors de la base d'ouvertures";
}

// --- Théorie --------------------------------------------------------------------------------

function afficherTheorie(base, fen) {
  const zone = $("#explorateur-theorie");
  const coups = coupsTheorie(base, fen);
  if (!coups.length) {
    zone.replaceChildren(el("p", "doux", base.estLivre(fen)
      ? "Fin de la théorie répertoriée pour cette ligne."
      : "Cette position n'est pas dans la base d'ouvertures."));
    return;
  }
  const liste = el("div", "lignes-explorateur");
  for (const c of coups) {
    const b = el("button", "ligne-explorateur theorie");
    b.title = `Jouer ${c.san}`;
    b.append(el("strong", "san", c.san), el("span", "nom-coup", c.nom ?? "—"), el("span", "nb", String(c.nb)));
    b.addEventListener("click", () => jouerCoup(c.uci));
    liste.append(b);
  }
  zone.replaceChildren(liste);
}

// --- Mes parties ------------------------------------------------------------------------------

function mesParties(message) {
  $("#explorateur-etat").textContent = message;
  $("#explorateur-mes-coups").replaceChildren();
  $("#explorateur-mes-parties").replaceChildren();
}

function afficherMesParties(index, nbMiennes, pseudo, fen) {
  if (!nbMiennes) {
    const cadence = $("#explorateur-cadence").selectedOptions[0]?.textContent;
    return mesParties($("#explorateur-cadence").value
      ? `Aucune partie de ${pseudo} en ${cadence} sur cet appareil.`
      : `Aucune partie de ${pseudo} sur cet appareil : charge-les dans l'onglet Charger.`);
  }
  const stats = statsPosition(index, fen);
  if (!stats.total) {
    return mesParties(`Aucune de tes ${nbMiennes} parties n'est passée par cette position (l'explorateur regarde les ${DEMI_COUPS_MAX / 2} premiers coups).`);
  }
  $("#explorateur-etat").textContent = `${stats.total} de tes ${nbMiennes} parties sont passées par cette position. `
    + "Pour chaque coup joué ensuite (par toi ou ton adversaire) : tes victoires en vert, les nulles en gris, tes défaites en rouge.";

  const liste = el("div", "lignes-explorateur");
  for (const c of stats.coups) {
    const b = el("button", "ligne-explorateur mes-coups");
    b.title = `Jouer ${c.san}`;
    const pct = pourcentages(c);
    const barre = el("span", "barre-resultats");
    barre.setAttribute("aria-label", `${pct.v} % de victoires, ${pct.n} % de nulles, ${pct.d} % de défaites`);
    for (const [cle, valeur, titre] of [["v", pct.v, "victoires"], ["n", pct.n, "nulles"], ["d", pct.d, "défaites"]]) {
      if (!valeur) continue;
      const part = el("span", `part ${cle}`, valeur >= 12 ? `${valeur} %` : "");
      part.style.flexGrow = valeur;
      part.title = `${valeur} % de ${titre}`;
      barre.append(part);
    }
    b.append(el("strong", "san", c.san), el("span", "nb", `${c.n} partie${c.n > 1 ? "s" : ""}`), barre);
    b.addEventListener("click", () => jouerCoup(c.uci));
    liste.append(b);
  }
  if (!stats.coups.length) liste.append(el("p", "doux", "Tes parties se sont arrêtées ici, ou l'explorateur ne regarde pas plus loin."));
  $("#explorateur-mes-coups").replaceChildren(liste);

  const parties = $("#explorateur-mes-parties");
  parties.replaceChildren(...stats.parties.map(({ id, ply, resume }) => {
    const li = el("li");
    const a = el("a", `partie ${resume.resultat}`);
    a.href = `#/partie/${encodeURIComponent(id)}@${ply}`;
    a.title = "Ouvrir la revue de cette partie à cette position";
    const pion = el("span", `pion ${resume.couleur}`);
    const centre = el("span", "centre");
    centre.append(
      el("strong", "", `${resume.adversaire?.pseudo ?? "?"} (${resume.adversaire?.elo ?? "?"})`),
      el("small", "", [resume.cadence?.libelle, new Date(resume.date).toLocaleDateString("fr-FR")].filter(Boolean).join(" · ")),
    );
    const badge = el("span", "badge", { victoire: "Victoire", defaite: "Défaite", nulle: "Nulle" }[resume.resultat] ?? "");
    a.append(pion, centre, badge);
    li.append(a);
    return li;
  }));
}

function el(balise, classe = "", texte = null) {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== null) e.textContent = texte;
  return e;
}
