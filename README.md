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

- **Choisissez votre nation** (8 équipes), votre **défi** et votre
  **difficulté** (Normal / 🔥 Difficile), puis **JOUER**. Huit défis :
  - ⚔️ **Duel** — 8 manches contre 2 rivaux, le plus précis reste debout ;
  - 👥 **Duel à 2** — deux joueurs sur le même écran + une IA ;
  - 🏆 **Tournoi** — quart, demie, finale : 3 duels de 5 manches contre
    6 nations distinctes, IA de plus en plus précise, gardien assuré en
    finale ;
  - ⛳ **Parcours 3 trous** / 🏙️ **Parcours 9 trous** — golf urbain généré
    procéduralement, contre deux rivales ;
  - 📅 **Parcours du jour** — 3 trous identiques pour le monde entier
    (graine = date UTC, vent compris), un nouveau défi chaque jour, avec
    **série de jours consécutifs** et **partage en grille d'émojis** façon
    casse-tête quotidien ;
  - 🎯 **Défis** — 20 tirs d'exception étoilés (1ᵉʳ tir = ⭐⭐⭐) : vent,
    gardien, lucarne imposée, câbles, drones, grue… ;
  - ⚡ **Survie** — un tir, un but, on continue : la cage recule, le vent
    forcit, gardien puis obstacles s'invitent — le premier raté met fin à
    la série (record local + partage).
- **Tir brossé** : glissez en arc de cercle pour donner de l'effet au ballon
  et contourner gardien et obstacles — la courbe apparaît dans l'aperçu.
- Dès les manches tardives du Duel, des **obstacles aériens** (câbles,
  drones, grue) s'invitent entre les toits ; au Parcours, les trous difficiles
  en sont semés (déterministes pour le Parcours du jour) et certains toits
  sont spéciaux : **héliport bonus** (−1 coup au centre du H), **bâche
  élastique** qui relance le ballon, **colonnes d'air ascendant**.
- **🏅 Palmarès** sur l'écran titre : statistiques, calendrier du Parcours du
  jour et 16 succès à débloquer.
- Au premier lancement, un **tutoriel** de trois pictos explique l'essentiel ;
  en jeu, **⏸ met en pause** (reprendre ou quitter) et **⚙️ sur l'écran
  titre** règle volume, vibrations, **musique d'ambiance** et **langue
  (français / anglais)** — persistés sur l'appareil.
- **Glissez vers le bas** pour régler la puissance, **latéralement** pour la
  direction (une trajectoire en pointillés vous guide), **relâchez** pour tirer.
- Chaque manche, les trois tireurs frappent : **but = +1 point**,
  **tir raté = une planche brisée**. Trois planches brisées → la plateforme
  cède et le tireur bascule dans le vide.
- Dès la manche 2, **le vent se lève** (affiché et audible, invisible dans la
  prévisualisation : à vous de compenser) et le but **s'éloigne** à chaque
  manche ; la nuit tombe au fil de la partie.
- **Les lucarnes valent double** (coins dorés de la cage) et un **gardien**
  monte sur le toit dans les dernières manches.
- Au Parcours : deux clubs (🎯 tendu / 🌙 cloche), jauge de puissance avec
  repère du but, marqueur d'atterrissage au bout de la trajectoire.
- 8 manches ; meilleur score gagnant, mort subite en cas d'égalité.
- **Records locaux** et bouton de partage sur l'écran de fin ; le jeu est une
  **PWA** : installable sur l'écran d'accueil et jouable hors-ligne.

## 🗂 Structure

| Fichier | Rôle |
|---|---|
| `index.html` / `style.css` | page, HUD, écrans (DOM par-dessus le canvas) |
| `src/main.js` | bootstrap, boucle de rendu, entrées |
| `src/world.js` | ciel, ville, toits, cage, lumière |
| `src/players.js` | tireurs low-poly, planches, animations |
| `src/game.js` | machine à états (Duel, Tournoi, Parcours), balistique, IA, score, caméra |
| `src/course.js` | générateur procédural de parcours (graine, Parcours du jour) |
| `src/obstacles.js` | câbles, drones, grues, colonnes d'air (visuels + colliders) |
| `src/challenges.js` | les 20 Défis (données) |
| `src/i18n.js` | localisation français / anglais |
| `src/icons.js` | icônes SVG maison (cartes de mode, boutons) |
| `src/fx.js` | traînées comète, débris, confettis |
| `src/audio.js` | sons synthétisés (WebAudio), volume/vibrations réglables |
| `src/ui.js` | liaison DOM (HUD, écrans, messages) |
| `src/records.js` | records locaux et préférences (localStorage) |
| `src/assets.js` | textures générées en canvas (drapeaux, fenêtres…) |
| `vendor/three.module.min.js` | Three.js r170 vendorisé |

L'équilibrage (précision de l'IA, fenêtres de tir, vent) a été calibré par
simulation numérique — détails dans [GAME_DESIGN.md](GAME_DESIGN.md), §4.

## 🧭 Feuille de route

- **v0 — prototype jouable** ✅
- **v1 — la grande passe** ✅ : lucarnes ×2, gardien, jour/nuit, clubs,
  duel à 2, difficultés, records + partage, PWA, ralenti de but
- **v2 — parcours infinis & tournoi** ✅ : générateur procédural, Parcours
  9 trous, Parcours du jour, mode Tournoi, pause, réglages, tutoriel
- **v3 — l'arsenal** ✅ *(vous êtes ici)* : tir brossé, obstacles aériens,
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
- **v4 — le spectacle** ✅ *(vous êtes ici)* : **replay cinéma** des beaux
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
- **v5 — idées** : duel à 2 en ligne, classement mondial du Parcours du
  jour, nouveaux décors de ville

## 📱 Applications iOS et Android

Les apps embarquent le jeu avec [Capacitor](https://capacitorjs.com) (`org.noqe.skysoccer`).

```bash
npm install
npm run sync   # assemble dist/ et met à jour ios/ et android/
```

Android : `cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew bundleRelease`
(signature lue dans `android/keystore.properties`, jamais versionné).
iPhone : ouvrir `ios/App/App.xcodeproj`. Visuels des fiches dans `store/`.
