# Fonctionnalités d'analyse de chess.com — comparaison avec la V2

Relevé fait le 2026-12-01 sur https://www.chess.com/analysis (sans compte) et dans l'aide publique
de chess.com (support.chess.com, rubrique « Analysis & Game Review »).
But : savoir quoi reproduire dans **notre** analyseur, qui tourne tout seul, sans passer par chess.com.

Légende : ✅ déjà dans la V2 · 🟡 en partie · ❌ manque

## 1. Échiquier d'analyse (page /analysis, gratuit)

| Fonction chess.com | V2 | Remarques |
|---|---|---|
| Charger une partie : coller un **PGN**, une **FEN** ou un lien | 🟡 | PGN oui ; FEN seule et lien non |
| **Set Up Position** : éditeur de position (poser les pièces à la main) | ❌ | utile pour étudier une position vue ailleurs |
| **New Analysis** : échiquier vide pour jouer librement | 🟡 | « Ma variante » existe, mais seulement à partir d'une partie |
| Barre d'évaluation à gauche | ✅ | |
| **Lignes du moteur en direct** (1 à 5 lignes, avec profondeur affichée) | 🟡 | 3 lignes calculées ; pas de choix du nombre ni de la profondeur affichée |
| Choix du moteur : Stockfish 19 complet (95 Mo) ou Lite (1,6 Mo), moteur « humain » (Torch) | 🟡 | Stockfish 19 Lite seulement (bon choix pour le téléphone) |
| Temps maximum par position (3 s → illimité), nombre de fils (threads) | 🟡 | 3 réglages fixes : Rapide / Normale / Profonde |
| Interrupteurs : barre d'éval, lignes moteur, **flèche du meilleur coup** | 🟡 | option « Montrer le meilleur coup à jouer » ; pas d'interrupteur barre/lignes |
| **Afficher les menaces** (Show Threats) : ce que l'adversaire menace | ❌ | très utile à 800 Elo ; on a déjà `piecesEnPrise` dans `js/explication/faits.js` |
| Montrer les coups légaux, surligner le dernier coup | ✅ | via chessground |
| Retourner l'échiquier | ✅ | touche F |
| **Raccourcis clavier** (Maj+D affiche la liste) | 🟡 | flèches / Origine / Fin / F existent ; pas de liste affichée |
| Liste des coups avec **variantes** (arbre) | 🟡 | une seule variante « Ma variante » à la fois |
| Navigation ⏮ ◀ ▶ ⏭ | ✅ | |
| **Explorer** : coups joués par les maîtres / la base, avec stats | ❌ | possible hors ligne avec la base ECO (noms) ; les stats demandent une base de parties |
| Menu : Practice vs Computer (finir la position contre le bot) | 🟡 | l'entraînement existe, mais pas « continuer contre le bot depuis cette position » |
| **Sauvegarder l'analyse**, liste des analyses sauvegardées | 🟡 | les parties restent dans IndexedDB ; pas de liste « mes analyses » |
| Partager / exporter (PGN, image, lien) | ❌ | copier le PGN serait simple |
| Habillage : ~40 jeux de pièces, ~30 échiquiers, sons, coordonnées dedans/dehors, notation figurine, vitesse d'animation | 🟡 | un seul thème (le nôtre) + mode sombre ; pas de sons |

## 2. Game Review (le bilan de partie — payant au-delà d'un essai sur chess.com)

| Fonction chess.com | V2 | Remarques |
|---|---|---|
| **Graphique d'évaluation** cliquable | ✅ | |
| Phrase de résumé de la partie par le coach | ❌ | ex. : « partie serrée, les Noirs ont craqué à la fin » — faisable à partir du graphique |
| **Précision** de 0 à 100 par joueur | ✅ | formule Lichess |
| **Elo de la partie** (« tu as joué comme un joueur à 1 050 ») | ❌ | estimation à partir de la précision et de la perte moyenne ; à calibrer |
| Classification : Brillant, **Très bon coup** (Great : coup qui change le cours de la partie), Meilleur, Excellent, Bon, Livre, Imprécision, Erreur, Occasion manquée, Gaffe | 🟡 | tout sauf « Très bon coup » (`js/review/classification.js`) |
| Icônes de classification **sur l'échiquier** | ✅ | badge sur la case |
| Compteurs par catégorie pour chaque joueur | ✅ | « Bilan des coups » |
| **Moments clés** : bouton « Suivant » qui saute aux coups décisifs (souvent le dernier coup de livre en premier) | ❌ | priorité : c'est le cœur de la revue |
| Fiche de l'**ouverture jouée** : nom, nombre de fois jouée, résultats | 🟡 | le nom est connu (base ECO) ; pas de stats sur ses propres parties |
| **Réessayer** (Retry) : rejouer la position pour trouver le meilleur coup, avec avis du coach si raté | ❌ | très pédagogique ; on a déjà le coach qui juge un coup |
| Boutons « Montrer la fourchette / la pièce perdue / le mat / l'idée » | 🟡 | « Voir le mat en N », « Voir ce qu'il fallait jouer », « Voir la suite » |
| Lecture automatique des lignes, délai réglable (1 à 10 s) | 🟡 | lecture auto existe ; délai pas réglable |
| **Flèches de couleur** du coach : vert = meilleur coup, rouge = menace/danger, orange = idée principale, bleu = plan de l'adversaire | 🟡 | vert et bleu utilisés ; pas de rouge (menaces) ni d'orange (idée) |
| Cases surlignées avec les mêmes couleurs | ❌ | |
| Choisir pour quel camp surligner les moments clés (moi / l'adversaire / les deux) | ❌ | |
| Coach qui **lit l'explication à voix haute** | ❌ | possible gratuitement avec la synthèse vocale du navigateur (speechSynthesis, voix française) |
| Temps passé sur chaque coup (parties chronométrées) | ❌ | les PGN chess.com contiennent `[%clk]` : on peut le calculer |
| **Compétences** (Skills) : points gagnés quand un coup montre une bonne habitude | ❌ | idée de motivation, plus tard |
| Recommandation de cours selon les erreurs | ❌ | pourrait renvoyer vers l'entraînement d'ouverture correspondant |

## 3. Ce que la V2 a et que chess.com n'a pas (gratuitement)

- Explications en français de **chaque** coup, à niveau 800 Elo, sans limite quotidienne.
- Entraînement d'ouverture où le bot joue **forcément** la ligne choisie, avec coach à chaque coup.
- Tout fonctionne **hors ligne** (sauf l'import du pseudo chess.com) et sans compte.

## 4. Fait dans le premier lot de la V2 (2026-12-01)

- Nouvelle interface : barre latérale, échiquier au centre, panneau à onglets Revue / Analyse / Charger.
- Revue : phrase de résumé, niveau estimé (≈ Elo de la partie, relatif à l'Elo du joueur s'il est connu),
  moments clés (pour un joueur ou les deux), revue coup par coup, **Réessayer** sur chaque erreur.
- Catégorie **Très bon coup**.
- Analyse en direct : 1 à 5 lignes, temps réglable, profondeur affichée, flèche du meilleur coup, **menaces**.
- Chargement d'une **FEN** et échiquier d'analyse libre.

Deuxième lot : **éditeur de position** (réserve de pièces, trait, roques, prise en passant, FEN,
positions impossibles refusées).

Troisième lot : **flèches du coach** en 4 couleurs (vert, orange, rouge, bleu) avec légende et réglage.

Quatrième lot : **explorateur d'ouvertures** (onglet Ouvertures) : théorie de la base Lichess et
statistiques de mes parties chess.com importées. Les statistiques de parties de maîtres ne sont pas
reprises : l'explorateur de Lichess demande désormais un jeton, et il n'y a pas d'autre source libre.

Cinquième lot : **export** (PGN annoté avec variante, FEN, image PNG). Le partage par lien n'est
pas repris : il faudrait un serveur, et l'application n'en a pas.

Sixième lot : **sons** synthétisés (coup, prise, roque, échec, promotion, fin, essai réussi, refus),
avec un bouton pour les couper. Pas de thèmes sonores multiples.

Septième lot : **temps passé par coup** (liste des coups, bulle du coach, bilan, conseil sur les
erreurs jouées trop vite).

Huitième lot : **lecture à voix haute du coach** (synthèse vocale du navigateur, coups lus en
français, lecture automatique au choix).

Toute la liste de départ est faite. Restent hors de portée sans serveur ni compte : statistiques de
parties de maîtres dans l'explorateur, partage par lien, analyse « dans le nuage ».

## 5. Priorités proposées au départ

Pour un joueur d'environ 800 Elo, du plus utile au moins utile :

1. **Moments clés + Réessayer** : un bouton « Suivant » qui saute aux coups décisifs, et à chaque
   erreur la possibilité de rejouer la position pour trouver le bon coup.
2. **Afficher les menaces** (flèches rouges) : ce que l'adversaire menace, dans l'analyse et l'entraînement.
3. **Elo de la partie** + phrase de résumé en haut de la revue.
4. **Catégorie « Très bon coup »** (le seul coup qui garde l'avantage ou renverse la partie).
5. **Éditeur de position / chargement FEN** et échiquier d'analyse libre.
6. Réglages du moteur : nombre de lignes (1 à 5), temps max, profondeur affichée.
7. Confort : sons, liste des raccourcis, export PGN, temps passé par coup, lecture à voix haute.
