# Version 1.1 : mise en ligne

Les numéros sont déjà réglés dans les deux projets : **1.1 (3)** sur iPhone,
**1.1, code 3** sur Android. Il reste à construire les apps sur le Mac, puis à
remplir les deux fiches.

## 1. Construire, sur le Mac

```bash
git pull
npm ci
npm run sync
```

**iPhone** : ouvrir `ios/App/App.xcodeproj`, choisir « Any iOS Device », puis
Product › Archive › Distribute App › App Store Connect.

**Android** :

```bash
cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew bundleRelease
```

Le fichier à déposer est `android/app/build/outputs/bundle/release/app-release.aab`.

**À regarder sur un vrai téléphone avant d'envoyer** (Xcode › Run, ou TestFlight) :

- le logo ne saute pas entre l'écran de lancement et le jeu ;
- l'heure et la batterie restent lisibles, en foncé le jour et en blanc la nuit ;
- le son démarre au premier toucher, les vibrations suivent la frappe ;
- le bouton Partager ouvre la feuille du téléphone ;
- les anciens records sont toujours là.

## 2. Remplir les fiches

| Boutique | Images | Où |
| --- | --- | --- |
| App Store | `ios/1206x2622/` (fr, en) | iPhone avec Dynamic Island, écran moyen (obligatoire) |
| App Store | `ios/1320x2868/` (fr, en) | iPhone avec Dynamic Island, grand écran |
| Google Play | `android/` (fr, en) | captures d'écran pour téléphone |
| Google Play | `android/banniere-1024x500.jpg` | image de présentation |

Garder l'ordre des numéros : les trois premières images sont celles qu'on voit
dans les résultats de recherche. Les icônes ne changent pas.

Pour changer un titre ou refaire les images après une évolution du jeu :
`node store/fiches.mjs` (environ deux minutes, avec Playwright).

**Rien à changer** : confidentialité (toujours aucune donnée collectée), âge,
prix et pays.

## 3. Textes à coller

### App Store, Nouveautés (français)

```text
Le jeu fait peau neuve.

• Nouvelle image : la ville au coucher du soleil, le stade plein, les matchs de nuit sous les projecteurs
• Joueurs entièrement remodelés
• Interface et caméra repensées pour le téléphone tenu droit
• Niveaux et vestiaire : 12 ballons et 8 traînées à collectionner
• Visée plus claire : la trajectoire passe à l’or quand le tir est cadré
• Sons de stade et musique refaits
• Parcours : la bâche bleue vous propulse au toit suivant, et un ballon resté sur la cage se rejoue au point de penalty
• En Normal, vos rivaux s’adaptent à vos résultats

Vos records sont conservés, et vos parties passées comptent déjà pour votre niveau.

Corrigé : ouverture de l’app sur les iPhone restés en iOS 15 ou 16.
```

### App Store, What's New (anglais)

```text
The game gets a whole new look.

• New visuals: the city at sunset, a packed stadium, night games under the floodlights
• Fully remodelled players
• Interface and camera rebuilt for portrait play
• Levels and a locker: 12 balls and 8 trails to collect
• Clearer aiming: the path turns gold when your shot is on target
• New stadium sounds and music
• Rooftop courses: the blue tarp launches you to the next roof, and a ball stuck on the goal is replayed from the penalty spot
• On Normal, your rivals adapt to your results

Your records are kept, and the games you have already played count towards your level.

Fixed: the app now opens on iPhones still running iOS 15 or 16.
```

### App Store, texte promotionnel (170 caractères au plus)

```text
Image, sons et commandes refaits. Visez l’autre toit, marquez avant vos rivaux et remplissez votre vestiaire : 12 ballons et 8 traînées à collectionner.
```

```text
Visuals, sound and controls rebuilt. Aim for the next roof, score before your rivals and fill your locker: 12 balls and 8 trails to collect.
```

### Google Play, notes de version (500 caractères au plus par langue)

À coller tel quel. Si la console affiche d'autres codes de langue, reprendre les siens.

```text
<fr-FR>
Le jeu fait peau neuve :
• nouvelle image, du coucher de soleil aux matchs de nuit
• joueurs entièrement remodelés
• interface et caméra repensées pour le téléphone tenu droit
• niveaux et vestiaire : 12 ballons et 8 traînées
• visée plus claire, conseils au bon moment
• sons de stade et musique refaits
• Parcours : bâche qui propulse, point de penalty
• rivaux qui s’adaptent en Normal
Vos records sont conservés et comptent pour votre niveau.
</fr-FR>
<en-US>
The game gets a whole new look:
• new visuals, from sunset to night games
• fully remodelled players
• interface and camera rebuilt for portrait play
• levels and a locker: 12 balls and 8 trails
• clearer aiming, tips at the right moment
• new stadium sounds and music
• rooftop courses: launching tarp, penalty spot
• rivals that adapt on Normal
Your records are kept and count towards your level.
</en-US>
```

### Description des deux fiches (facultatif)

Les modes de jeu n'ont pas changé : la description en place reste juste. Pour
parler de la nouveauté, ajouter ce paragraphe.

```text
MONTEZ DE NIVEAU
Chaque partie rapporte de l’expérience. Ouvrez votre vestiaire : 12 ballons, du cuir rétro au ballon d’or, et 8 traînées, de la poussière d’or à l’aurore. Rien ne s’achète, tout se gagne en jouant.
```

```text
LEVEL UP
Every game earns experience. Open your locker: 12 balls, from retro leather to the golden ball, and 8 trails, from gold dust to aurora. Nothing is for sale, everything is earned by playing.
```

## À savoir

Tant que la 1.1 n'est pas publiée, le Parcours du jour a le même tracé sur le
site et dans les apps, mais pas tout à fait les mêmes règles (bâche, penalty) :
les scores ne se comparent pas encore.
