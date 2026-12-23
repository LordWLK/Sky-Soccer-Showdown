# Sky Soccer Showdown — Document de game design

> Duel de frappes de précision au sommet des gratte-ciel.
> Concept inspiré d'une publicité jouable de *Top Eleven* (voir « Référence visuelle » en fin de document).

## 1. Vision

- **Genre** : arcade / adresse (hyper-casual), matchs courts de 2 à 4 minutes.
- **Plateforme cible** : navigateur web (souris **et** tactile), sans installation.
- **Sensation recherchée** : le vertige du tir au-dessus du vide + la satisfaction
  de la trajectoire parfaite qui finit en pleine lucarne.
- **Une phrase** : *« Trois nations, un toit, un but de l'autre côté du vide :
  le plus précis reste debout. »*

## 2. Boucle de jeu

```
Choisir sa nation → Viser (glisser) → Tirer (relâcher)
     ↑                                        ↓
Manche suivante  ←  Résolution (buts, planches cassées, éliminations)
(le but s'éloigne, le vent se lève)
```

Une partie = une succession de **manches**. À chaque manche, les trois tireurs
(vous + deux IA) frappent leur ballon vers la cage posée sur le toit d'en face.

**Huit nations jouables** (le trio de la pub — Allemagne, Italie, Espagne —
plus France, Brésil, Angleterre, Argentine et Portugal, chacune avec drapeau,
maillot, coiffure et couleur de comète). Vous êtes toujours **au centre du
trio**, caméra exactement derrière vous ; vos deux adversaires sont **tirés au
sort** parmi les autres nations à chaque partie.

- **But marqué** : +1 point.
- **Tir raté** (dans le vide, sur la façade, à côté de la cage) : une planche de
  votre plateforme se brise.
- **3 planches brisées** : la plateforme cède, le tireur bascule dans le vide —
  **éliminé**.

### Fin de partie

- Vous êtes éliminé → **défaite** (le score final des IA est affiché).
- Les deux IA sont éliminées → **victoire immédiate**.
- Au bout de **8 manches** : le meilleur score gagne. En cas d'égalité en tête,
  **mort subite** : manches supplémentaires jusqu'à ce qu'un tireur se détache.

## 3. Contrôles

| Action | Souris | Tactile |
|---|---|---|
| Viser | cliquer-glisser (fronde : tirer vers le bas/l'arrière) | glisser le doigt |
| Régler la puissance | longueur du glisser | idem |
| Ajuster à gauche/droite | glisser latéralement (sens fronde, inversé) | idem |
| Tirer | relâcher | lever le doigt |

- Pendant la visée, un **trait de lumière** montre la trajectoire jusqu'à une
  mire posée au point d'impact (sans le vent : le compenser, c'est le skill ;
  des chevrons rappellent de quel côté il pousse). Une **jauge** sur le bord
  gauche porte une capsule dorée : la puissance exacte du centre de la cage. En
  y entrant, un cran sous le doigt et un tic de verre ; la mire passe à l'or.
- **Apprendre en jouant** : pas d'écran de tutoriel. La première visée est
  guidée pas à pas (« plus bas », « remontez un peu », « relâchez ! »), puis un
  conseil arrive quand la situation s'y prête (vent, gardien, bâche, guirlande),
  deux ou trois fois au plus.
- L'élévation du tir est fixe (~40°, frappe tendue) : on ne règle que puissance
  et direction, pour rester lisible sur mobile. Le glisser est **linéaire en
  distance** (la portée croît en v², donc v ∝ √glisser : tirer 2× plus loin =
  glisser 2× plus long). La puissance est **lissée** (filtre les tremblements)
  et une **aide à la visée discrète** rentre les tirs qui frôlent la cage à
  ~30 cm près — le tir balistique est si sensible à la puissance qu'un jeu
  sans aide serait injouable (validé par simulation).

## 4. Systèmes de jeu

### 4.1 Balistique

- Gravité arcade (`g ≈ 18 m/s²`) pour des cloches lisibles et des vols de ~2 s.
- Le ballon laisse une **traînée comète** aux couleurs de la nation
  (Allemagne : or, Italie : cyan, Espagne : rose — comme dans la pub).

### 4.2 La cible

- Une cage (4,4 m × 2,0 m) sur un mini-terrain vert, au sommet de la tour d'en face.
- Détection : le ballon franchit la ligne entre les poteaux, sous la barre → **BUT**.
- Filet qui absorbe le ballon, confettis, gros « BUT ! » à l'écran.
- Toucher le toit adverse sans marquer, la façade, ou tomber dans le vide → raté.

### 4.3 Progression de la difficulté (par manche)

| Manche | Distance du but | Vent |
|---|---|---|
| 1 | proche (~30 m) | aucun |
| 2–3 | moyenne (~34–38 m) | léger |
| 4–5 | lointaine (~42–46 m) | modéré |
| 6–8+ | très lointaine (~50–58 m) | fort, variable |

- Le **vent** est latéral, affiché dans le HUD (direction + force), tiré au sort à
  chaque manche. Il dévie le ballon en vol mais n'apparaît pas dans la prévisualisation.
- La tour cible **s'éloigne** entre les manches (animation de translation).

### 4.4 Les adversaires IA

- Chaque IA **exécute parfaitement** mais **vise un point dispersé** autour de la
  bouche de la cage (dispersion gaussienne en mètres) : c'est le seul modèle qui
  permette de régler son taux de réussite indépendamment de la distance
  (une erreur sur la *puissance* donnerait des mètres d'écart, cf. simulation).
- L'IA compense partiellement le vent (elle « lit » 55–95 % de sa force).
- Sa précision **s'améliore au fil des manches** : la fin de partie met la
  pression.
- **En Normal, les rivaux se calent sur vos résultats** (`rivalSpread`) : leur
  dispersion suit votre forme, une moyenne où les derniers duels pèsent plus que
  les anciens, et les quatre premiers duels servent d'échauffement. Simulé sur
  8 000 joueurs types : un débutant gagne environ 3 duels sur 10, un joueur
  moyen un sur deux, un bon joueur deux sur trois. Avant ce réglage : 1 sur 12
  pour le débutant. En **Difficile**, la dispersion est fixe et serrée.
- Les trois tirs partent quasi simultanément (léger décalage aléatoire), comme
  dans la pub : trois comètes traversent le vide en même temps.

### 4.5 Sanction d'échec — les planches

- Chaque tireur démarre sur une pile de **3 planches** (affichées dans son badge HUD).
- Un raté = une planche qui éclate (débris projetés, secousse).
- Troisième raté = le personnage bascule dans le vide en moulinant des bras
  (chute cartoon). Aucun réalisme, uniquement du comique de situation.

## 4 bis. Mode « Parcours » — le golf urbain

> Deuxième mode de jeu, choisi sur l'écran titre à côté du **Duel**.
> Ici le but est à 100–250 m : hors de portée d'un seul tir (~60 m max).
> Il faut **naviguer de toit en toit**, comme au golf.

### Boucle

1. Le ballon part du toit de départ ; le but est visible au loin.
2. Chaque coup se joue **là où le ballon s'est arrêté** : le tireur se
   repositionne sur le toit avec lui, la caméra se replace derrière le ballon,
   orientée vers le but.
3. Se poser sur un toit intermédiaire = coup suivant depuis ce toit.
   **Ballon dans le vide = +1 coup de pénalité**, on rejoue du même endroit.
4. Ballon au fond de la cage = trou terminé : le score est le **nombre de
   coups**, comparé au **par** du trou (nombre de sauts minimal + le tir au but).

### Structure

- Trois formats : **Parcours 3 trous**, **Parcours 9 trous** (la grande
  traversée) et **Parcours du jour** (3 trous, mêmes pour tout le monde).
- Trous de plus en plus longs et tortueux : décalages latéraux (doglegs),
  toits plus hauts ou plus bas (monter coûte de la portée), toits plus
  petits en fin de parcours ; mélange de pars 3/4/5 qui s'allonge vers la fin.
- **Toits spéciaux** : héliport (s'arrêter sur le disque central rembourse
  un coup, une fois par toit), **bâche-tremplin** (elle propulse en cloche au
  centre du toit suivant, vent compris — deux toits d'un seul coup) ;
  **colonnes d'air ascendant** dans les grands vides (rattrapent un tir
  court) ; **guirlandes et drones** sur les trous difficiles. Tout est seedé
  avec le trou : l'équité du Parcours du jour est préservée.
- **Point de penalty** : un ballon arrêté sur le toit de la cage roule jusqu'au
  point, à 7,5 m et dans l'axe. Avant, il pouvait mourir au pied du but ou
  derrière lui, là où aucun tir n'était possible.
- Une bâche rendait le ballon presque sans perte et au hasard : mesuré sur 193
  trous, 31 bâches sur 193 n'avaient aucun tir gagnant. D'où le tremplin.
- **Série du jour** : jours consécutifs joués, calendrier dans le palmarès,
  partage en grille d'émojis (🎯 trou en un, 🟪 eagle, 🟩 birdie, 🟨 par,
  🟧 bogey, 🟥 au-delà) façon casse-tête quotidien.
- **Vent fixé par trou** dès le trou 1 (léger, puis sensible) : c'est l'âme
  du mode. Il est tiré avec la graine du parcours — sur le Parcours du jour,
  tout le monde affronte exactement les mêmes conditions (difficulté imposée
  à Normal pour la même raison).
- Appréciations golf à chaque trou (Eagle / Birdie / Par / Bogey…), carte de
  score cumulée à la fin.
- Les planches et l'élimination sont propres au Duel — au Parcours, la
  sanction, c'est le coup de pénalité.

### Les rivales

- **Les deux autres nations jouent le parcours en même temps que vous**,
  chacune son ballon et sa comète, à leur propre rythme : le jeu n'attend
  jamais le joueur.
- Elles visent la prochaine plateforme (ou la cage à portée) avec une
  dispersion gaussienne, lisent 60–90 % du vent, subissent les mêmes
  pénalités et le même plafond par+5. Calées par simulation : environ le par
  en Normal, un demi-coup sous le par et par trou en Difficile.
- **Elles apprennent de leurs échecs** : après un ballon perdu, elles changent
  de frappe, resserrent leur tir et lisent mieux le vent. Avant, une guirlande
  sur la route pouvait leur coûter neuf fois le même tir.
- Elles s'écartent de votre axe de visée quand elles partagent votre toit.
- Si vous terminez le trou avant elles, leurs derniers coups sont **résolus
  en accéléré** (même solveur, même dispersion, sans animation) et annoncés.
- Classement au **total de coups du parcours** ; le HUD affiche le cumul
  de chaque nation en direct. Victoire si vous êtes strictement en tête.

### Génération des parcours (`src/course.js`)

- Générateur **entièrement déterministe** à partir d'une graine (PRNG
  mulberry32) : sauts de 31 à 45 m (portée max ~60 m), montées plafonnées à
  +3,5 m par saut (la cloche existe pour ça), demi-largeur des toits ≥ 4,6 m,
  dérive latérale bornée au couloir de la ville, doglegs alternés à 70 %.
- Difficulté croissante le long du parcours (toits plus petits, sauts plus
  longs, vent plus fort) ; validé par échantillonnage massif (6 000 trous
  générés : tous solvables avec les deux clubs, aucun chevauchement).
- **Parcours du jour** : la graine est dérivée de la date UTC — le monde
  entier joue le même tracé, un nouveau chaque jour.
- Le toit final reprend la cage et le mini-terrain du Duel.

## 4 ter. Mode « Tournoi »

- Trois duels éliminatoires : **quart de finale → demi-finale → finale**,
  face à **six nations distinctes** tirées au sort (deux par match).
- Matchs raccourcis à **5 manches** (la cage recule de 7 m par manche : mêmes
  distances finales qu'en Duel), mort subite puis élimination en cas
  d'égalité persistante.
- Les adversaires **gagnent en précision à chaque tour** ; en finale, le
  gardien monte sur le toit dès la manche 3 quelle que soit la difficulté.
- L'écran de fin d'étape annonce le prochain match (bouton **CONTINUER**) ;
  le titre de champion s'ajoute aux records locaux.

## 4 quater. Mode « Défis » et systèmes transverses

- **20 Défis étoilés** (`src/challenges.js`) : un seul tireur face à une
  situation figée — distance, vent, gardien, lucarne imposée, câbles,
  drones, grue, nuit. Étoiles = 4 − tirs utilisés ; grille de sélection
  avec le total d'étoiles, enchaînement DÉFI SUIVANT après une réussite.
- **Tir brossé** : la courbure du geste (écart perpendiculaire maximal du
  tracé du doigt à sa corde) devient une accélération latérale constante
  — intégrée exactement comme le vent, visible dans l'aperçu puisque
  c'est le joueur qui la contrôle. L'IA brosse autour du gardien.
- **Obstacles aériens en Duel** (manches tardives) : câble décalé de la
  trajectoire nominale (jamais bloquant : dessus, dessous, ou brossé),
  drone en patrouille, grue et sa charge suspendue.
- **Statistiques & succès** : compteurs locaux (buts, lucarnes, birdies,
  victoires parfaites…), 16 succès déclaratifs, annoncés sur la carte de fin,
  onglet Palmarès avec calendrier du Parcours du jour.
- **Niveaux et vestiaire** (`src/meta.js`) : chaque partie rapporte de
  l'expérience (buts, victoire, étoiles, trous sous le par, succès). Les niveaux,
  et quelques exploits, ouvrent douze ballons et des traînées. Un joueur déjà
  ancien démarre au niveau que son palmarès mérite. Rien ne s'achète, rien ne
  change la physique, tout reste sur l'appareil.

## 5. Présentation

### 5.1 Direction artistique

- **La référence, c'est le logo** : un coucher de soleil orange et violet derrière
  des tours bleu nuit, traversé par une comète. Quatre ambiances clés (heure
  dorée, couchant, crépuscule, nuit néon) sont fondues en continu : ciel, soleil,
  brume, fenêtres, projecteurs et étalonnage évoluent ensemble.
- **Rendu** : scène peinte en haute dynamique ; ce qui brille (comète, fenêtres,
  projecteurs) déborde en halo, puis l'étalonnage donne la couleur finale.
- **Ville** : plus d'un millier de volumes en un seul appel de dessin, façades
  calculées au pixel, pièces en perspective derrière les vitres allumées, rues
  noyées dans une brume dorée.
- **Stade** : tribune pleine aux couleurs des équipes, bandeaux LED, écran géant
  qui annonce la manche et le but, projecteurs, filet souple.
- **Personnages héros d'arcade** : un seul maillage continu par joueur, tenue,
  coiffure et carrure propres à sa nation, visage en relief et à humeurs. Geste
  de frappe complet, regard qui suit le ballon, **célébration signature par
  nation**, rivaux qui réagissent, gardien qui s'échauffe.
- Rien ne flotte au-dessus des têtes : votre tireur se repère à sa place, à son
  maillot et à la capsule dorée du score.
- **Effets** : comètes, confettis, feux d'artifice, onde de choc sur les buts ;
  pluie (traits, ronds sur la pelouse), neige, brume, poussières dorées du
  couchant.

### 5.2 Caméra

- **Pensée pour le téléphone tenu droit** : votre tireur en bas, la cage au
  centre, la ville au-dessus. Le jeu décrit le plan voulu ; `camera.js` passe de
  l'un à l'autre en gardant l'élan du mouvement précédent.
- **Mise en scène** : survol du trou, présentation des équipes, coup de zoom à
  la frappe, secousses amorties, ralenti sur le but, reprise vue de derrière la
  cage, orbite autour du podium.

### 5.3 Interface

- Univers **rond, léger, net** : bleu nuit `#14204A`, or `#FFC93D`, corail
  `#FF5A4F` en contour seulement, police **Fredoka**, icônes au trait, aucun
  émoji (sauf dans les textes de partage). Tout ce qui se touche est une capsule
  ou un rond d'au moins 44 px.
- **Accueil** : la nation choisie jongle face à vous ; quatre onglets (Jouer,
  Vestiaire, Palmarès, Réglages). Balayer la scène change d'équipe.
- **En jeu** : scores et planches en haut, manche et vent dessous, messages en
  capsules hors de la zone de tir.
- **Écran de fin** : la vedette fête ou encaisse, le tableau des scores, puis
  l'expérience gagnée et ce qu'elle ouvre.
- **Pause** : partie figée à l'image près ; les réglages y sont accessibles.
- Vérifiée sur iPhone (SE à Max), Android, iPad, téléphone couché et ordinateur,
  en **français et en anglais** (`src/i18n.js`, clés = textes français).

### 5.4 Audio

- **Aucun fichier audio** : `synth.js` calcule chaque son une fois, dans un fil
  séparé, au démarrage. Le métal est une somme de modes propres dédoublés, la
  frappe trois couches (corps, claquement, souffle), le sifflet deux tons que la
  bille fait trembler.
- **Tribunes** : des voix (dents de scie versées dans des formants de voyelles)
  par-dessus un souffle ; rumeur, clameur, « ohhh », et un chant de deux mesures.
  Leur niveau suit la tension, et elles tapent des mains aux dernières manches.
- **Musique** jouée en direct (`audio.js`) : seize mesures dont les couches
  entrent et sortent selon le moment (accueil, Parcours, manche, fin serrée,
  podium). Elle s'efface derrière un but et se coupe dans les réglages.
- Quand vous armez votre tir, la ville et la musique s'étouffent.
- **Vibrations** : frappe selon la puissance, entrée dans la zone juste, but,
  poteau, planche.

## 6. Architecture technique

- **Stack** : HTML/CSS/JS (modules ES) + **Three.js** (vendorisé dans `vendor/`,
  fonctionne hors-ligne). Aucun build, aucun bundler : un serveur statique suffit.
- **Découpage** : un module par responsabilité, liste à jour dans le
  [README](README.md#-structure).
- **Budget** : 60 à 130 appels de dessin par image, logique sous 0,2 ms, aucune
  image ni aucun son à télécharger en dehors du logo. La résolution baisse d'un
  cran si l'appareil peine ; à défaut de haute dynamique, rendu direct.
- **Physique maison** : intégration semi-implicite (position/vitesse), aucune
  dépendance physique.

## 7. Feuille de route

- **v0 — prototype jouable** ✅ : tout le §2 à §5 ci-dessus.
- **v1 — la grande passe** ✅ :
  - **Lisibilité du tir** : marqueur d'atterrissage doré au bout de la
    prévisualisation, ralenti-caméra sur les buts du joueur.
  - **Duel enrichi** : lucarnes ×2 (coins dorés, l'IA les tente dès la
    manche 4), gardien mobile sur les dernières manches (l'IA écarte alors
    ses tirs), nuit qui tombe au fil des manches.
  - **Parcours enrichi** : choix du club 🎯 tendu / 🌙 cloche (les rivales
    sortent la cloche pour grimper).
  - **Modes & réglages** : Duel local à 2 (J1 puis J2 sur le même écran,
    une IA en trouble-fête), difficulté Normal / 🔥 Difficile (aide à la
    visée, précision de l'IA, vent, arrivée du gardien).
  - **Ambiance** : clameur de foule sur vos buts, souffle du vent audible,
    vibrations mobiles, cycle jour → nuit.
  - **Méta** : records locaux + partage de score, PWA installable et
    jouable hors-ligne (manifest + service worker + icônes).
- **v2 — parcours infinis & tournoi** ✅ :
  - **Générateur procédural de parcours** (`src/course.js`) : déterministe
    par graine, difficulté croissante, validé sur 6 000 trous.
  - **Parcours 9 trous** et **Parcours du jour** (graine = date UTC, même
    tracé et même vent pour tous, difficulté imposée, record du jour et
    partage « battez-moi »).
  - **Tournoi** : quart → demie → finale contre 6 nations distinctes,
    matchs de 5 manches, IA de plus en plus précise, gardien assuré en
    finale, bouton CONTINUER entre les matchs, trophées comptabilisés.
  - **Confort grand public** : pause en jeu (partie figée), réglages volume
    / vibrations persistés, tutoriel au premier lancement.
- **v3 — l'arsenal** ✅ :
  - **Tir brossé** (courbure du geste → effet Magnus constant, aperçu
    courbé, IA qui brosse autour du gardien).
  - **Obstacles aériens** : câbles balisés, drones en patrouille, grue —
    aléatoires en Duel tardif, seedés au Parcours (équité du jour).
  - **Toits spéciaux** : héliport bonus, bâche élastique, colonnes d'air.
  - **Mode Défis** : 20 tirs d'exception étoilés avec grille de sélection.
  - **Série du jour** + partage en grille d'émojis + calendrier.
  - **Statistiques & 16 succès** (écran 🏅, toasts de déblocage).
  - **Musique d'ambiance générative** et **version anglaise** complète.
  - **Direction artistique +1** : rendu filmique ACES + vignette ; ciel
    vivant (étoiles, lune, disque solaire au crépuscule, nuages teintés) ;
    ville habillée (châteaux d'eau, antennes à feux clignotants, clims,
    enseignes néon, trame de rues en contrebas, contre-jour bleuté) ;
    projecteurs de stade sur les toits ; visages expressifs, célébrations
    variées, plongeon du gardien ganté ; ballon à pentagones cousus ;
    onde de choc lumineuse sur les buts.
  - **Mise en scène cinéma** : caméra vivante (travelling d'intro du Duel,
    coup de zoom à la frappe, secousses amorties sur les impacts) ; **poteau
    et barre sonores** (clonc métallique, bande dédiée sans voler aucun
    but) ; **filet qui se gonfle** à l'impact ; ralenti de but enrichi d'un
    **flash d'écran** (doré en lucarne) et d'une pluie de confettis ; stade
    habillé (6 panneaux publicitaires rétroéclairés, 4 drapeaux de corner
    animés par le vent réel, lignes du terrain luminescentes la nuit) ;
    ambiance de l'air (poussières dorées au crépuscule, feuilles portées
    par le vent) ; profondeur de ville (3 plans de brume étagés, éclats de
    soleil sur les façades, ombres 2048) ; ballon en matière brillante qui
    **roule dans l'axe de sa trajectoire** ; **podium 3D de champion** au
    bout du Tournoi (marches or/argent/bronze, coupe scintillante, orbite
    de caméra, confettis) avant l'écran de fin ; **transitions iris** à
    l'ancienne (le cercle se referme, la scène change au noir, le cercle
    se rouvre) au lancement d'une partie, entre les trous du Parcours et
    au retour au menu — purement cosmétiques, la machine à états ne les
    attend jamais.
- **v4 — le spectacle** ✅ :
  - **Replay cinéma** : la trajectoire du tir du joueur est enregistrée en
    vol ; sur un but d'exception (lucarne, brossé ≥ 1,4 m/s², frappe de
    46 m et plus), la manche se fige et le vol se rejoue au ralenti
    (×0,55) depuis une caméra plantée derrière la cage — le ballon
    grossit en approche, le filet se gonfle à l'impact, un toucher passe.
    Encadré par deux transitions iris, purement inséré dans la phase de
    résolution : aucun impact sur les règles.
  - **Présentation d'avant-match** : à la manche 1, la caméra part face
    au trio — votre joueur joue sa célébration signature, les rivaux
    saluent — puis glisse en position de jeu.
  - **Ambiance sonore de stade** : rumeur de foule continue (bruit brun
    filtré qui « respire »), niveau qui suit la tension (manche, vol,
    podium) ; « ohhh » choral déçu sur poteau, barre et parade.
  - **Météo d'ambiance** : pluie (traits filants + crachin audible),
    neige (flocons portés par le vent réel), brume (brouillard resserré,
    voiles épaissis). Tirée au sort en Duel/Tournoi/Survie, **seedée avec
    le parcours** au golf — même ciel pour tous au Parcours du jour.
    Aucun effet physique : le vent reste le seul aléa de jeu.
  - **Mode Survie** : seul face à la cage, un tir par manche — but = la
    série continue (lucarne +2), raté/parade/obstacle = fin. La cage
    recule (+2,2 m/tir, plafond 58 m), le vent forcit sur ~10 tirs, le
    gardien accélère, les obstacles arrivent, la nuit tombe. Meilleure
    série en record local (écran 🏅) + partage.
  - **Commentaire vivant** : punchlines contextuelles tirées d'un pool
    par type d'action (lucarne, brossé, gardien battu, but, parade,
    raté) — en français comme en anglais.
  - **Stats de fin de match** : précision, lucarnes, plus longue frappe
    au but sous le tableau des scores (Duel, Tournoi, Survie).
- **v5 — la refonte** ✅ *(cette itération)* :
  - **Image** refaite autour du logo : heure du jour continue, halo lumineux,
    ville et tribune entièrement nouvelles, météo visible.
  - **Personnages** remodelés, **caméra** pensée pour le téléphone tenu droit,
    **interface** réécrite sur tous les formats.
  - **Durée de vie** : niveaux, douze ballons, traînées, succès sur la carte de
    fin.
  - **Prise en main** : première visée guidée, conseils au bon moment, cran sous
    le doigt dans la zone juste, rivaux qui s'adaptent en Normal.
  - **Parcours** assaini : bâche-tremplin, point de penalty, rivales calées sur
    le par, axe de visée toujours dégagé.
  - **Son** refait : tribunes, frappes, métal, musique qui suit le match.
- **v6 — idées** : duel à 2 en ligne, décors de ville alternatifs.

## 8. Référence visuelle — la publicité d'origine

- Toits d'une métropole au crépuscule ; tours bleu nuit aux fenêtres allumées,
  une tour à façade géodésique à droite.
- Trois joueurs côte à côte sur une pelouse de toit, chacun sur un tas de planches :
  🇩🇪 Allemagne (blanc, n°5), 🇮🇹 Italie (bleu, n°12), 🇪🇸 Espagne (rouge/jaune, n°2),
  médaillon-drapeau au-dessus de chacun.
- Grosse flèche rouge cartoon sur le tireur contrôlé.
- Cage blanche sur mini-terrain vert, sur le toit d'en face.
- Trois ballons en vol, traînées comète graduées : or, cyan, rose.
- Bouton « JOUER » (format *playable ad* ; le vrai *Top Eleven* est un jeu de
  management — ce mini-jeu relève du gameplay publicitaire, repris ici comme
  concept à part entière).
