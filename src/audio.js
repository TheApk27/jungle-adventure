'use strict';
// Sons synthétisés, sauf les musiques (sons/bouffon.m4a pour le titre et les niveaux, sons/anniv.wav à la fin).

const Sound = {
  ctx: null,
  master: null,
  muted: false,

  // Appelée à chaque touche ou clic : avant ça, le navigateur interdit tout son
  unlock() {
    this.startTheme();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  tone(freq, dur, { type = 'square', vol = 0.12, slide = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  },

  // Rugissement de fauve : voix grave et râpeuse + souffle, le tout haché comme un grondement
  roar(ctx = this.ctx, out = this.master, vol = 1.3) {
    if (!ctx || this.muted) return;
    const t = ctx.currentTime, D = 1.15, mix = ctx.createGain(), env = ctx.createGain(), growl = ctx.createGain();
    for (const [k, v] of [[1, 0.5], [1.51, 0.3], [0.5, 0.35]]) {     // cordes vocales
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; g.gain.value = v;
      o.frequency.setValueAtTime(95 * k, t);
      o.frequency.exponentialRampToValueAtTime(210 * k, t + 0.2);
      o.frequency.exponentialRampToValueAtTime(62 * k, t + D);
      o.connect(g); g.connect(mix); o.start(t); o.stop(t + D);
    }
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * D), ctx.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(), ng = ctx.createGain();
    noise.buffer = buf; ng.gain.value = 0.45; noise.connect(ng); ng.connect(mix); noise.start(t);

    const rough = ctx.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 3);
    rough.curve = curve; mix.connect(rough);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();       // grondement
    lfo.type = 'triangle'; lfo.frequency.setValueAtTime(34, t); lfo.frequency.linearRampToValueAtTime(20, t + D);
    growl.gain.value = 0.62; depth.gain.value = 0.38; lfo.connect(depth); depth.connect(growl.gain); lfo.start(t); lfo.stop(t + D);
    for (const [f0, f1, f2, q, v] of [[380, 850, 300, 1.6, 1], [1000, 1900, 800, 2.5, 0.5]]) {   // gueule qui s'ouvre puis se ferme
      const b = ctx.createBiquadFilter(), g = ctx.createGain();
      b.type = 'bandpass'; b.Q.value = q; g.gain.value = v;
      b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + 0.25); b.frequency.exponentialRampToValueAtTime(f2, t + D);
      rough.connect(b); b.connect(g); g.connect(growl);
    }
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(vol, t + 0.09);
    env.gain.setValueAtTime(vol, t + 0.45);
    env.gain.exponentialRampToValueAtTime(vol * 0.12, t + D - 0.12);
    env.gain.linearRampToValueAtTime(0, t + D);
    growl.connect(env); env.connect(out);
  },

  play(name) {
    switch (name) {
      case 'roar': this.roar(); break;
      case 'jump':  this.tone(380, 0.12, { vol: 0.06, slide: 720 }); break;
      case 'knife': this.tone(1200, 0.08, { type: 'sawtooth', vol: 0.04, slide: 400 }); break;
      case 'clink': this.tone(1800, 0.06, { type: 'triangle', vol: 0.08 }); break;
      case 'emote': [784, 1047, 1568].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.09, delay: 0.05 + i * 0.07 })); break;
      case 'alert': this.tone(740, 0.09, { type: 'triangle', vol: 0.1, slide: 1100 }); break;
      case 'spotted': this.tone(990, 0.12, { vol: 0.1 }); this.tone(660, 0.35, { vol: 0.1, delay: 0.12, slide: 200 }); break;
      case 'hit':   this.tone(200, 0.15, { vol: 0.1, slide: 60 }); break;
      case 'ding':  this.tone(880, 0.2, { type: 'triangle', vol: 0.15 }); this.tone(1320, 0.3, { type: 'triangle', vol: 0.1, delay: 0.08 }); break;
      case 'door':  this.tone(140, 0.25, { type: 'triangle', vol: 0.12, slide: 90 }); break;
      case 'invis': this.tone(600, 0.35, { type: 'sine', vol: 0.12, slide: 1400 }); break;
      case 'trap':  this.tone(300, 0.1, { type: 'square', vol: 0.06 }); break;
      case 'scare': this.tone(900, 0.1, { vol: 0.08, slide: 1600 }); this.tone(1600, 0.15, { vol: 0.06, delay: 0.1, slide: 700 }); break;
      case 'clone': this.tone(300, 0.3, { type: 'sine', vol: 0.12, slide: 900 }); this.tone(450, 0.3, { type: 'sine', vol: 0.08, delay: 0.05, slide: 1300 }); break;
      case 'swap':  this.tone(700, 0.08, { type: 'sine', vol: 0.1, slide: 500 }); break;
      case 'poof':  this.tone(500, 0.2, { type: 'sine', vol: 0.08, slide: 120 }); break;
      case 'error': this.tone(120, 0.15, { vol: 0.08 }); break;
      case 'die':   this.tone(500, 0.5, { vol: 0.12, slide: 80 }); break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.14, delay: i * 0.1 }));
        break;
      case 'select': this.tone(660, 0.08, { type: 'triangle', vol: 0.1 }); break;
      case 'armed':  this.tone(1000, 0.06, { type: 'triangle', vol: 0.06 }); this.tone(1500, 0.08, { type: 'triangle', vol: 0.05, delay: 0.06 }); break;
      case 'break':  this.tone(180, 0.2, { type: 'sawtooth', vol: 0.1, slide: 60 }); this.tone(90, 0.25, { vol: 0.08, delay: 0.05 }); break;
      case 'shoot':  this.tone(300, 0.15, { type: 'sine', vol: 0.08, slide: 150 }); break;
      case 'unlock': [660, 880, 1100].forEach((f, i) => this.tone(f, 0.15, { type: 'triangle', vol: 0.12, delay: i * 0.08 })); break;
      case 'bossdown':
        this.tone(200, 0.8, { vol: 0.15, slide: 40 });
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.12, delay: 0.4 + i * 0.09 }));
        break;
    }
  },

  // Musique de l'écran de fin, en boucle. Balise audio plutôt que fetch : marche aussi en ouvrant
  // index.html directement.
  music: Object.assign(new Audio(), { loop: false, preload: 'auto', volume: 0.7 }),

  // Chargée après tout le reste, pour ne pas retarder le lancement (voir loader.js)
  loadMusic() { this.music.src = 'sons/anniv.wav'; },

  playMusic() {
    this.music.currentTime = 0;
    this.music.play().catch(e => console.warn('Musique de fin illisible :', e.message));
  },
  stopMusic() { this.music.pause(); },

  // Musique du titre et des niveaux, en boucle. Elle part à la première touche (voir unlock), à plein
  // volume pour ne pas perdre les premières notes, et s'arrête en fondu.
  theme: Object.assign(new Audio('sons/bouffon.m4a'), { loop: true, preload: 'auto', volume: 0 }),
  themeOn: false, themeWait: false,

  levelMusic(on, dt) {
    const m = this.theme, max = clamp(CONFIG.musicVolume ?? 0.15, 0, 1);
    const v = on ? max : approach(m.volume, 0, max * dt * 2);
    if (v !== m.volume) m.volume = v;
    this.themeOn = on && max > 0;
    if (!this.themeWait) this.startTheme();
    if (!on && !m.paused && m.volume === 0) { m.pause(); m.currentTime = 0; }
  },
  startTheme() {
    if (!this.themeOn || !this.theme.paused) return;
    this.themeWait = true;
    this.theme.play().then(() => { this.themeWait = false; }, () => setTimeout(() => { this.themeWait = false; }, 500));
  },
};

// Fenêtre cachée : le jeu est figé, la musique aussi. Elle reprend toute seule au retour.
document.addEventListener('visibilitychange', () => { if (document.hidden) Sound.theme.pause(); });
