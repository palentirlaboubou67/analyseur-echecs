# Analyseur d'échecs — V2

Site web (PC et téléphone) pour progresser aux échecs, en français, pour un joueur d'environ 800 Elo.

**Nouveautés de la V2** (voir aussi `docs/fonctionnalites-chesscom.md`) :

- Interface façon site d'analyse : thème sombre, barre latérale, échiquier vert au centre, panneau à
  trois onglets à droite (sur téléphone, le panneau passe sous l'échiquier).
- **Revue** : phrase de résumé du coach, graphique, précision et **niveau estimé** (≈ Elo de la partie)
  de chaque joueur, compteurs par catégorie, puis **revue coup par coup** guidée par les **moments clés**
  (fin de l'ouverture, coups brillants et très bons, occasions manquées, erreurs, gaffes) — au choix pour
  un joueur ou les deux. Sur une erreur, **« Réessayer »** : on rejoue la position pour trouver mieux,
  le coach juge l'essai avec Stockfish.
- Nouvelle catégorie **« Très bon coup »** : le meilleur coup était le seul bon (le 2e choix de Stockfish
  faisait perdre au moins 15 % de chances), hors reprises et pièces simplement mises à l'abri.
- **Flèches du coach** dans la revue, avec légende : vert = meilleur coup à jouer à la place,
  orange = idée du coup (fourchette, clouage, découverte, prise gratuite, échec, mat),
  rouge = danger créé par une erreur (la réponse qui la punit, les pièces laissées en prise),
  bleu = réponse probable de l'adversaire. Réglage : coach + meilleur coup / coach / meilleur coup / aucune.
- **Analyse** : Stockfish en direct sur la position affichée (partie, variante ou ligne), 1 à 5 lignes,
  1 à 10 s par position, flèche du meilleur coup, **menaces** en flèches rouges.
- **Ouvertures** (explorateur, hors ligne) : nom de l'ouverture de la position (ou « sortie de la
  théorie » après la dernière ouverture reconnue), coups de théorie de la base Lichess avec l'ouverture
  où chacun mène, et **mes parties** : coups joués depuis cette position dans les parties chess.com
  importées, avec mes résultats (filtre par cadence), et la liste des parties passées par là (un clic
  ouvre la revue à cette position : route `#/partie/<id>@<demi-coup>`). Pas de statistiques de
  parties de maîtres : il n'existe pas de source libre utilisable sans compte ni jeton.
- **Exporter** (bouton ⤓ sous l'échiquier) : PGN de la partie à copier ou télécharger, avec au choix
  l'analyse (symboles !! ! ?! ? ??, évaluations `[%eval]`, meilleur coup), les pendules `[%clk]` et
  « Ma variante » entre parenthèses ; FEN de la position affichée ; image PNG de la position.
  Le PGN suit la norme (vérifié par chess.js) : il s'ouvre dans chess.com, Lichess, ChessBase…
- **Temps passé par coup** (parties chess.com avec pendules) : barres dans la liste des coups,
  « ⏱ Réflexion : … · il restait … » dans la bulle du coach, temps moyen et plus longue réflexion de
  chaque joueur dans le bilan. Une erreur jouée en moins de 3 s avec au moins 30 s à la pendule reçoit
  un conseil. Option pour masquer les temps (onglet Analyse › Réglages).
- **Voix du coach** (synthèse vocale du navigateur, voix françaises du système : hors ligne sous
  Windows avec Hortense, Julie ou Paul) : bouton 🔊 dans les bulles du coach (revue, Réessayer,
  bilan, entraînement) et lecture automatique au choix (désactivée par défaut), avec choix de la voix
  et de la vitesse. Les coups sont lus en français : « Nxd5+ » devient « cavalier prend d5, échec ».
- **Sons** (bouton en bas de la barre latérale, en haut à droite sur téléphone) : coup, prise, roque,
  échec, promotion, fin de partie, essai réussi, coup refusé à l'entraînement. Ils sont synthétisés
  par le navigateur (Web Audio) : aucun fichier son, rien à télécharger, marche hors ligne.
- **Charger** : PGN, **FEN** (position quelconque) ou « Nouvelle analyse » (échiquier libre), et parties chess.com.
- **Éditeur de position** (`#/editeur`, depuis Charger ou « Modifier cette position » dans Analyse) :
  pièces à glisser depuis la réserve ou à poser au clic, outil Effacer, trait, roques, prise en passant,
  FEN modifiable, position de départ / vider / retourner. Les positions impossibles (roi manquant,
  pion sur la 1re ou la 8e rangée, roi en échec du camp qui n'a pas le trait…) sont refusées avec
  une explication, avant d'arriver à Stockfish.

Fonctions reprises de la V1 :

- **Entraînement aux ouvertures** : tu choisis une ouverture (Partie italienne, Défense sicilienne,
  Caro-Kann, Système de Londres… ou n'importe laquelle des 3 865 lignes de la base Lichess).
  Le bot la joue **forcément** : tant que la ligne n'est pas atteinte, si tu joues un autre coup,
  il est refusé et le coach te montre le bon. Ensuite le bot continue avec la théorie, puis
  Stockfish prend le relais au niveau choisi.
  **Après chacun de tes coups, le coach te dit** si c'est un coup de théorie, un bon coup, une
  imprécision, une erreur ou une gaffe, quel était le meilleur coup (flèche verte) et **pourquoi**.
  Un bilan suit ta précision pendant la partie ; un bouton envoie la partie dans l'analyse complète.
- **Revoir ses parties chess.com** : ton pseudo suffit (API publique, pas de mot de passe).
  Analyse Stockfish coup par coup : barre d'évaluation, graphique, classification (brillant,
  meilleur, excellent, bon, livre, imprécision, erreur, occasion manquée, gaffe), précision de
  chaque joueur et explication en langage clair de chaque coup. On peut aussi coller un PGN.
  **Voir la ligne** (comme sur chess.com) : « Voir le mat en N », « Voir ce qu'il fallait jouer »,
  « Voir la suite » ou ▶ devant une ligne de Stockfish rejouent la ligne sur l'échiquier, coup par
  coup (◀ ▶, flèches du clavier, lecture automatique), avec une explication de chaque coup.
  **Jouer ses propres coups** : on déplace une pièce depuis n'importe quel coup de la partie (ou au
  milieu d'une ligne) ; ça crée « Ma variante » sans toucher à la partie. Stockfish évalue chaque
  position en direct et le coach juge chacun de tes coups (bien / pas bien, meilleur coup, pourquoi).

Tout tourne **dans le navigateur** : Stockfish 19 (WebAssembly), la base d'ouvertures et les
explications. Rien n'est envoyé ailleurs (seul l'import chess.com contacte api.chess.com).
Les parties et analyses sont gardées sur l'appareil (IndexedDB).

## Utilisation

- Ouvrir le site, puis sur téléphone : menu du navigateur → **« Ajouter à l'écran d'accueil »**
  (ou « Installer l'application » sur PC). Il s'ouvre alors comme une appli, même hors ligne
  (sauf l'import chess.com, qui a besoin d'internet).
- **Version PC hors ligne (Windows)** : `AnalyseurEchecs.exe` s'ouvre dans sa propre fenêtre et
  fonctionne sans internet (sauf l'import chess.com). Pour le construire et l'installer
  (raccourcis Bureau + menu Démarrer, sans droits administrateur) :
  `powershell -ExecutionPolicy Bypass -File outils\construire_exe.ps1 -Installer`
  (Python 3 requis ; PyInstaller est installé dans `.venv-exe` la première fois).
  Le .exe sert le site sur http://127.0.0.1:5331/ et l'ouvre dans Microsoft Edge en mode
  application, avec un profil à part (`%LOCALAPPDATA%\AnalyseurEchecs`) où restent les parties.
  Ses données sont séparées de celles du site en ligne.
- Pour développer : `python outils/serveur_local.py 5332` puis http://localhost:5332/ (sans cache).
  Tests : http://localhost:5332/tests/index.html

## Comment ça marche

| Dossier | Contenu |
|---|---|
| `js/moteur/` | Stockfish dans un Web Worker (file avec priorités), analyse d'une partie |
| `js/review/` | % de gain (formule Lichess), précision, classification, coups de livre, bilan (niveau estimé, moments clés, résumé) |
| `js/vue-analyse.js` | onglet Revue : bilan, revue coup par coup, moments clés, Réessayer |
| `js/vue-moteur.js` | onglet Analyse : Stockfish en direct, menaces |
| `js/vue-editeur.js`, `js/editeur/` | éditeur de position ; construction et vérification de la FEN |
| `js/vue-explorateur.js`, `js/ouvertures/explorateur.js` | onglet Ouvertures : théorie et statistiques de mes parties |
| `js/vue-export.js`, `js/export/` | fenêtre Exporter : écriture du PGN, image PNG de la position |
| `js/sons.js` | sons synthétisés (Web Audio), réglage activé / coupé |
| `js/voix.js`, `js/vue-voix.js` | voix du coach (Web Speech) : coups lus en français, réglages |
| `js/explication/` | faits vérifiables (pièces en prise, fourchettes, clouages, bilan matériel) et phrases |
| `js/ouvertures/` | base d'ouvertures, logique de l'entraînement (ouverture forcée, bot, coach) |
| `js/importation/` | lecture PGN, API chess.com |
| `moteur/` | Stockfish 19 « lite single-threaded » (WebAssembly, ~1,8 Mo) |
| `ressources/` | base d'ouvertures Lichess (TSV d'origine + JSON pré-calculé) |
| `vendor/` | chess.js 1.4.0 et chessground 9.2.1, copiés pour marcher hors ligne |
| `tests/` | tests de la logique : ouvrir `tests/index.html` dans un navigateur |

**Les explications n'utilisent pas d'IA.** Chaque phrase est construite à partir de faits lus sur
l'échiquier ou d'une ligne calculée par Stockfish ; un gain de matériel n'est annoncé que si
l'évaluation du moteur le confirme. Sans raison concrète établie, la phrase reste prudente
(« Stockfish recommandait… ») plutôt que d'inventer.

**Niveaux du bot** : même au plus bas, Stockfish brut est bien trop fort pour un joueur de 800 Elo.
Il est donc affaibli : il envisage plusieurs coups et en tire un au sort, d'autant plus souvent
que le coup est bon (`NIVEAUX` dans `js/ouvertures/bot.js`).

La base d'ouvertures se reconstruit avec `python outils/construire_ouvertures.py` (python-chess requis)
si les fichiers de `ressources/ouvertures-tsv/` changent.

## Licences

- Ce projet est distribué sous licence **GPL-3.0** (fichier `LICENSE`), comme Stockfish et chessground qu'il embarque.
- [Stockfish](https://github.com/official-stockfish/Stockfish) (GPL-3.0), version WebAssembly
  [stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.1 — sources sur ces dépôts.
- [chessground](https://github.com/lichess-org/chessground) 9.2.1 (GPL-3.0),
  [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 (BSD-2-Clause).
- Base d'ouvertures [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
- Police [Outfit](https://github.com/Outfitio/Outfit-Fonts) (SIL Open Font License 1.1, `polices/OFL.txt`).
