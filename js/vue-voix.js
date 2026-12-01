// Réglages de la voix du coach (revue et entraînement) : lecture automatique, choix de la voix,
// vitesse. Tous les blocs [data-reglages-voix] de la page restent synchronisés.

import { arreterVoix, lire, preferencesVoix, reglerVoix, voixDisponible, voixFrancaises } from "./voix.js";

const blocs = [...document.querySelectorAll("[data-reglages-voix]")];

function synchroniser() {
  const prefs = preferencesVoix();
  const voix = voixFrancaises();
  for (const bloc of blocs) {
    bloc.hidden = !voixDisponible();
    bloc.querySelector("[data-voix-auto]").checked = prefs.auto;
    const choix = bloc.querySelector("[data-voix-choix]");
    if (choix) {
      choix.replaceChildren(...voix.map((v) => new Option(v.name.replace(/^Microsoft\s+/, "").replace(/\s+-\s+.*$/, ""), v.name)));
      choix.hidden = !voix.length;
      if (voix.some((v) => v.name === prefs.voix)) choix.value = prefs.voix;
    }
    const vitesse = bloc.querySelector("[data-voix-vitesse]");
    if (vitesse) vitesse.value = prefs.vitesse;
    const absente = bloc.querySelector(".voix-absente");
    if (absente) absente.hidden = voix.length > 0;
  }
}

for (const bloc of blocs) {
  bloc.querySelector("[data-voix-auto]").addEventListener("change", (e) => {
    reglerVoix({ auto: e.target.checked });
    if (!e.target.checked) arreterVoix();
  });
  bloc.querySelector("[data-voix-choix]")?.addEventListener("change", (e) => {
    reglerVoix({ voix: e.target.value });
    lire("Bonjour, je suis ton coach.", "essai-voix"); // pour entendre la voix choisie
  });
  bloc.querySelector("[data-voix-vitesse]")?.addEventListener("change", (e) => {
    reglerVoix({ vitesse: e.target.value });
    lire("Voici la nouvelle vitesse de lecture.", "essai-voix");
  });
}

document.addEventListener("voix-reglages", synchroniser);
// On se tait quand on change de page.
window.addEventListener("hashchange", () => arreterVoix());
synchroniser();
