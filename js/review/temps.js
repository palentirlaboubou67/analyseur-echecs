// Temps passé sur chaque coup, calculé à partir des pendules [%clk] des PGN de chess.com et de la
// cadence (en-tête TimeControl, ex. "180+2" : 3 minutes + 2 secondes par coup).
// Temps passé = pendule avant le coup − pendule après le coup + incrément.
// Fonctions pures, testées dans tests/tests.js.

/** "180+2" -> {base: 180, increment: 2} ; null pour les parties par correspondance ("1/259200") ou sans cadence. */
export function lireCadence(controle) {
  const m = /^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec((controle ?? "").trim());
  return m ? { base: Number(m[1]), increment: Number(m[2] ?? 0) } : null;
}

/**
 * Temps passé (secondes, au dixième) sur chaque coup de la partie, ou null quand on ne peut pas le
 * savoir (pas de pendule, partie par correspondance, pendule manquante juste avant).
 */
export function tempsParCoup(partie) {
  const cadence = lireCadence(partie.entetes?.TimeControl);
  if (!cadence) return partie.coups.map(() => null);
  // Pendule de chaque camp avant son prochain coup (au début : le temps de base).
  const avant = { blancs: cadence.base, noirs: cadence.base };
  return partie.coups.map((coup) => {
    const precedent = avant[coup.couleur];
    avant[coup.couleur] = coup.pendule ?? null;
    if (precedent == null || coup.pendule == null) return null;
    const passe = precedent - coup.pendule + cadence.increment;
    return Math.max(0, Math.round(passe * 10) / 10);
  });
}

/** Moyenne, total et plus longue réflexion d'un camp : {moyenne, total, max, plyMax, n} ou null. */
export function bilanTemps(partie, temps, couleur) {
  let total = 0, n = 0, max = -1, plyMax = null;
  partie.coups.forEach((coup, i) => {
    if (coup.couleur !== couleur || temps[i] == null) return;
    total += temps[i];
    n += 1;
    if (temps[i] > max) [max, plyMax] = [temps[i], coup.ply];
  });
  return n ? { moyenne: Math.round((total / n) * 10) / 10, total: Math.round(total * 10) / 10, max, plyMax, n } : null;
}

/** 4.25 -> "4,3 s" ; 12 -> "12 s" ; 65 -> "1 min 05 s" ; 3720 -> "1 h 02 min". */
export function formaterDuree(secondes) {
  if (secondes == null || !Number.isFinite(secondes)) return "";
  if (secondes < 10) return `${(Math.round(secondes * 10) / 10).toLocaleString("fr-FR")} s`;
  const s = Math.round(secondes);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
}

// Une erreur jouée en moins de 3 secondes alors qu'il restait du temps : le conseil est utile.
export const COUP_RAPIDE = 3;
export const TEMPS_CONFORTABLE = 30;
