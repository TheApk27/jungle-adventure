// ============================================================================
//  NIVEAUX — c'est ici que tu designes ! Voir README.md pour la doc complète.
//
//  Légende par défaut :
//    .  vide          #  sol / mur        -  plateforme traversable
//    ^  pics posés sur le sol             v  fosse à pics dans le sol
//    |  limite de patrouille : les ennemis font demi-tour, sauf s'ils fuient
//    @  départ        *  arrivée (gâteau)
//  Ennemis (types dans enemies.js) :
//  Une MAJUSCULE = un monstre :
//    D  dodo (marcheur)                   L  loup (marcheur rapide)
//    C  crabe (blindé)                    O  crapaud (son œil révèle les invisibles)
//    G  golem (casse les boîtes)          B  boss dragon
//  Changer 1 paramètre d'ennemi dans un niveau : legend: { D: { speed: 120 } }
//  ou une nouvelle lettre :                      legend: { f: { kind: 'dodo', speed: 120 } }
//  Mécanismes (à déclarer dans `legend`, lettres libres) :
//    door / bridge / target / plate  reliés par un `channel`
//
//  Les niveaux ci-dessous sont des DÉMOS des mécaniques : remplace-les par les tiens.
// ============================================================================

const LEVELS = [

  // --------------------------------------------------------------------------
  {
    name: 'Premier camp',
    // hint: 'Mon premier niveau',
    objective: 'kill',
    spells: { trap: 1 },
    trapRadius: 2.5,
    legend: {
      f: { kind: 'dodo', speed: 140 },    // dodo plus rapide (D = 70)
    },
    map: [
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '..............................---.......',
      '.@.........D..........|f................',
      '#########vv#####################vv######',
    ],
  },
  {
    name: 'Carap ou Gromp',
    objective: 'kill',
    spells: { trap: {recharge: 0.5}, knife: true },
    trapRadius: 2.5,
    legend: {
      b: { kind: 'crapaud', speed: 140, breakBoxes: 3.5, reveal: 3.5 },
	  a: { kind: 'crabe', speed: 140, fleeSpeed: 0.5, fleeDuration: 1 },
    },
    map: [
      '.........................',
      '.........................',
      '...................ab....',
      '...----------------------',
      '.........................',
      '-----------------........',
      '.........................',
      '.@.......................',
      '###################vv####',
    ],
  },
  {
    name: 'Invading',
    objective: 'reach',
    stealth: true,
    light: true,
    spells: { invis: 4 },
    trapRadius: 2.5,
    legend: {
      b: { kind: 'crapaud', speed: 140, breakBoxes: 3.5, reveal: 3.5 },
	  a: { kind: 'crabe', speed: 140, fleeSpeed: 0.5, fleeDuration: 1 },
    },
    map: [
      '.......................................*............',
      '..LL.............................................LL.',
      '..%...%...%...%...%...%...%...%...%...%...%....M...*',
      '-###################################################',
      '%%M%|L..................%%%..............L|%%%......',
      '##################################################--',
      '.@........................w....%|......L|......%M%..',
      '###############vv###################################',
    ],
  },  
  {
    name: 'Faire les objectifs',
	hint: 'Sur un design original de Hyugarr',
    objective: 'kill',
    spells: { knife: true, clone: 3, trap: 2, invis: 2 },
    trapRadius: 2.5,
    legend: {
	  a: { type: 'door', channel: 'triangle', latency: 1 },
	  b: { type: 'door', channel: 'etoile', latency: 1 },
	  c: { type: 'door', channel: 'carre', latency: 1 },
	  n: { type: 'sol', channel: 'etoile' },
	  e: { type: 'target', channel: 'carre' },
	  x: { type: 'plate', channel: 'etoile', latency: 1 },
	  y: { type: 'plate', channel: 'triangle', latency: 1 },
	  z: { type: 'plate', channel: 'etoile', latency: 1 },
	  B: { breakBoxes: 15 },
	  M: { eye: false }, 
    },
    map: [
	  '.........................*..........................',
	  '.........................#.......................B..',
	  '.........................#%M%%%......|..........%%..',
	  'e........................#########################--',
      '.............................c...................#--',
      '#######################......c..............y....#--',
      '.............................c..............#....#--',
      '........................nnn..#####################--',
      '.@...........................C..............x...ab..',
      '#######################vvvvv########################',
    ],
  },  
];
