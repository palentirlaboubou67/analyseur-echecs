// Lecture à voix haute du coach, avec la synthèse vocale du navigateur (Web Speech API) :
// gratuite, sans compte, et hors ligne quand le système a une voix française installée
// (Windows : « Microsoft Hortense », « Julie », « Paul »… ; Edge propose aussi des voix en ligne).
//
// Les coups sont lus en français : « Nxd5+ » devient « cavalier prend d5, échec ».

const CLE = "analyseur.voix";
const PIECES = { K: "roi", Q: "dame", R: "tour", B: "fou", N: "cavalier" };
const VITESSES = { lente: 0.85, normale: 1, rapide: 1.15 };

// --- Coups et phrases en français parlé (fonctions pures, testées) ---------------------------------

/** Un coup en notation SAN -> français parlé. "Nxd5+" -> "cavalier prend d5, échec". */
export function sanEnParole(san) {
  const m = /^(O-O-O|O-O|0-0-0|0-0)([+#])?$|^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?([+#])?[!?]*$/.exec(san ?? "");
  if (!m) return san ?? "";
  let texte;
  let suffixe;
  if (m[1]) {
    texte = m[1].replace(/0/g, "O") === "O-O" ? "petit roque" : "grand roque";
    suffixe = m[2];
  } else {
    const [, , , piece, colonne, rangee, prise, arrivee, promotion, fin] = m;
    const depart = `${colonne ?? ""}${rangee ?? ""}`; // désambiguïsation : « cavalier b d7 »
    if (piece) texte = `${PIECES[piece]}${depart ? ` ${depart}` : ""}${prise ? " prend" : ""} ${arrivee}`;
    else texte = prise ? `${colonne} prend ${arrivee}` : arrivee;
    if (promotion) texte += `, promotion en ${PIECES[promotion]}`;
    suffixe = fin;
  }
  if (suffixe === "#") texte += ", échec et mat";
  else if (suffixe === "+") texte += ", échec";
  return texte;
}

// Un coup dans une phrase : roque, ou pièce/pion + case, avec prise, promotion, échec.
const RE_COUP = /(?<![\w-])(O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)(?![\w-])/g;

/** Phrase du coach -> texte à prononcer (coups en français, symboles remplacés). */
export function texteEnParole(texte) {
  return String(texte ?? "")
    .replace(RE_COUP, (coup) => sanEnParole(coup))
    // Numéros de coups (« 9… b5 », « 10. Nxb5 ») : un nombre seul, pas le chiffre d'une case
    // (« … joue e5. Coup suivant » garde son point de fin de phrase).
    .replace(/(?<![a-zA-Z\d])(\d+)\s*(?:…|\.\.\.)\s*/g, "$1, ")
    .replace(/(?<![a-zA-Z\d])(\d+)\.\s+(?=[a-zA-Z])/g, "$1, ")
    .replace(/→/g, " puis ")
    .replace(/−/g, "moins ")
    .replace(/[⏱★✓✗▤↻▶♚]/gu, "")
    .replace(/([.!?])\s*\.(?!\.)/g, "$1") // « C'est parti !. » -> « C'est parti ! »
    .replace(/\s+/g, " ")
    .trim();
}

/** Découpe en phrases (certains navigateurs coupent les textes longs au bout de 15 s). */
export function decouperPhrases(texte) {
  return (texte.match(/[^.!?]+[.!?]*/g) ?? []).map((p) => p.trim()).filter(Boolean);
}

// --- Synthèse vocale ----------------------------------------------------------------------------

const synthese = typeof window !== "undefined" ? window.speechSynthesis : undefined;
export const voixDisponible = () => Boolean(synthese && window.SpeechSynthesisUtterance);

const prefs = { auto: false, voix: "", vitesse: "normale", ...lirePrefs() };
function lirePrefs() {
  try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; }
}
function ecrirePrefs() {
  try { localStorage.setItem(CLE, JSON.stringify(prefs)); } catch { /* navigation privée */ }
}

export const preferencesVoix = () => ({ ...prefs });
export function reglerVoix(changements) {
  Object.assign(prefs, changements);
  ecrirePrefs();
  document.dispatchEvent(new CustomEvent("voix-reglages"));
}

/** Voix françaises du système, les françaises de France d'abord. */
export function voixFrancaises() {
  if (!voixDisponible()) return [];
  return synthese.getVoices()
    .filter((v) => v.lang?.toLowerCase().startsWith("fr"))
    .sort((a, b) => Number(b.lang === "fr-FR") - Number(a.lang === "fr-FR") || Number(b.localService) - Number(a.localService));
}
// Les voix arrivent parfois après le chargement de la page.
if (voixDisponible()) synthese.addEventListener?.("voiceschanged", () => document.dispatchEvent(new CustomEvent("voix-reglages")));

let enCours = null; // identifiant de la lecture en cours (pour les boutons 🔊 / ■)

/** Lit un texte (phrases du coach). `id` identifie qui parle, pour basculer lire / arrêter. */
export function lire(texte, id = null) {
  if (!voixDisponible()) return false;
  synthese.cancel();
  const voix = voixFrancaises();
  const choisie = voix.find((v) => v.name === prefs.voix) ?? voix[0] ?? null;
  const phrases = decouperPhrases(texteEnParole(texte));
  if (!phrases.length) return false;
  enCours = id;
  phrases.forEach((phrase, i) => {
    const u = new SpeechSynthesisUtterance(phrase);
    u.lang = choisie?.lang ?? "fr-FR";
    if (choisie) u.voice = choisie;
    u.rate = VITESSES[prefs.vitesse] ?? 1;
    if (i === phrases.length - 1) {
      u.onend = u.onerror = () => {
        if (enCours === id) enCours = null;
        document.dispatchEvent(new CustomEvent("voix-fin"));
      };
    }
    synthese.speak(u);
  });
  document.dispatchEvent(new CustomEvent("voix-debut"));
  return true;
}

export function arreterVoix() {
  if (!voixDisponible()) return;
  enCours = null;
  synthese.cancel();
  document.dispatchEvent(new CustomEvent("voix-fin"));
}

export const litEnCe = (id) => enCours !== null && enCours === id;

/** Lecture automatique (si l'utilisateur l'a activée). */
export function lireSiAuto(texte, id = null) {
  return prefs.auto ? lire(texte, id) : false;
}

/** Bouton 🔊 : lit le texte donné, ou arrête si c'est déjà lui qui parle. */
export function boutonLecture(obtenirTexte, id) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "bouton-voix";
  b.dataset.voix = id;
  majBouton(b);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    if (litEnCe(id)) arreterVoix();
    else lire(obtenirTexte(), id);
    majBoutons();
  });
  b.hidden = !voixDisponible();
  return b;
}

function majBouton(b) {
  const parle = litEnCe(b.dataset.voix);
  b.textContent = parle ? "■" : "🔊";
  b.title = parle ? "Arrêter la lecture" : "Lire à voix haute";
  b.setAttribute("aria-label", b.title);
}
// Un seul écouteur pour tous les boutons présents dans la page (ils sont recréés à chaque coup).
const majBoutons = () => document.querySelectorAll(".bouton-voix").forEach(majBouton);
if (typeof document !== "undefined") {
  document.addEventListener("voix-debut", majBoutons);
  document.addEventListener("voix-fin", majBoutons);
}
