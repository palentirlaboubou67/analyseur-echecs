// Sons de l'échiquier, synthétisés avec la Web Audio API du navigateur : aucun fichier audio
// (rien à télécharger, marche hors ligne). Un « clic » de bois pour un coup, plus sec pour une prise,
// double pour un roque, avec une note pour un échec ou une promotion, un petit carillon en fin de
// partie et quand un essai est réussi, un son grave quand un coup est refusé.
//
// Les navigateurs n'autorisent le son qu'après un geste de l'utilisateur : le contexte audio est
// créé au premier clic ou à la première touche.

const CLE = "analyseur.sons";
const VOLUME = 0.55;

let contexte = null;
let sortie = null;
let actifs = lireActifs();

function lireActifs() {
  try { return localStorage.getItem(CLE) !== "0"; } catch { return true; }
}

/** Sons activés ? (réglage gardé sur l'appareil, activé par défaut) */
export const sonsActifs = () => actifs;

export function activerSons(oui) {
  actifs = oui;
  try { localStorage.setItem(CLE, oui ? "1" : "0"); } catch { /* navigation privée */ }
}

function deverrouiller() {
  const Contexte = window.AudioContext || window.webkitAudioContext;
  if (!Contexte) return;
  if (!contexte) {
    contexte = new Contexte();
    sortie = contexte.createGain();
    sortie.gain.value = VOLUME;
    sortie.connect(contexte.destination);
  }
  if (contexte.state === "suspended") contexte.resume().catch(() => {});
}
// En phase de capture : le contexte existe avant que le clic ou la touche ne joue un coup.
for (const evenement of ["pointerdown", "keydown", "touchstart"]) {
  window.addEventListener(evenement, deverrouiller, { capture: true, passive: true });
}

// --- Briques sonores ---------------------------------------------------------------------

/** Clic de pièce posée : un bruit court filtré (le bois) et un « toc » grave (la table). */
function clic(t, { aigu = 1500, duree = 0.06, force = 0.55 } = {}) {
  const n = Math.max(1, Math.floor(contexte.sampleRate * duree));
  const tampon = contexte.createBuffer(1, n, contexte.sampleRate);
  const donnees = tampon.getChannelData(0);
  for (let i = 0; i < n; i++) donnees[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const bruit = contexte.createBufferSource();
  bruit.buffer = tampon;
  const filtre = contexte.createBiquadFilter();
  filtre.type = "bandpass";
  filtre.frequency.value = aigu;
  filtre.Q.value = 1.1;
  const g = contexte.createGain();
  g.gain.setValueAtTime(force, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duree);
  bruit.connect(filtre).connect(g).connect(sortie);
  bruit.start(t);

  const toc = contexte.createOscillator();
  toc.type = "sine";
  toc.frequency.setValueAtTime(190, t);
  toc.frequency.exponentialRampToValueAtTime(90, t + duree);
  const g2 = contexte.createGain();
  g2.gain.setValueAtTime(force * 0.7, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + duree * 1.3);
  toc.connect(g2).connect(sortie);
  toc.start(t);
  toc.stop(t + duree * 1.4);
}

/** Note douce (attaque rapide, extinction progressive). `vers` : glissement de fréquence. */
function note(t, frequence, duree, force = 0.18, forme = "sine", vers = null) {
  const osc = contexte.createOscillator();
  osc.type = forme;
  osc.frequency.setValueAtTime(frequence, t);
  if (vers) osc.frequency.exponentialRampToValueAtTime(vers, t + duree * 0.6);
  const g = contexte.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(force, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + duree);
  osc.connect(g).connect(sortie);
  osc.start(t);
  osc.stop(t + duree + 0.05);
}

const RECETTES = {
  coup: (t) => clic(t),
  prise: (t) => { clic(t, { aigu: 2600, duree: 0.05, force: 0.75 }); clic(t + 0.035, { aigu: 1200, duree: 0.07, force: 0.55 }); },
  roque: (t) => { clic(t); clic(t + 0.11, { aigu: 1300 }); },
  echec: (t) => { clic(t); note(t + 0.02, 988, 0.18, 0.16, "triangle"); },
  promotion: (t) => { clic(t); note(t + 0.02, 659, 0.26, 0.16, "triangle", 1319); },
  fin: (t) => { note(t, 523, 0.3, 0.17); note(t + 0.16, 659, 0.3, 0.17); note(t + 0.32, 784, 0.5, 0.17); },
  succes: (t) => { note(t, 659, 0.18, 0.16); note(t + 0.12, 988, 0.35, 0.16); },
  refus: (t) => note(t, 160, 0.2, 0.22, "triangle", 120),
};
export const TYPES_DE_SONS = Object.keys(RECETTES);

/** Joue un son ("coup", "prise", "roque", "echec", "promotion", "fin", "succes", "refus"). */
export function son(type, decalage = 0) {
  if (!actifs || !RECETTES[type] || !contexte || contexte.state !== "running") return false;
  RECETTES[type](contexte.currentTime + 0.005 + decalage);
  return true;
}

/**
 * Le son d'un coup d'après sa notation (SAN) : le mat et l'échec passent avant tout,
 * puis la promotion, le roque, la prise. Fonction pure, testée dans tests/tests.js.
 */
export function typeDeSon(san) {
  if (!san) return null;
  if (san.endsWith("#") || san.endsWith("+")) return "echec"; // le mat ajoute ensuite le carillon de fin
  if (san.includes("=")) return "promotion";
  if (san.startsWith("O-O")) return "roque";
  if (san.includes("x")) return "prise";
  return "coup";
}

/** Son d'un coup, suivi du carillon de fin si le coup est un mat (ou si `finDePartie`). */
export function sonDuCoup(san, finDePartie = false) {
  const type = typeDeSon(san);
  if (!type) return;
  son(type);
  if (san.endsWith("#") || finDePartie) son("fin", 0.25);
}
