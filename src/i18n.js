// Localisation FR / EN. Les CLÉS sont les textes français (langue source du
// jeu) : t('But !') rend la traduction en anglais, ou la clé telle quelle en
// français — une entrée manquante retombe donc sans casse sur le français.
// Les gabarits utilisent {x} : t('Niveau {n}', { n: 2 }).
// `node tests/langue.mjs` vérifie que rien ne manque.

let lang = 'fr';

export const EN = {
  // --- accueil
  'Jouer': 'Play',
  'Vestiaire': 'Locker',
  'Palmarès': 'Records',
  'Réglages': 'Settings',
  'Niveau': 'Level',
  'Du jour': 'Daily',
  'À jouer': 'To play',
  'Mode de jeu': 'Game mode',
  'Choisir un mode': 'Pick a mode',
  'Votre équipe': 'Your team',
  'Les équipes': 'The teams',
  'J1': 'P1',
  'J2': 'P2',
  'Normal': 'Normal',
  'Difficile': 'Hard',
  'Duel': 'Duel',
  'Huit manches contre deux rivaux. Le plus précis reste debout.': 'Eight rounds against two rivals. The sharpest shooter stays standing.',
  'Tournoi': 'Tournament',
  'Quart, demie, finale : trois duels de plus en plus relevés.': 'Quarter, semi, final: three duels, each tougher than the last.',
  'Parcours du jour': 'Daily course',
  'Trois trous identiques pour tout le monde, chaque jour.': 'Three holes, the same for everyone, new every day.',
  'Survie': 'Survival',
  'Un tir, un but, on continue. Le premier raté arrête tout.': 'One shot, one goal, keep going. The first miss ends it.',
  'Défis': 'Trick shots',
  'Vingt tirs d\'exception à réussir du premier coup.': 'Twenty exceptional shots to nail first try.',
  'Parcours 3 trous': '3-hole course',
  'De toit en toit jusqu\'à la cage, contre deux rivaux.': 'Roof to roof all the way to the goal, against two rivals.',
  'Parcours 9 trous': '9-hole course',
  'La grande traversée de la ville, nouvelle à chaque partie.': 'The grand city crossing, new every game.',
  'Duel à 2': '2-player duel',
  'Deux joueurs sur cet écran, chacun son tir.': 'Two players on this screen, one shot each.',

  // --- nations
  'Allemagne': 'Germany',
  'Italie': 'Italy',
  'Espagne': 'Spain',
  'France': 'France',
  'Brésil': 'Brazil',
  'Angleterre': 'England',
  'Argentine': 'Argentina',
  'Portugal': 'Portugal',

  // --- vestiaire
  'Ballons': 'Balls',
  'Traînées': 'Trails',
  'Ballon': 'Ball',
  'Traînée': 'Trail',
  'Nouveau': 'New',
  'Niv. {n}': 'Lv. {n}',
  'Niveau {n}': 'Level {n}',
  'Au niveau {n}': 'At level {n}',
  'Votre ballon du moment': 'Your current ball',
  'Votre traînée du moment': 'Your current trail',
  'Équipé': 'Equipped',
  'Équiper': 'Equip',
  'Se débloque au niveau {n}. Vous êtes au niveau {m}.': 'Unlocks at level {n}. You are level {m}.',
  'Classique': 'Classic',
  'Couleurs du pays': 'Team colours',
  'Rétro': 'Retro',
  'Poussière d\'or': 'Gold dust',
  'Bitume': 'Street',
  'Néon': 'Neon',
  'Grand large': 'Ocean',
  'Givre': 'Frost',
  'Damier': 'Checkers',
  'Pixels': 'Pixels',
  'Plage': 'Beach',
  'Arc-en-ciel': 'Rainbow',
  'Pleine lune': 'Full moon',
  'Volcan': 'Volcano',
  'Galaxie': 'Galaxy',
  'Constellation': 'Constellation',
  'Ballon d\'or': 'Golden ball',
  'Flammes': 'Flames',
  'Aurore': 'Aurora',
  'Marquez 25 lucarnes': 'Score 25 top corners',
  'Gagnez 30 étoiles aux Défis': 'Earn 30 trick-shot stars',
  'Remportez un Tournoi': 'Win a Tournament',
  'Enchaînez 8 buts en Survie': 'Score 8 in a row in Survival',
  'Jouez 3 Parcours du jour de suite': 'Play 3 Daily courses in a row',

  // --- palmarès
  'En chiffres': 'In numbers',
  'Buts marqués': 'Goals scored',
  'Lucarnes': 'Top corners',
  'Duels gagnés': 'Duels won',
  'Tournois gagnés': 'Tournaments won',
  'Record en Survie': 'Survival best',
  'Étoiles des Défis': 'Trick-shot stars',
  'Birdies et eagles': 'Birdies and eagles',
  'Trous en un': 'Holes in one',
  'Série en cours : {c} · record : {b}': 'Current streak: {c} · best: {b}',
  'Un parcours par jour, le même pour tout le monde.': 'One course a day, the same for everyone.',
  'Succès': 'Achievements',
  'Premier but': 'First goal',
  'Marquer votre premier but': 'Score your first goal',
  'Serial buteur': 'Serial scorer',
  'Marquer 50 buts': 'Score 50 goals',
  'Marquer en pleine lucarne': 'Score right in the top corner',
  'Artificier': 'Pyrotechnician',
  '10 lucarnes dorées': '10 golden top corners',
  'Première victoire': 'First win',
  'Gagner un Duel': 'Win a Duel',
  'Sans trembler': 'Nerves of steel',
  'Gagner un duel sans perdre une planche': 'Win a duel without losing a plank',
  'Champion': 'Champion',
  'Remporter un Tournoi': 'Win a Tournament',
  'Dynastie': 'Dynasty',
  'Remporter 3 Tournois': 'Win 3 Tournaments',
  'Birdie': 'Birdie',
  'Un trou sous le par': 'A hole under par',
  'Eagle': 'Eagle',
  'Un trou en −2 ou mieux': 'A hole at −2 or better',
  'Trou en un': 'Hole in one',
  'La cage en un seul coup': 'The goal in a single stroke',
  'Sous le par': 'Under par',
  'Boucler un parcours sous le par': 'Finish a course under par',
  'Trois d\'affilée': 'Three in a row',
  'Série de 3 Parcours du jour': 'A 3-day daily streak',
  'Semaine parfaite': 'Perfect week',
  'Série de 7 Parcours du jour': 'A 7-day daily streak',
  'Étoile des Défis': 'Trick-shot star',
  '30 étoiles aux Défis': '30 trick-shot stars',
  'Acrobate': 'Acrobat',
  '5 rebonds de bâche élastique': '5 bouncy-tarp bounces',

  // --- pause et réglages
  'Pause': 'Paused',
  'Reprendre': 'Resume',
  'Recommencer': 'Restart',
  'Recommencer le tournoi': 'Restart tournament',
  'Quitter': 'Quit',
  'Volume': 'Volume',
  'Musique': 'Music',
  'Vibrations': 'Vibration',
  'Graphismes': 'Graphics',
  'Auto': 'Auto',
  'Beau': 'Best',
  'Léger': 'Light',
  'Langue': 'Language',
  'Politique de confidentialité': 'Privacy policy',

  // --- aide
  'Comment jouer': 'How to play',
  'Tirer': 'Shooting',
  'Glissez vers le bas comme une fronde, relâchez pour frapper. Quand la mire devient dorée, le tir est cadré.':
    'Drag down like a slingshot, release to strike. When the reticle turns gold, the shot is on target.',
  'Le vent': 'Wind',
  'La mire ne compte pas le vent. S\'il souffle vers la droite, visez un peu à gauche.':
    'The reticle ignores the wind. If it blows to the right, aim a little to the left.',
  'Brosser': 'Curling',
  'Glissez en arc de cercle : le ballon tourne et contourne le gardien.': 'Drag in an arc: the ball spins and bends around the keeper.',
  'Les planches': 'The planks',
  'En Duel, chaque raté brise une planche. À la troisième, c\'est la chute.': 'In a Duel, every miss breaks a plank. On the third one, down you go.',
  'Le Parcours': 'The course',
  'Allez de toit en toit jusqu\'à la cage en un minimum de coups. Le vide coûte un coup de plus.':
    'Hop from roof to roof to the goal in as few strokes as you can. Falling into the void costs one more.',

  // --- prise en main
  'Glissez vers le bas pour viser': 'Drag down to aim',
  'Plus bas, jusqu\'à la capsule dorée': 'Lower, down to the gold mark',
  'Trop fort, remontez un peu': 'Too strong, ease off a little',
  'Ramenez la mire dans la cage': 'Bring the reticle into the goal',
  'Relâchez !': 'Release!',
  'De toit en toit jusqu\'à la cage : le vide coûte un coup': 'Roof to roof to the goal: the void costs a stroke',
  'La bâche bleue vous propulse au toit suivant': 'The blue tarp launches you to the next roof',
  'La guirlande barre la route : essayez la cloche': 'The string lights are in the way: try a lofted shot',
  'La guirlande barre la route : essayez le tir tendu': 'The string lights are in the way: try a driven shot',
  'Le vent pousse à droite : visez un peu à gauche': 'Wind pushes right: aim a little left',
  'Le vent pousse à gauche : visez un peu à droite': 'Wind pushes left: aim a little right',
  'Glissez en arc de cercle pour contourner le gardien': 'Drag in an arc to bend it around the keeper',

  // --- bandeau de jeu
  'Manche': 'Round',
  'Mort subite': 'Sudden death',
  'Quart': 'Quarter',
  'Demie': 'Semi',
  'Finale': 'Final',
  'Quart de finale': 'Quarter-final',
  'Demi-finale': 'Semi-final',
  'Tir': 'Shot',
  'Série en cours': 'Current streak',
  'Record à battre : {n}': 'Best to beat: {n}',
  'Un raté et c\'est fini': 'One miss and it\'s over',
  'Défi {n}': 'Trick shot {n}',
  'visez une lucarne': 'hit a top corner',
  'marquez': 'score',
  'Par': 'Par',
  '{n} coups': '{n} strokes',
  '{n} coup': '{n} stroke',
  'Trou {n}': 'Hole {n}',
  'Calme': 'Calm',
  'Vent vers la droite': 'Wind to the right',
  'Vent vers la gauche': 'Wind to the left',
  'Tendu': 'Driven',
  'Cloche': 'Lofted',

  // --- messages
  'À vous, {n}': 'Your turn, {n}',
  'Le vent se lève': 'The wind picks up',
  'Un gardien monte sur le toit': 'A keeper takes the roof',
  'Obstacles entre les toits': 'Obstacles between the roofs',
  'Pluie sur les toits': 'Rain over the rooftops',
  'Neige sur la ville': 'Snow over the city',
  'Brume épaisse': 'Thick haze',
  'But !': 'Goal!',
  'Au fond du filet !': 'Back of the net!',
  'Chirurgical !': 'Surgical!',
  'Plein centre !': 'Dead centre!',
  'Pleine lucarne !': 'Top corner!',
  'Sous la barre !': 'Under the bar!',
  'Lucarne !': 'Top bins!',
  'Quelle courbe !': 'What a curve!',
  'Enroulé parfait !': 'Perfect curl!',
  'Il a fait le tour !': 'All the way round!',
  'Le gardien n\'a rien vu !': 'The keeper never saw it!',
  'Imparable !': 'Unstoppable!',
  'Arrêt du gardien !': 'Saved by the keeper!',
  'Quelle parade !': 'What a save!',
  'Sorti par le gardien !': 'Kept out by the keeper!',
  'En feu : {n} d\'affilée': 'On fire: {n} in a row',
  'Raté…': 'Missed…',
  'Trop court !': 'Too short!',
  'Au-dessus !': 'Over the bar!',
  'À gauche !': 'Wide left!',
  'À droite !': 'Wide right!',
  'À un cheveu, à gauche !': 'A whisker wide left!',
  'À un cheveu, à droite !': 'A whisker wide right!',
  'Juste au-dessus !': 'Just over!',
  'Le poteau !': 'Off the post!',
  'La barre !': 'Off the bar!',
  'Dans la guirlande !': 'Into the string lights!',
  'Drone percuté !': 'Drone hit!',
  'La grue !': 'The crane!',
  'Vos planches cèdent !': 'Your planks give way!',
  '{n} tombe !': '{n} falls!',
  'Visez un coin haut de la cage': 'Aim for a top corner of the goal',
  'Tremplin !': 'Launch pad!',
  'Penalty !': 'Penalty!',
  'Courant ascendant': 'Updraft',
  'Héliport : −1 coup': 'Helipad: −1 stroke',
  'Dans le vide : +1 coup': 'Into the void: +1 stroke',
  'Limite de coups atteinte': 'Stroke limit reached',
  '{n} termine en {s}': '{n} holes out in {s}',
  'Trou en un !': 'Hole in one!',
  'Eagle !': 'Eagle!',
  'Birdie !': 'Birdie!',
  'Dans le par': 'Par',
  'Bogey': 'Bogey',
  'Double bogey': 'Double bogey',
  'Ralenti': 'Replay',
  'Score copié': 'Score copied',

  // --- écran géant
  'MANCHE {n}': 'ROUND {n}',
  'MORT SUBITE': 'SUDDEN DEATH',
  'SÉRIE': 'STREAK',
  'BUT !': 'GOAL!',
  'LUCARNE !': 'TOP CORNER!',
  'CHAMPION': 'CHAMPION',

  // --- fin de partie
  'Rejouer': 'Play again',
  'Continuer': 'Continue',
  'Défi suivant': 'Next shot',
  'Victoire !': 'Victory!',
  'Défaite': 'Defeat',
  'Égalité': 'Draw',
  'Égalité en tête': 'Tied for the lead',
  'Les deux joueurs sont tombés': 'Both players fell',
  '{n} gagne !': '{n} wins!',
  'L\'ordinateur l\'emporte': 'The computer wins',
  'Quart remporté !': 'Quarter-final won!',
  'Demie remportée !': 'Semi-final won!',
  'Champion du tournoi !': 'Tournament champion!',
  'Fin du tournoi': 'Out of the tournament',
  'Série terminée': 'Streak over',
  'Nouveau record !': 'New record!',
  'Nouveau record': 'New record',
  'Défi réussi !': 'Nailed it!',
  'Défi manqué': 'Not this time',
  'Tombé': 'Fell',
  'Record': 'Best',
  'Record : le par': 'Best: par',
  'Ancien record : {n}': 'Previous best: {n}',
  '{n} buts': '{n} goals',
  '{n} but': '{n} goal',
  'Précision': 'Accuracy',
  '{n} lucarnes': '{n} top corners',
  '{n} lucarne': '{n} top corner',
  'But à {n} m': 'Goal from {n} m',
  'buts d\'affilée': 'goals in a row',
  'but d\'affilée': 'goal in a row',
  '{n} trophées': '{n} trophies',
  '{n} trophée': '{n} trophy',
  '{stage} : {a} et {b}': '{stage}: {a} and {b}',
  'Mieux que la dernière fois': 'Better than last time',
  'Total': 'Total',
  'par': 'par',
  'Meilleur du jour : {n}': 'Best today: {n}',
  'Série de {n} jours': '{n}-day streak',
  'Série de {n} jour': '{n}-day streak',
  'Nouveau ballon': 'New ball',
  'Nouvelle traînée': 'New trail',
  // d'où vient l'expérience
  'Match joué': 'Match played',
  'Partie jouée': 'Game played',
  'Buts': 'Goals',
  'Victoire': 'Victory',
  'Série': 'Streak',
  'Tentative': 'Attempt',
  'Étoiles': 'Stars',
  'Réussite': 'Success',
  'Trous joués': 'Holes played',

  // --- partages
  '⚽ Sky Soccer Showdown — {title} {url}': '⚽ Sky Soccer Showdown — {title} {url}',
  '⚽ Sky Soccer Showdown — {r} : {n} avec {nat} ! {url}': '⚽ Sky Soccer Showdown — {r}: {n} with {nat}! {url}',
  '⛳ Sky Soccer Showdown — Parcours {h} trous bouclé en {n} coups ({d}) avec {nat} ! {url}':
    '⛳ Sky Soccer Showdown — {h}-hole course finished in {n} strokes ({d}) with {nat}! {url}',
  '⛳ Sky Soccer Showdown — Parcours du jour {date}\n{grid} {n} coups ({d}) · Série {s} 🔥\nBattez-moi ! {url}':
    '⛳ Sky Soccer Showdown — Daily course {date}\n{grid} {n} strokes ({d}) · Streak {s} 🔥\nBeat me! {url}',
  '🎯 Sky Soccer Showdown — Défi « {name} » réussi {stars} ! {url}':
    '🎯 Sky Soccer Showdown — Trick shot “{name}” done {stars}! {url}',
  '🎯 Sky Soccer Showdown — le défi « {name} » me résiste… {url}':
    '🎯 Sky Soccer Showdown — trick shot “{name}” still resists me… {url}',
  '🏆 Sky Soccer Showdown — Champion du tournoi avec {nat} ! {url}':
    '🏆 Sky Soccer Showdown — Tournament champion with {nat}! {url}',
  '⚽ Sky Soccer Showdown — Tournoi : élimination en {stage} avec {nat}. {url}':
    '⚽ Sky Soccer Showdown — Tournament: knocked out in the {stage} with {nat}. {url}',
  '⚽ Sky Soccer Showdown — En route vers la {stage} du tournoi avec {nat} ! {url}':
    '⚽ Sky Soccer Showdown — On to the tournament {stage} with {nat}! {url}',
  '🔥 Sky Soccer Showdown — série de {n} buts d\'affilée en Survie avec {nat} ! {url}':
    '🔥 Sky Soccer Showdown — a streak of {n} goals in Survival with {nat}! {url}',

  // --- Défis
  'Trois étoiles au premier tir, deux au deuxième, une au troisième.': 'Three stars on the first shot, two on the second, one on the third.',
  'Échauffement': 'Warm-up',
  'Vent de travers': 'Crosswind',
  'Longue portée': 'Long range',
  'Le gardien': 'The keeper',
  'Câble bas': 'Low cable',
  'Vent du large': 'Sea breeze',
  'Drone de garde': 'Guard drone',
  'Lucarne ventée': 'Windy corner',
  'Gardien éclair': 'Lightning keeper',
  'Double câble': 'Double cable',
  'Nuit noire': 'Dead of night',
  'Lucarne gardée': 'Guarded corner',
  'Duo infernal': 'Infernal duo',
  'Le mur': 'The wall',
  'Grue de chantier': 'Tower crane',
  'Tempête': 'Storm',
  'Nid de drones': 'Drone nest',
  'Lucarne du soir': 'Evening corner',
  'L\'exploit': 'The feat',
};

export function setLang(l) {
  lang = l === 'en' ? 'en' : 'fr';
  document.documentElement.lang = lang;
}

export function getLang() { return lang; }

// pluriel : zéro est singulier en français, pluriel en anglais
export const many = (n) => n > 1 || (n === 0 && lang === 'en');

export function t(key, vars) {
  let s = lang === 'en' ? (EN[key] || key) : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  // espaces insécables : jamais un « : » ou un « ! » seul en début de ligne
  return s.replace(/ (?=[:;!?»])/g, '\u00a0').replace(/« /g, '«\u00a0');
}

// Une équipe dans une phrase : « avec la France », « Le Brésil tombe ! ».
// L'anglais s'en passe.
export function team(nation, debut = false) {
  if (lang === 'en') return t(nation.name);
  const s = nation.le + nation.name;
  return debut ? s[0].toUpperCase() + s.slice(1) : s;
}

// « Trou 3 » → « Hole 3 » : le numéro est extrait du nom généré en français
export function tHole(frName) {
  const m = String(frName).match(/(\d+)/);
  return m ? t('Trou {n}', { n: m[1] }) : t(String(frName));
}

// Textes statiques : les éléments marqués data-i18n sont (re)traduits depuis
// leur contenu français d'origine, mémorisé (clé normalisée + HTML brut) au
// premier passage — revenir au français restitue l'original à l'identique.
export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!el.dataset.i18nSrc) {
      el.dataset.i18nSrc = el.textContent.trim().replace(/\s+/g, ' ');
      el.dataset.i18nRaw = el.innerHTML;
    }
    if (lang === 'fr') {
      // texte d'origine si mémorisé, sinon la clé française elle-même
      if (el.dataset.i18nRaw != null) el.innerHTML = el.dataset.i18nRaw;
      else el.textContent = el.dataset.i18nSrc;
    } else {
      el.textContent = t(el.dataset.i18nSrc);
    }
  });
}
