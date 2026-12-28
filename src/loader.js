'use strict';
// Écran de chargement (dessiné par index.html) : barre, puis « Appuie sur une touche ».
// Cette touche est nécessaire : sans elle, le navigateur interdit tout son, donc pas de musique sur le titre.

const Loader = {
  MAX_WAIT: 8000,       // ms : au-delà, on joue sans attendre la musique (elle arrivera en cours de route)

  async start() {
    const box = document.getElementById('chargement'), label = box.querySelector('.texte'), bar = box.querySelector('.barre');
    const show = q => { bar.style.width = `${Math.round(clamp(q, 0.04, 1) * 100)}%`; };
    const pause = ms => new Promise(ok => setTimeout(ok, ms));
    try {
      label.textContent = txt('chargement');
      const direct = new URLSearchParams(location.search).has('level');   // test d'un niveau : pas d'attente
      const music = (CONFIG.musicVolume ?? 0.15) > 0;
      show(0.2);
      await pause(30);              // laisse le navigateur afficher la barre
      Backdrop.build();             // le décor de fond
      show(0.4);

      const t0 = performance.now();
      while (music && !direct && this.musicPart() < 1 && performance.now() - t0 < this.MAX_WAIT) {
        show(0.4 + 0.6 * this.musicPart());
        await pause(50);
      }
      show(1);
      Sound.loadMusic();
      await pause(200);             // le temps de voir la barre pleine

      if (music && !direct && !await this.soundAllowed()) {
        label.textContent = txt('pret');
        box.classList.add('pret');
        await this.firstKey();
      }
      Game.init();
      box.style.opacity = 0;
      box.style.pointerEvents = 'none';
      setTimeout(() => box.remove(), 400);
    } catch (e) {
      label.textContent = `Erreur au lancement : ${e.message}`;
      console.error(e);
    }
  },

  // Part de la musique déjà reçue (1 = prête à jouer sans coupure, ou introuvable)
  musicPart() {
    const m = Sound.theme;
    if (m.error || m.readyState >= 4) return 1;
    const b = m.buffered;
    return b.length && m.duration ? Math.min(0.95, b.end(b.length - 1) / m.duration) : 0;
  },

  // Certains navigateurs autorisent le son d'office (site souvent visité) : pas besoin de touche alors
  soundAllowed() {
    if (Sound.theme.readyState < 2) return Promise.resolve(false);
    // Au vrai volume : Firefox accepte un son à volume zéro, puis le coupe dès qu'on le monte
    Sound.theme.volume = clamp(CONFIG.musicVolume ?? 0.15, 0, 1);
    return Promise.race([
      Sound.theme.play().then(() => true, () => false),
      new Promise(ok => setTimeout(ok, 600, false)),
    ]);
  },

  firstKey() {
    return new Promise(ok => {
      const go = e => {
        if (e.type === 'keydown' && (e.repeat || e.ctrlKey || e.altKey || e.metaKey ||
            !(e.key.length === 1 || e.key === 'Enter' || e.key.startsWith('Arrow')))) return;
        e.preventDefault();
        window.removeEventListener('keydown', go);
        window.removeEventListener('mousedown', go);
        Sound.levelMusic(true, 0);  // tout de suite, pendant l'appui
        Sound.unlock();
        ok();
      };
      window.addEventListener('keydown', go);
      window.addEventListener('mousedown', go);
    });
  },
};

// Sur tablette ou téléphone, un bouton cache la barre du navigateur et garde l'écran en paysage.
// Il disparaît une fois en plein écran.
function setupFullscreen() {
  const button = document.getElementById('plein'), page = document.documentElement;
  if (!page.requestFullscreen || !matchMedia('(any-pointer: coarse)').matches) return;
  const refresh = () => { button.hidden = !!document.fullscreenElement; };
  button.addEventListener('click', async () => {
    button.blur();
    try {
      await page.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch (e) { /* refusé par le navigateur : le jeu reste jouable tel quel */ }
  });
  document.addEventListener('fullscreenchange', refresh);
  refresh();
}

setupFullscreen();
Loader.start();
