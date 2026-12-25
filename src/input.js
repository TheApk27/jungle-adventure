'use strict';
// Clavier + souris. On utilise e.code (touche physique) : marche en AZERTY comme en QWERTY.

const Input = {
  keys: new Set(),
  justPressed: new Set(),
  mouse: { x: 0, y: 0, clicked: false },

  init(canvas) {
    const block = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);
    window.addEventListener('keydown', e => {
      // Touches du jeu, et tout caractère tapé seul : la touche 4 d'un clavier AZERTY fait « ' », qui ouvre
      // la recherche rapide de Firefox. Les raccourcis (Ctrl + R, F5…) restent au navigateur.
      if (block.has(e.code) || (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey)) e.preventDefault();
      Sound.unlock();
      if (e.code === 'KeyD' && e.ctrlKey && e.altKey) {   // Ctrl + Alt + D : mode debug
        e.preventDefault();
        if (!e.repeat) Game.toggleDebug();
        return;
      }
      if (!e.repeat) this.justPressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    const toCanvas = e => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * VIEW_W / r.width;
      this.mouse.y = (e.clientY - r.top) * VIEW_H / r.height;
    };
    canvas.addEventListener('mousemove', toCanvas);
    canvas.addEventListener('mousedown', e => {
      Sound.unlock();
      toCanvas(e);
      this.mouse.clicked = true;
    });
  },

  down(...codes) { return codes.some(c => this.keys.has(c)); },
  pressed(...codes) { return codes.some(c => this.justPressed.has(c)); },

  // Appelé après chaque pas de simulation
  endStep() {
    this.justPressed.clear();
    this.mouse.clicked = false;
  },
};

// Raccourcis de touches (les codes physiques : KeyW = Z en AZERTY, KeyA = Q en AZERTY)
const KEYS = {
  left:   ['ArrowLeft', 'KeyA'],
  right:  ['ArrowRight', 'KeyD'],
  down:   ['ArrowDown', 'KeyS'],
  jump:   ['Space', 'ArrowUp', 'KeyW'],
  spell1: ['Digit1', 'Numpad1'],
  spell2: ['Digit2', 'Numpad2'],
  spell3: ['Digit3', 'Numpad3'],
  spell4: ['Digit4', 'Numpad4'],
  swap:   ['Tab'],
  restart: ['KeyR'],
  confirm: ['Enter', 'NumpadEnter', 'Space'],
};
