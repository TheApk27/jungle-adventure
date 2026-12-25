// ============================================================================
//  TYPES D'ENNEMIS — tu peux modifier ceux-ci ou en créer de nouveaux.
//  Pour changer juste 1 paramètre dans un niveau, pas besoin d'un nouveau type,
//  ça se fait dans la légende du niveau :
//      D: { speed: 120 }                    ← tous les « D » de ce niveau
//      f: { kind: 'dodo', speed: 120 }    ← une nouvelle lettre, les « D » ne changent pas
//  Apparences possibles (`look`) : dodo, crabe, crapaud, golem, loup, dragon.
//  Deux monstres de même vitesse restent synchronisés s'ils ont aussi la même largeur (1er nombre de `size`).
//  Voir README.md (section « Ennemis ») pour la liste complète des propriétés.
// ============================================================================

const ENEMY_TYPES = {

  // D — Dodo : marcheur de base, 1 couteau suffit
  dodo: {
    look: 'dodo', size: [0.75, 0.7],
    hp: 1, speed: 70,
  },

  // L — Loup : comme le dodo, mais deux fois plus rapide
  loup: {
    look: 'loup', size: [0.75, 0.7],
    hp: 1, speed: 140,
  },

  // C — Crabe blindé : le couteau rebondit dessus
  crabe: {
    look: 'crabe', size: [0.75, 0.88],
    hp: 1, speed: 55, immuneKnife: true,
  },

  // O — Crapaud guetteur : révèle les personnages invisibles dans sa zone (œil au-dessus de la tête)
  crapaud: {
    look: 'crapaud', size: [0.75, 0.7],
    hp: 1, speed: 45, reveal: 3,
  },

  // G — Golem casseur : détruit les boîtes piège qui s'arment près de lui,
  // et celles déjà armées si un crapaud les révèle
  golem: {
    look: 'golem', size: [0.75, 0.88],
    hp: 2, speed: 55, breakBoxes: 2.5,
  },

  // B — Dragon (boss) : grand, plusieurs PV, saute, tire et fonce sur le joueur.
  // Il fait toujours face au joueur et ne prend des dégâts que de dos : il faut lui faire peur
  // (mort du clone ou boîte piège) pour qu'il tourne le dos.
  dragon: {
    look: 'dragon', size: [1.9, 1.9],
    boss: true, name: 'Dragon infernal',
    hp: 10, speed: 55, facePlayer: true, backOnly: true,
    chase: 12, jumpEvery: 3.5, jumpPower: 2.5,
    shootEvery: 2.2, shootRange: 14, shotSpeed: 240,
  },

};
