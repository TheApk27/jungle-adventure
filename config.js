// Personnalisation du jeu.
const CONFIG = {
  title: "Une aventure dans la jungle",
  friendName: 'Damien',
  birthdayDate: '26/12',
  endMessage: 'Joyeux anniversaire',
  endSubMessage: 'Tu as terminé tous les niveaux, bravo !',

  musicVolume: 0.15,       // volume de la musique du titre et des niveaux (0 = coupée, 1 = maximum)

  // Valeurs par défaut (chaque niveau peut les surcharger)
  defaults: {
    invisDuration: 2,      // secondes d'invisibilité
    invisDash: 3,          // petit élan au lancer de l'invisibilité, en cases, dans le sens du personnage (0 = aucun)
    cloneDuration: 10,     // durée de vie du clone, en secondes (0 = illimitée)
    cloneFear: 3,          // quand le clone meurt, il effraie les monstres à moins de N cases (0 = aucun effet)
    knifeCooldown: 0.35,   // secondes entre deux couteaux
    fleeDuration: 4,       // secondes de fuite d'un ennemi effrayé
    fleeSpeed: 3,          // vitesse de fuite : multiplie la vitesse du monstre (3 = trois fois plus vite, 1 = vitesse normale)
    trapArmTime: 1,        // secondes avant qu'une boîte piège soit armée (visible et inactive pendant ce temps)
    trapRadius: 0,         // rayon (en cases) de la peur quand une boîte se déclenche (0 = seulement ceux qui la touchent)

    // Infiltration (niveaux avec `stealth: true`)
    sight: 4,              // distance (en cases) à laquelle les monstres voient devant eux
    spotTime: 0.3,         // secondes sous un regard avant d'être repéré (0 = immédiat)
    light: 6,              // rayon (en cases) éclairé autour du joueur, pour les niveaux avec `light: true`
    darkness: 1,           // opacité du noir autour : 1 = noir complet, 0.95 = on devine les formes, 0 = pas de noir
  },
};
