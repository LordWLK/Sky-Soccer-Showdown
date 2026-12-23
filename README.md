# Sky Soccer Showdown ⚽🏙️

Duel de frappes de précision au sommet des gratte-ciel : trois nations, un toit,
un but de l'autre côté du vide — le plus précis reste debout.

Jeu web 3D (Three.js), jouable à la souris ou au doigt, inspiré d'une publicité
jouable de *Top Eleven*. Le concept complet est décrit dans
[GAME_DESIGN.md](GAME_DESIGN.md).

## ▶️ Jouer

**En ligne (mobile et bureau)** : <https://lordwlk.github.io/Sky-Soccer-Showdown/>
— déployé automatiquement par GitHub Actions à chaque push.

**En local** : le jeu est 100 % statique (aucun build, Three.js embarqué dans
`vendor/`) : il suffit de servir le dossier et d'ouvrir la page.

```bash
# au choix :
python3 -m http.server 8000   # puis ouvrir http://localhost:8000
# ou
npx serve .                   # puis ouvrir le port affiché (3000 par défaut)
```

Fonctionne aussi hors-ligne.

## 🎮 Règles & contrôles

- **Glissez vers le bas** pour régler la puissance, **latéralement** pour la
  direction (un trait de lumière montre où le ballon arrivera), **relâchez**
  pour tirer. La première visée est guidée ; ensuite, des conseils arrivent au
  moment utile, deux ou trois fois chacun, puis se taisent.
- **Tir brossé** : glissez en arc de cercle pour donner de l'effet au ballon
  et contourner gardien et obstacles.
- **Huit modes**, huit nations, deux difficultés. En Normal, les rivaux du Duel
  se calent sur vos derniers résultats ; en Difficile, ils ne font pas de
  cadeau.
  - **Duel** — huit manches contre deux rivaux, le plus précis reste debout ;
  - **Tournoi** — quart, demie, finale : trois duels de cinq manches contre six
    nations distinctes, de plus en plus précises, gardien assuré en finale ;
  - **Parcours du jour** — trois trous identiques pour le monde entier (graine =
    date UTC, vent compris), série de jours consécutifs et partage en grille
    d'émojis ;
  - **Survie** — un tir, un but, on continue : la cage recule, le vent forcit,
    gardien puis obstacles s'invitent, le premier raté arrête la série ;
  - **Défis** — vingt tirs d'exception étoilés (trois étoiles au premier tir) ;
  - **Parcours 3 trous** et **9 trous** — golf urbain généré, contre deux
    rivales ;
  - **Duel à deux** — sur le même écran, contre une IA.
- En Duel, **but = +1 point**, **lucarne = +2**, **tir raté = une planche
  brisée**. Trois planches brisées et le tireur bascule dans le vide. Meilleur
  score au bout des manches, mort subite en cas d'égalité.
- Dès la manche 2, **le vent se lève** (affiché et audible, jamais compté dans
  l'aperçu : à vous de compenser) et le but **s'éloigne** ; un **gardien**, puis
  des **obstacles** (guirlande, drone, grue) s'invitent, et la nuit tombe.
- Au Parcours, deux frappes : **tendue** ou en **cloche**. Certains toits sont
  spéciaux : **héliport** (−1 coup au centre du H), **bâche bleue** qui propulse
  au toit suivant, **colonnes d'air ascendant**. Un ballon arrêté sur le toit de
  la cage se rejoue au **point de penalty**.
- **Niveaux et vestiaire** : chaque partie rapporte de l'expérience, qui ouvre
  ballons et traînées. Tout se gagne en jouant, rien ne s'achète, et rien ne
  change la physique.
- **Palmarès** (statistiques, calendrier du Parcours du jour, 16 succès),
  **réglages** (volume, musique, vibrations, graphismes, français / anglais) :
  tout est gardé sur l'appareil. Le jeu est une **PWA**, installable et jouable
  hors ligne.

## 🗂 Structure

| Fichier | Rôle |
|---|---|
| `index.html` / `style.css` | page, HUD, écrans (DOM par-dessus le canvas) |
| `src/main.js` | démarrage, boucle, entrées |
| `src/game.js` | machine à états de tous les modes, balistique, IA, score |
| `src/course.js`, `src/challenges.js` | parcours générés (graine) et les 20 Défis |
| `src/render.js` | haute dynamique, halo lumineux, étalonnage, résolution adaptative |
| `src/ambiance.js`, `src/sky.js`, `src/city.js` | heure du jour et météo, ciel, ville |
| `src/world.js`, `src/stadium.js` | assemblage du décor, pièces du stade |
| `src/figure.js`, `src/players.js`, `src/nations.js` | personnages : modèle, animation, équipes |
| `src/camera.js`, `src/aim.js`, `src/fx.js` | plans de caméra, aperçu de tir, effets |
| `src/obstacles.js`, `src/balls.js` | guirlandes, drones, grues ; les douze ballons |
| `src/audio.js`, `src/synth.js` | mixage et musique ; fabrique des sons (aucun fichier audio) |
| `src/ui.js`, `src/icons.js`, `src/i18n.js` | interface, icônes au trait, français / anglais |
| `src/meta.js`, `src/records.js` | niveaux et vestiaire ; records et préférences (localStorage) |
| `src/assets.js`, `src/geometry.js` | textures peintes au chargement, fusion de géométries |
| `src/native.js` | passerelle vers les applications iOS et Android |
| `vendor/` | Three.js r170 et la police Fredoka |

### Essais

Avec [Playwright](https://playwright.dev) installé :

```bash
node tests/langue.mjs       # tous les textes ont leur traduction
node tests/sons.mjs         # tous les sons se calculent et sont bien branchés
node tests/hors-ligne.mjs   # le jeu s'ouvre et se joue sans réseau
node tests/app.mjs          # le jeu se comporte bien dans les apps iPhone et Android
```

`tests/banc.mjs` ouvre le jeu au format voulu et fait avancer le temps à la
demande (`?banc`) : c'est lui qui sert à jouer des parties entières et à prendre
des captures.

L'équilibrage (précision de l'IA, fenêtres de tir, vent) a été calibré par
simulation numérique — détails dans [GAME_DESIGN.md](GAME_DESIGN.md), §4.

## 🧭 Feuille de route

- **v0 — prototype jouable** ✅
- **v1 — la grande passe** ✅ : lucarnes ×2, gardien, jour/nuit, clubs,
  duel à 2, difficultés, records + partage, PWA, ralenti de but
- **v2 — parcours infinis & tournoi** ✅ : générateur procédural, Parcours
  9 trous, Parcours du jour, mode Tournoi, pause, réglages, tutoriel
- **v3 — l'arsenal** ✅ : tir brossé, obstacles aériens,
  toits spéciaux, mode Défis (20 niveaux étoilés), série du jour + partage
  emoji, statistiques & succès, musique d'ambiance, version anglaise, et
  une direction artistique rehaussée (rendu ACES, ciel étoilé et lune,
  néons, projecteurs, personnages expressifs), couronnée d'une **mise en
  scène cinéma** : caméra vivante (travelling d'intro, secousse et coup de
  zoom à la frappe), poteaux et barre sonores, filet qui se gonfle, flash
  d'écran et pluie de confettis sur les buts, stade habillé (panneaux
  publicitaires, drapeaux de corner dans le vent, lignes luminescentes la
  nuit), poussières dorées du crépuscule et feuilles portées par le vent,
  ville étagée dans la brume, ballon cousu qui roule dans l'axe de sa
  trajectoire, **transitions iris** à l'ancienne entre les scènes (lancement,
  trou suivant, retour au menu), et **podium de champion en 3D** au bout du
  Tournoi ; enfin des **personnages refondus** en héros d'arcade : vraie
  silhouette (cou, buste en V, mains, mollets), gabarit et coiffure par
  nation, frappe avec pivot du buste et follow-through, corps penché du côté
  visé, regard qui suit le ballon, visages à humeurs, **célébration
  signature par nation** (glissade, saut-pirouette, déhanché…), rivaux qui
  réagissent, gardien qui s'échauffe, ombre de contact sous chaque joueur
- **v4 — le spectacle** ✅ : **replay cinéma** des beaux
  buts (lucarne, gros brossé, frappe lointaine — revu au ralenti de
  derrière la cage, un toucher pour passer), **présentation d'avant-match**
  (la caméra passe face au trio, votre joueur fait sa célébration
  signature), **ambiance sonore de stade** (rumeur de foule qui suit la
  tension, « ohhh » déçu sur poteau et parade), **météo d'ambiance**
  (pluie, neige ou brume — tirée au sort en Duel, seedée au Parcours :
  le même ciel pour tous au Parcours du jour, aucun effet sur la
  physique), **mode Survie** (un tir, un but, on continue — la cage
  recule, le vent forcit, gardien et obstacles arrivent, record local et
  partage), **punchlines de commentaire** contextuelles et **stats de fin
  de match** (précision, lucarnes, plus longue frappe)
- **v5 — la refonte** ✅ *(vous êtes ici)* : nouvelle image (coucher de soleil du
  logo, halo lumineux, ville calculée au pixel, tribune pleine), personnages
  remodelés, caméra pensée pour le téléphone tenu droit, interface réécrite,
  **niveaux et vestiaire**, visée guidée et conseils au bon moment, sons et
  musique refaits, Parcours assaini (bâche-tremplin, penalty), rivaux qui
  s'adaptent en Normal
- **v6 — idées** : duel à 2 en ligne, nouveaux décors de ville

## 📱 Applications iOS et Android

Les apps embarquent le jeu avec [Capacitor](https://capacitorjs.com) (`org.noqe.skysoccer`),
pour iPhone (iOS 15 et suivants) et Android (7.0 et suivants). Version en préparation : **1.1**.

```bash
npm install
npm run sync   # assemble dist/ et met à jour ios/ et android/
```

Android : `cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew bundleRelease`
(signature lue dans `android/keystore.properties`, jamais versionné).
iPhone : ouvrir `ios/App/App.xcodeproj`.

`store/` contient les images des deux fiches (français, anglais) et le pas à pas
de la mise en ligne, textes compris : [store/version-1.1.md](store/version-1.1.md).
