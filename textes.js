// ============================================================================
//  TEXTES DU JEU — change ce que tu veux entre les guillemets " ".
//
//  - Garde les guillemets et la virgule à la fin de chaque ligne.
//    Pour écrire un guillemet dans un texte : \"   Les apostrophes ne posent pas de problème.
//  - Les mots entre accolades, comme {nom}, sont remplacés par le jeu. Tu peux les déplacer ou les enlever.
//  - Un texte vide "" n'affiche rien.
//
//  Ailleurs : titre du jeu, prénom et messages de fin → config.js
//             noms et indices des niveaux → levels.js      noms des boss → enemies.js
// ============================================================================

const TEXTES = {

  // --- Défaites
  mort:          "Ouch !",            // pics, chute, monstre, projectile
  repere:        "Spotted !",         // vu pendant une infiltration
  croque:        "Jungle diff !",         // attrapé par le matou
  recommencer:   "R pour recommencer tout de suite",

  // --- Victoire d'un niveau
  gagne:         "Bravo !",

  // --- En haut de l'écran
  niveau:            "Niveau {n}/{total} — {nom}",
  infiltration:      "👁 Ne te fais pas voir",
  objectifTuer:      "🎯 Élimine tous les ennemis ({n} restants)",
  objectifTuerUn:    "🎯 Élimine tous les ennemis (1 restant)",
  objectifBoss:      "👑 Bats les {n} boss",
  objectifBossUn:    "👑 Bats le boss",
  objectifRempli:       "✔ Objectif rempli !",
  objectifRempliGateau: "🎂 Objectif rempli : le gâteau est apparu !",

  // --- Barre de sorts
  sortInvis:     "Invisibilité",
  sortTrap:      "Boîte piège",
  sortKnife:     "Couteau",
  sortClone:     "Clone",
  aideClone:     "Tab : changer de personnage   •   4 : faire disparaître le clone",

  // --- Chargement
  chargement:    "Chargement…",
  pret:          "Appuie sur une touche",

  // --- Écran titre
  sousTitre:     "Un jeu spécialement pour {prenom}",
  commencer:     "Appuie sur Entrée pour commencer",
  commandes: [                       // [touche, explication], 8 lignes au maximum
    ["← → (ou Q / D)", "se déplacer"],
    ["Espace / ↑ / Z", "sauter"],
    ["↓ / S",          "descendre d'une plateforme"],
    ["1  👻",          "invisibilité"],
    ["2  📦",          "boîte piège"],
    ["3  🔪",          "couteau"],
    ["4  👥",          "clone • Tab : changer de perso"],
    ["R",              "recommencer le niveau"],
  ],

  // --- Écran de fin
  bilan:         "Morts : {morts}   •   Retry : {retry}   •   Temps : {min} min {s} s",
  voirCredits:   "Entrée : voir les crédits",

  // --- Crédits (après l'écran de fin). Ajoute, retire ou déplace des lignes comme tu veux.
  creditsTitre:  "Crédits",
  credits: [                         // [rôle, nom] ou [rôle, nom, nom, nom…]
    ["Idée originale et level design",           "lebgdu31"],
    ["Directeur artistique",                     "Claude"],
    ["Développeur en chef",                      "Claude"],
	["Programmation du moteur",                  "Claude"],
	["Programmation gameplay",                   "Claude"],
	["Intelligence artificielle des monstres",   "Claude"],
	["Optimisation des performances",            "Claude"],	
	["Character design",                         "Claude"],
	["Décors et environnements",                 "Claude"],
	["Animation des personnages",                "Claude"],
	["Effets spéciaux et lumières",              "Claude"],
	["Interface et icônes",                      "Claude"],
	["Musique originale",                        "Claude"],
	["Sound design et bruitages",                "Claude"],
	["Assurance qualité",                        "Claude"],
	["Support technique",                        "Claude"],
	["Responsable de la mise en ligne",          "Claude"],
    ["Stagiaire",                                "Claude"],
	["Responsable des bugs",                     "Claude"],	
	["Responsable découverte des bugs",          "lebgdu31"],
	["Responsable corrections des bugs",         "Claude"],
	["Optimisation pour Firefox",                "Claude"],
	["Autres",                                   "Claude"],
	["Responsable marketing",                    "lebgdu31"],
	["Design du niveau 1",                       "lebgdu31"],
	["Réalisation du niveau 1",                  "lebgdu31"],
	["Design du niveau 2",                       "lebgdu31"],
	["Réalisation du niveau 2",                  "lebgdu31"],
	["Design du niveau 3",                       "lebgdu31"],
	["Réalisation du niveau 3",                  "lebgdu31"],	
	["Design du niveau 4",                       "Hyugarr"],
	["Réalisation du niveau 4",                  "lebgdu31 (et Hyugarr)"],	
    ["Responsable du buisson final",             "Hyugarr"],
	["Beta testeurs",                            "Troubadourrr (1h)", "Clément (37min)"],
    ["Audience cible",                           "{prenom}"],
  ],
  creditsFin:    "Merci d'avoir joué !",
  retourTitre:   "Entrée : retour au titre",
};
