// Image PNG d'une position (pour la partager) : échiquier vert, coordonnées, dernier coup surligné.
// Les pièces sont les mêmes que sur l'écran : leurs dessins SVG sont lus dans la feuille de style
// de chessground (vendor/chessground.cburnett.css), donc rien n'est téléchargé.

import { lirePlacement } from "../editeur/position.js";

const ROLES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const CLAIRE = "#eeeed2";
const FONCEE = "#769656";
const SURLIGNAGE = "rgba(255, 255, 51, 0.42)";

const cacheImages = new Map(); // "white king" -> Promise<HTMLImageElement>

/** Dessin d'une pièce, tel que la feuille de style de chessground le définit. */
function imagePiece(couleur, role) {
  const cle = `${couleur} ${role}`;
  if (!cacheImages.has(cle)) {
    cacheImages.set(cle, new Promise((resoudre, rejeter) => {
      const wrap = document.createElement("div");
      wrap.className = "cg-wrap";
      wrap.style.cssText = "position:absolute;left:-9999px;top:0;width:10px;height:10px";
      const piece = document.createElement("piece");
      piece.className = cle;
      wrap.append(piece);
      document.body.append(wrap);
      const fond = getComputedStyle(piece).backgroundImage;
      wrap.remove();
      const url = fond.match(/url\("?(.*?)"?\)$/)?.[1];
      if (!url) {
        rejeter(new Error("dessin de pièce introuvable"));
        return;
      }
      const img = new Image();
      img.onload = () => resoudre(img);
      img.onerror = () => rejeter(new Error("dessin de pièce illisible"));
      img.src = url;
    }));
  }
  return cacheImages.get(cle);
}

/**
 * fen : position ; orientation : "white" | "black" ; dernierCoup : "e2e4" ou null.
 * -> Promise<Blob> (image PNG carrée de `taille` pixels).
 */
export async function imagePosition(fen, { orientation = "white", dernierCoup = null, taille = 800 } = {}) {
  const cases = lirePlacement(fen.split(" ")[0]);
  if (!cases) throw new Error("position illisible");
  const marge = Math.round(taille * 0.035); // bande des coordonnées
  const c = (taille - 2 * marge) / 8;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = taille;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#312e2b";
  ctx.fillRect(0, 0, taille, taille);

  const blancsEnBas = orientation === "white";
  const position = (sq) => {
    const col = "abcdefgh".indexOf(sq[0]), rang = Number(sq[1]) - 1;
    return [marge + (blancsEnBas ? col : 7 - col) * c, marge + (blancsEnBas ? 7 - rang : rang) * c];
  };
  const surlignees = dernierCoup ? [dernierCoup.slice(0, 2), dernierCoup.slice(2, 4)] : [];
  for (let col = 0; col < 8; col++) {
    for (let rang = 0; rang < 8; rang++) {
      const sq = "abcdefgh"[col] + (rang + 1);
      const [x, y] = position(sq);
      ctx.fillStyle = (col + rang) % 2 === 0 ? FONCEE : CLAIRE; // a1 est une case foncée
      ctx.fillRect(x, y, c, c);
      if (surlignees.includes(sq)) {
        ctx.fillStyle = SURLIGNAGE;
        ctx.fillRect(x, y, c, c);
      }
    }
  }

  // Coordonnées dans la marge
  ctx.fillStyle = "#c9c6c1";
  ctx.font = `700 ${Math.round(marge * 0.62)}px Outfit, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 8; i++) {
    const colonne = blancsEnBas ? "abcdefgh"[i] : "hgfedcba"[i];
    const rangee = blancsEnBas ? 8 - i : i + 1;
    ctx.fillText(colonne, marge + (i + 0.5) * c, taille - marge / 2);
    ctx.fillText(String(rangee), marge / 2, marge + (i + 0.5) * c);
  }

  // Pièces
  const pieces = [...cases.entries()];
  const images = await Promise.all(pieces.map(([, lettre]) =>
    imagePiece(lettre === lettre.toUpperCase() ? "white" : "black", ROLES[lettre.toLowerCase()])));
  pieces.forEach(([sq], i) => {
    const [x, y] = position(sq);
    ctx.drawImage(images[i], x, y, c, c);
  });

  return new Promise((resoudre, rejeter) =>
    canvas.toBlob((blob) => (blob ? resoudre(blob) : rejeter(new Error("image impossible à créer"))), "image/png"));
}
