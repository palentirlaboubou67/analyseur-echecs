// Export PGN : la partie (ou l'analyse libre) au format standard, lisible par chess.com, Lichess,
// ChessBase… Options : annotations de la revue (symboles !! ! ?! ? ??, évaluations [%eval],
// meilleur coup), pendules [%clk] d'origine, et « Ma variante » en variante entre parenthèses.
// Fonctions pures, testées dans tests/tests.js.

import { FEN_DEPART } from "../echecs.js";

// Symboles de la revue -> NAG (codes standard du PGN).
const NAGS = { brillant: 3, tresbon: 1, imprecision: 6, erreur: 2, manquee: 2, gaffe: 4 };
const LIBELLES = {
  brillant: "Brillant", tresbon: "Très bon coup", imprecision: "Imprécision", erreur: "Erreur",
  manquee: "Occasion manquée", gaffe: "Gaffe",
};
// Les sept en-têtes obligatoires, dans l'ordre imposé par la norme.
const ROSTER = ["Event", "Site", "Date", "Round", "White", "Black", "Result"];
const LARGEUR = 80;

/** Valeur d'en-tête : guillemets et barres obliques inverses échappés, sur une seule ligne. */
const echapper = (v) => String(v).replace(/[\r\n]+/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
/** Texte de commentaire : les accolades fermeraient le commentaire. */
const nettoyer = (t) => String(t).replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/** Évaluation (point de vue des Blancs) -> texte [%eval] : "0.35", "-1.20", "#3", "#-2". */
export function texteEvalPgn(ev) {
  if (!ev) return null;
  if (ev.type === "mat") {
    if (ev.valeur === 0) return null; // mat déjà sur l'échiquier : rien à évaluer
    return `#${ev.valeur}`;
  }
  return (ev.valeur / 100).toFixed(2);
}

/** Secondes -> "h:mm:ss" (avec dixièmes s'il y en a), format [%clk] de chess.com. */
export function textePendule(secondes) {
  const t = Math.round(secondes * 10) / 10; // arrondi au dixième AVANT de découper (59,96 s -> 1:00)
  const h = Math.floor(t / 3600);
  const m = Math.floor((t - h * 3600) / 60);
  const s = Math.round((t - h * 3600 - m * 60) * 10) / 10;
  const ss = Number.isInteger(s) ? String(s).padStart(2, "0") : s.toFixed(1).padStart(4, "0");
  return `${h}:${String(m).padStart(2, "0")}:${ss}`;
}

/**
 * partie : {entetes, fen_depart, coups: [{san, numero, couleur, pendule}], resultat}
 * options :
 *  - analyse : {positions: [{eval}], coups: [{classification, meilleur: {san}}]} pour annoter ;
 *  - pendules : garder les temps [%clk] (par défaut oui) ;
 *  - variante : {depuis: indice du coup remplacé (0 = premier coup), sans: [...]} ;
 *  - entetesEnPlus : en-têtes ajoutés ou remplacés.
 */
export function ecrirePgn(partie, { analyse = null, pendules = true, variante = null, entetesEnPlus = {} } = {}) {
  const entetes = { ...partie.entetes, ...entetesEnPlus };
  entetes.Result = partie.resultat || entetes.Result || "*";
  delete entetes.SetUp;
  delete entetes.FEN;
  if (partie.fen_depart !== FEN_DEPART) {
    entetes.SetUp = "1";
    entetes.FEN = partie.fen_depart;
  }
  if (analyse) entetes.Annotator = "Analyseur d'échecs (Stockfish 19)";
  for (const cle of ROSTER) if (!entetes[cle]) entetes[cle] = cle === "Result" ? "*" : "?";

  const lignesEntetes = [...ROSTER, ...Object.keys(entetes).filter((c) => !ROSTER.includes(c))]
    .filter((c) => /^[A-Za-z0-9_]+$/.test(c))
    .map((c) => `[${c} "${echapper(entetes[c])}"]`);

  // Blocs du texte des coups (un bloc n'est jamais coupé en fin de ligne) : « 12. e4 », NAG,
  // commentaire, variante.
  const jetons = [];
  let numeroAAfficher = true; // après un commentaire ou une variante, un coup noir reprend « 12... »
  partie.coups.forEach((coup, i) => {
    const blanc = coup.couleur === "blancs";
    if (blanc) jetons.push(`${coup.numero}. ${coup.san}`);
    else jetons.push(numeroAAfficher ? `${coup.numero}... ${coup.san}` : coup.san);
    numeroAAfficher = false;

    const info = analyse?.coups?.[i];
    if (info && NAGS[info.classification]) jetons.push(`$${NAGS[info.classification]}`);
    const morceaux = [];
    const ev = analyse ? texteEvalPgn(analyse.positions?.[i + 1]?.eval) : null;
    if (ev) morceaux.push(`[%eval ${ev}]`);
    if (pendules && coup.pendule != null) morceaux.push(`[%clk ${textePendule(coup.pendule)}]`);
    if (info && LIBELLES[info.classification]) {
      // Pour un coup brillant ou très bon, le meilleur coup est celui qui a été joué : inutile de le répéter.
      const fautif = !["brillant", "tresbon"].includes(info.classification);
      const meilleur = fautif && info.meilleur?.san ? ` Meilleur coup : ${info.meilleur.san}.` : "";
      morceaux.push(`${LIBELLES[info.classification]}.${meilleur}`);
    }
    if (morceaux.length) {
      jetons.push(`{ ${nettoyer(morceaux.join(" "))} }`);
      numeroAAfficher = true;
    }

    // La variante remplace ce coup : elle s'écrit juste après lui, entre parenthèses.
    if (variante && variante.depuis === i && variante.sans.length) {
      jetons.push(`(${texteVariante(variante.sans, coup.numero, blanc)})`);
      numeroAAfficher = true;
    }
  });
  // Variante au-delà du dernier coup de la partie (analyse libre, ou suite imaginée) : elle devient
  // la suite de la partie, et le résultat n'est plus connu.
  let resultat = entetes.Result;
  if (variante && variante.depuis === partie.coups.length && variante.sans.length) {
    const [, trait, , , , num] = (partie.coups.at(-1)?.fen ?? partie.fen_depart).split(" ");
    jetons.push(texteVariante(variante.sans, Number(num), trait === "w"));
    resultat = "*";
    lignesEntetes[ROSTER.indexOf("Result")] = '[Result "*"]';
  }
  jetons.push(resultat);

  return `${lignesEntetes.join("\n")}\n\n${couper(jetons)}\n`;
}

/** Coups d'une variante, numérotés : le 1er coup est celui de la couleur `blanc`. */
function texteVariante(sans, numero, blanc) {
  const morceaux = [];
  let n = numero;
  let auxBlancs = blanc;
  sans.forEach((san, i) => {
    if (auxBlancs) morceaux.push(`${n}.`);
    else if (i === 0) morceaux.push(`${n}...`);
    morceaux.push(san);
    if (!auxBlancs) n += 1;
    auxBlancs = !auxBlancs;
  });
  return morceaux.join(" ");
}

/**
 * Lignes d'au plus 80 caractères. Chaque bloc reste entier ; seul un bloc plus long qu'une ligne
 * (longue variante) est coupé entre deux mots, jamais au milieu d'une balise [%…].
 */
function couper(jetons) {
  const lignes = [];
  let ligne = "";
  const ajouter = (morceau) => {
    if (ligne && ligne.length + 1 + morceau.length > LARGEUR) {
      lignes.push(ligne);
      ligne = morceau;
    } else {
      ligne = ligne ? `${ligne} ${morceau}` : morceau;
    }
  };
  for (const bloc of jetons) {
    if (bloc.length <= LARGEUR) ajouter(bloc);
    // Morceaux : une balise [%…] entière, ou un numéro avec son coup (« (9... Qc7 », « 10. O-O-O »), ou un mot.
    else for (const morceau of bloc.match(/\[%[^\]]*\]|\(?\d+\.(?:\.\.)? \S+|\S+/g)) ajouter(morceau);
  }
  if (ligne) lignes.push(ligne);
  return lignes.join("\n");
}

/** Nom de fichier sans caractères interdits : "Blancs-Noirs-2026.12.01.pgn". */
export function nomFichier(entetes, extension) {
  const morceaux = [entetes.White, entetes.Black, entetes.Date]
    .map((x) => String(x ?? "").replace(/\?/g, "").replace(/\.+$/, "")) // date partielle « 1858.??.?? »
    .map((x) => x.replace(/[^\p{L}\p{N}._ -]+/gu, "").trim().replace(/\s+/g, "_"))
    .filter(Boolean);
  return `${morceaux.join("-") || "partie"}.${extension}`;
}
