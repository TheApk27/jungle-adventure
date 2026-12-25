'use strict';
// Habillage « Jungle au grand jour » : décor, tuiles, mécanismes et créatures.
// Uniquement du dessin : rien ici ne change les tailles, les vitesses ou les règles.

const JUNGLE_RES = 2;            // finesse des images préparées à l'avance (2 = net en plein écran)
const INK = '#1b2a22';

// ---------------------------------------------------------------- Outils de dessin
// hasard reproductible : même (x, y, n) = même valeur, donc un décor stable
function rnd(x, y = 0, n = 0) {
  const s = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
const P2 = d => new Path2D(d);
function ellPath(cx, cy, rx, ry, rot = 0) { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); return p; }
function rrPath(x, y, w, h, r) { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; }

function bakeCanvas(cv, w, h, fn) {
  cv.width = w * JUNGLE_RES; cv.height = h * JUNGLE_RES;
  const c = cv.getContext('2d'); c.scale(JUNGLE_RES, JUNGLE_RES); fn(c);
  return cv;
}
// Image figée : Firefox recopie bien plus vite un ImageBitmap qu'un canvas
function bakeImage(w, h, fn) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try { return bakeCanvas(new OffscreenCanvas(1, 1), w, h, fn).transferToImageBitmap(); } catch (e) { /* ancien navigateur */ }
  }
  return bakeCanvas(document.createElement('canvas'), w, h, fn);
}

// Éclaircit (k > 0) ou assombrit (k < 0) une couleur CSS
const tintCache = new Map();
let tintCtx = null;
function tint(color, k) {
  const id = color + k;
  if (!tintCache.has(id)) {
    tintCtx = tintCtx || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    tintCtx.fillStyle = '#888'; tintCtx.fillStyle = color; tintCtx.fillRect(0, 0, 1, 1);
    const to = k > 0 ? 255 : 0, a = Math.abs(k), d = tintCtx.getImageData(0, 0, 1, 1).data;
    tintCache.set(id, `rgb(${[0, 1, 2].map(i => Math.round(d[i] + (to - d[i]) * a)).join(',')})`);
  }
  return tintCache.get(id);
}

// Croissant : partie de `path` non couverte par `path` décalé de (dx, dy)
function crescent(c, path, dx, dy, color) {
  const q = new Path2D();
  q.rect(-20000, -20000, 40000, 40000);
  q.addPath(path, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  c.save(); c.clip(path); c.fillStyle = color; c.fill(q, 'evenodd'); c.restore();
}
// Forme encrée : aplat + ombre + lumière + contour
function ink(c, path, fill, o = {}) {
  c.fillStyle = fill; c.fill(path);
  const d = o.d === undefined ? 3 : o.d;
  if (d) { crescent(c, path, -d, -d, 'rgba(16,34,48,0.26)'); crescent(c, path, 1.2, 1.4, 'rgba(255,255,235,0.32)'); }
  c.strokeStyle = INK; c.lineWidth = o.lw || 1.7; c.lineJoin = c.lineCap = 'round'; c.stroke(path);
}
function inkLine(c, d, w = 1.5, col = INK) { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.stroke(P2(d)); }

// ================================================================ Décor
const Backdrop = {
  period: 1200,     // largeur du motif de fond, répété à l'infini
  layers: null,

  blob(c, x, y, r, col, seed, n = 9) {
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, q = r * (0.42 + 0.22 * rnd(seed, i));
      const cx = x + Math.cos(a) * r * 0.75, cy = y + Math.sin(a) * r * 0.42;
      c.moveTo(cx + q, cy); c.arc(cx, cy, q, 0, 7);
    }
    c.fill();
  },
  tree(c, x, base, h, w, trunk, leaf, leaf2, seed) {
    c.fillStyle = trunk;
    c.fill(P2(`M${x - w},${base} Q${x - w * 0.35},${base - h * 0.25} ${x - w * 0.3},${base - h} L${x + w * 0.3},${base - h} Q${x + w * 0.35},${base - h * 0.25} ${x + w},${base} Z`));
    this.blob(c, x, base - h, w * 2.6, leaf, seed); this.blob(c, x - w * 0.7, base - h - w * 0.55, w * 1.6, leaf2, seed + 50);
  },
  fern(c, x, y, s, col, vein) {
    for (let i = -3; i <= 3; i++) {
      const len = s * (1 - Math.abs(i) * 0.09);
      c.save(); c.translate(x, y); c.rotate(i * 0.36);
      c.fillStyle = col; c.fill(P2(`M0,0 Q${-s * 0.17},${-len * 0.55} 0,${-len} Q${s * 0.17},${-len * 0.55} 0,0Z`));
      inkLine(c, `M0,0 L0,${-len * 0.85}`, 1, vein); c.restore();
    }
  },

  // Calque de la page, posé derrière le jeu : redessiner ces grandes images à chaque instant
  // dans le canvas faisait tomber Firefox à 10 images par seconde.
  layer(el, top, w, h) {
    el.style.top = `${top / VIEW_H * 100}%`;
    el.style.width = `${w / VIEW_W * 100}%`; el.style.height = `${h / VIEW_H * 100}%`;
    document.getElementById('fond').appendChild(el);
    return { el, w, h };
  },
  // Couche qui défile : le motif répété, avec un écran de plus pour ne jamais voir le bout.
  // Elle va de la hauteur top à bottom ; sous l'écran, elle est prolongée par la couleur below.
  strip(top, bottom, below, fn) {
    const W = this.period, w = W + VIEW_W, h = bottom - top;
    return this.layer(bakeCanvas(document.createElement('canvas'), w, h, c => {
      c.translate(0, -top);
      for (const k of [-1, 0, 1, 2]) { c.save(); c.translate(k * W, 0); fn(c); c.restore(); }
      if (below) { c.fillStyle = below; c.fillRect(0, VIEW_H, w, bottom - VIEW_H); }
    }), top, w, h);
  },

  build() {
    if (this.layers) return;
    const sky = this.layer(bakeCanvas(document.createElement('canvas'), VIEW_W, VIEW_H, c => {
      const g = c.createLinearGradient(0, 0, 0, 460);
      g.addColorStop(0, '#6cc7c0'); g.addColorStop(0.6, '#c8eccb'); g.addColorStop(1, '#f4f7cf');
      c.fillStyle = g; c.fillRect(0, 0, VIEW_W, VIEW_H);
      c.fillStyle = 'rgba(255,252,214,0.75)'; c.fill(ellPath(640, 120, 62, 62));
      c.fillStyle = 'rgba(255,252,214,0.25)'; c.fill(ellPath(640, 120, 105, 105));
    }), 0, VIEW_W, VIEW_H);
    const far = this.strip(100, 600, '#8fcab0', c => {
      c.fillStyle = '#a9dcc6'; c.fill(P2('M250,470 L330,250 Q360,190 410,205 L470,180 Q540,190 560,270 L640,470Z'));
      c.fillStyle = '#eefbf0'; c.fill(P2('M436,214 L456,212 Q452,300 462,470 L430,470 Q442,300 436,214Z'));
      for (let i = 0; i < 10; i++) this.tree(c, 40 + i * 120 + rnd(i) * 40, 475, 170 + rnd(i, 1) * 90, 20, '#8fcab0', '#97d3b4', '#a8dfbe', i);
      c.fillStyle = '#8fcab0'; c.fillRect(0, 468, this.period, 80);
    });
    const mid = this.strip(40, 600, '#4f9478', c => {
      c.fillStyle = '#6fab92';
      c.fill(P2('M640,475 L640,400 L664,400 L664,362 L690,362 L690,326 L716,326 L716,290 L728,290 L728,268 L792,268 L792,290 L806,290 L806,326 L832,326 L832,362 L858,362 L858,400 L884,400 L884,475Z'));
      c.fillStyle = '#4f8a75'; c.fill(P2('M744,475 L748,330 Q760,312 772,330 L776,475Z')); c.fillRect(738, 276, 44, 6);
      [-20, 150, 300, 455, 590, 925, 1065].forEach((x, i) => this.tree(c, x + rnd(i, 3) * 40, 480, 210 + rnd(i, 4) * 110, 27, '#4f9478', '#58a57c', '#6db888', i + 20));
      c.fillStyle = '#4f9478'; c.fillRect(0, 474, this.period, 80);
    });
    const sun = this.layer(bakeCanvas(document.createElement('canvas'), VIEW_W, VIEW_H, c => {   // rayons de soleil
      c.fillStyle = 'rgba(255,255,220,0.55)';
      for (const [x, w] of [[120, 60], [300, 90], [520, 50], [700, 110]]) c.fill(P2(`M${x + 160},0 L${x + 160 + w},0 L${x + w - 60},480 L${x - 90},480Z`));
    }), 0, VIEW_W, VIEW_H);
    sun.el.style.mixBlendMode = 'soft-light';
    const near = this.strip(340, 600, '#3f8a5f', c => {
      for (let i = 0; i < 14; i++) this.fern(c, i * 85.7 + rnd(i, 7) * 40, 472, 60 + rnd(i, 8) * 34, '#3f8a5f', '#59a474');
      c.fillStyle = '#3f8a5f'; c.fillRect(0, 468, this.period, 80);
    });
    const canopy = this.strip(0, 120, null, c => {
      for (let i = 0; i < 16; i++) this.blob(c, i * 75, 4 + rnd(i, 9) * 18, 60, '#3f8a5f', i + 70);
      for (let i = 0; i < 16; i++) this.blob(c, i * 75 + 30, -14 + rnd(i, 10) * 14, 56, '#2f7350', i + 90);
    });
    this.layers = { sky, far, mid, sun, near, canopy };
  },

  scroll(l, x, y) {
    const W = this.period, sx = ((x % W) + W) % W;
    l.el.style.transform = `translate3d(${-sx / l.w * 100}%, ${y / l.h * 100}%, 0)`;
  },

  // camX : position horizontale ; lift : hauteur de la caméra au-dessus du bas du niveau
  draw(c, camX, lift, t) {
    if (!this.layers) this.build();
    const L = this.layers;
    c.clearRect(0, 0, VIEW_W, VIEW_H);      // le fond se voit à travers le canvas
    this.scroll(L.far, camX * 0.1, lift * 0.06 - 20);
    this.scroll(L.mid, camX * 0.25, lift * 0.14 - 35);
    this.scroll(L.near, camX * 0.4, lift * 0.22 - 52);
    this.scroll(L.canopy, camX * 0.5, 0);

    const wrap = x => (((x - camX * 0.5) % this.period) + this.period) % this.period - 60;
    [[64, 120], [352, 90], [590, 150], [884, 120], [1090, 80]].forEach(([x, len], i) => this.vine(c, wrap(x), len, Math.sin(t * 0.8 + i) * 7));
    for (let i = 0; i < 5; i++) {     // papillons
      const x = wrap(130 + i * 230 + Math.sin(t * 0.6 + i * 2) * 50), y = 230 + Math.sin(t * 1.1 + i) * 40, w = Math.abs(Math.sin(t * 9 + i)) * 5 + 1;
      c.fillStyle = ['#6fa8ff', '#ffd34d', '#ffffff'][i % 3];
      c.fill(ellPath(x - w / 2, y, w, 4, 0.5)); c.fill(ellPath(x + w / 2, y, w, 4, -0.5));
    }
  },
  vine(c, x, len, sway) {
    inkLine(c, `M${x},0 Q${x + sway * 0.4},${len * 0.5} ${x + sway * 1.6},${len}`, 2.4, '#2f7350');
    for (let i = 1; i < len / 13; i++) {
      const u = i * 13 / len, s = i % 2 ? 1 : -1;
      c.fillStyle = i % 2 ? '#4fa865' : '#3f8a5f';
      c.fill(ellPath(x + sway * (0.8 * u * (1 - u) + 1.6 * u * u) + 4 * s, i * 13, 5, 2.6, 0.5 * s));
    }
  },
};

// ================================================================ Tuiles
// Les tuiles fixes sont peintes une fois par tranche de 16 colonnes, puis réutilisées.
const Tiles = {
  COLS: 16, DEEP: 5,             // DEEP : lignes de terre ajoutées sous le niveau
  cache: new WeakMap(),          // définition du niveau -> tranches déjà peintes
  CODES: { solid: '#', oneway: '-', spikes: '^', spikepit: 'v', target: 'T', stopper: '.', bush: '.' },

  // Bloc de sol activable entièrement sorti : il se peint avec le reste du terrain
  settled(t) { return t.solid && t.anim >= 1; },

  // Vue simplifiée du niveau : un caractère par case, y compris autour du niveau.
  // moving : compte aussi les sols activables en train d'apparaître ou de disparaître
  grid(L, moving = false) {
    const code = (x, y) => {
      const t = L.tiles[y][x];
      if (!t) return '.';
      if (t.style === 'sol') return this.settled(t) || (moving && t.anim > 0) ? '#' : '.';
      return this.CODES[t.type] || 'D';
    };
    return {
      w: L.w,
      at(x, y) {
        if (y < 0) return '.';
        if (x < 0 || x >= L.w) return '#';
        if (y >= L.h) { const q = L.h ? code(x, L.h - 1) : '.'; return q === '#' || q === 'v' ? '#' : '.'; }
        return code(x, y);
      },
    };
  },

  drawStatic(c, L, x0, x1) {
    let chunks = this.cache.get(L.def);
    if (!chunks) this.cache.set(L.def, chunks = new Map());
    const n = this.COLS, w = n * TILE, h = (L.h + this.DEEP + 1) * TILE;
    const sols = L.doors.filter(d => d.style === 'sol');
    for (let i = Math.floor(x0 / n); i <= Math.floor(x1 / n); i++) {
      // Une image par état des sols activables de la tranche (et de ses voisines immédiates)
      let key = `${i}:`;
      for (const d of sols) if (d.x >= i * n - 2 && d.x <= i * n + n + 1) key += this.settled(d) ? '1' : '0';
      if (!chunks.has(key) && chunks.size > 40) chunks.clear();
      if (!chunks.has(key)) chunks.set(key, bakeImage(w, h, k => {
        k.translate(-i * w, TILE);
        this.paint(k, this.grid(L), i * n - 1, i * n + n, L.h + this.DEEP);
      }));
      c.drawImage(chunks.get(key), i * w, -TILE, w, h);
    }
  },
  paint(c, m, x0, x1, rows) {
    for (const pass of ['base', 'edges']) for (let y = 0; y < rows; y++) for (let x = x0; x <= x1; x++) {
      const ch = m.at(x, y); if (ch !== '.') this[pass](c, ch, x, y, m);
    }
  },
  buried(m, x, y) { const q = m.at(x, y); return q === '#' || q === 'v' || q === 'T'; },

  base(c, ch, x, y, m) {
    const px = x * TILE, py = y * TILE;
    if (ch === '#') {
      let depth = 0; while (depth < 4 && this.buried(m, x, y - depth - 1)) depth++;
      c.fillStyle = ['#8a5d3b', '#7a5135', '#6b4630', '#5d3c2a', '#5d3c2a'][depth]; c.fillRect(px, py, x === -1 ? 32 : 32.5, 32.5);
      if (rnd(x, y, 5) > 0.8 && depth > 0) this.carved(c, px, py);
      else for (let i = 0; i < 3; i++) {
        const sx = px + 5 + rnd(x, y, i) * 21, sy = py + (depth ? 5 : 16) + rnd(x, y, i + 9) * (depth ? 21 : 10);
        c.fillStyle = i ? 'rgba(40,20,10,0.25)' : 'rgba(255,220,170,0.28)'; c.fill(ellPath(sx, sy, 3 + rnd(x, y, i + 4) * 3, 2.2, rnd(x, i)));
      }
    } else if (ch === '-') {
      const l = m.at(x - 1, y) !== '-', r = m.at(x + 1, y) !== '-';
      c.save(); c.beginPath(); c.rect(px - (l ? 2 : 0), py - 3, 32 + (l ? 2 : 0) + (r ? 2 : 0), 24); c.clip();
      ink(c, rrPath(px + (l ? 1 : -3), py + 1, 32 + (l ? -1 : 3) + (r ? -1 : 3), 11, [l ? 5 : 0, r ? 5 : 0, r ? 5 : 0, l ? 5 : 0]), '#b57b45');
      inkLine(c, `M${px + 5},${py + 6} H${px + 14} M${px + 20},${py + 8} H${px + 28}`, 1.1, '#85552c'); c.restore();
      if (l) ink(c, rrPath(px + 6, py - 1, 6, 15, 2), '#6fbf5b', { d: 1 });
      if (r) ink(c, rrPath(px + 20, py - 1, 6, 15, 2), '#6fbf5b', { d: 1 });
    } else if (ch === '^') {
      ink(c, P2(`M${px + 1},${py + 33} Q${px + 2},${py + 16} ${px + 7},${py + 9} Q${px + 9},${py + 20} ${px + 12},${py + 33}Z`), '#c8596b', { d: 2 });
      ink(c, P2(`M${px + 20},${py + 33} Q${px + 22},${py + 18} ${px + 27},${py + 11} Q${px + 30},${py + 22} ${px + 31},${py + 33}Z`), '#c8596b', { d: 2 });
      ink(c, P2(`M${px + 8},${py + 33} Q${px + 11},${py + 12} ${px + 17},${py + 2} Q${px + 22},${py + 14} ${px + 25},${py + 33}Z`), '#e0748a');
    } else if (ch === 'v') {
      c.fillStyle = '#2b1c18'; c.fillRect(px, py, 32.5, 33);
      for (let i = 0; i < 3; i++) ink(c, P2(`M${px + i * 11},${py + 33} L${px + 5 + i * 11},${py + 11 + (i % 2) * 5} L${px + 11 + i * 11},${py + 33}Z`), '#c8596b', { d: 2, lw: 1.4 });
    }
  },
  carved(c, px, py) {
    ink(c, rrPath(px + 2, py + 2, 28, 28, 4), '#93a08c');
    inkLine(c, `M${px + 9},${py + 23} V${py + 9} H${px + 23} V${py + 21} H${px + 15} V${py + 15} H${px + 18}`, 2, '#5c6d60');
  },

  edges(c, ch, x, y, m) {
    if (ch !== '#' || (m.w && (x < 0 || x >= m.w))) return;      // rien autour du niveau
    const px = x * TILE, py = y * TILE, free = dx => m.at(x + dx, y) !== '#';
    if (free(-1)) inkLine(c, `M${px},${py} V${py + 32}`, 2);
    if (free(1)) inkLine(c, `M${px + 32},${py} V${py + 32}`, 2);
    if (m.at(x, y + 1) !== '#') {
      inkLine(c, `M${px},${py + 32} H${px + 32}`, 2);
      if (m.at(x, y + 1) === '.' && rnd(x, y, 2) > 0.35) inkLine(c, `M${px + 8 + rnd(x) * 14},${py + 33} q3,8 -2,${10 + rnd(x, 2) * 14}`, 2.2, '#6b4630');
    }
    if (this.buried(m, x, y - 1)) return;
    // herbe
    const a = free(-1) ? -3 : 0, b = free(1) ? 35 : 32, n = 3, w = (b - a) / n;
    let drip = ''; for (let i = n; i > 0; i--) drip += `q${-w / 2},${8 + rnd(x, y, i) * 8} ${-w},0 `;
    const g = P2(`M${px + a},${py - 1} H${px + b} V${py + 7} ${drip}Z`);
    c.fillStyle = '#5fb84f'; c.fill(g); crescent(c, g, 0, -4, '#3f9446');
    c.fillStyle = '#9ade6a'; c.fillRect(px + a, py - 1, b - a, 3.4);
    inkLine(c, `M${px + b},${py + 7} ${drip}`, 1.6); inkLine(c, `M${px + a},${py - 1} H${px + b}`, 1.8);
    if (m.at(x, y - 1) === '.' && rnd(x, y, 6) > 0.4) {
      const tx = px + 5 + rnd(x, y, 3) * 20;
      ink(c, P2(`M${tx},${py} q-6,-5 -7,-10 q6,2 7,6 q0,-7 3,-11 q3,5 1,11 q3,-4 7,-5 q-1,6 -6,9Z`), '#7ccf58', { d: 0, lw: 1.3 });
    }
  },
};

// ================================================================ Créatures
// Dessinées pieds en (0,0), regard vers la droite.
// c = contexte, t = horloge de marche, m = couleur principale, s = { walk, flee, smash, charging }
function eyeBall(c, x, y, r, iris, s, px = 0.8, py = 0) {
  const R = s.flee ? r * 1.25 : r;
  ink(c, ellPath(x, y, R, R), iris, { d: 0, lw: 1.3 });
  c.fillStyle = INK; c.fill(ellPath(x + px, y + py, r * 0.45, r * 0.62));
  c.fillStyle = '#fff'; c.fill(ellPath(x + px - r * 0.3, y - r * 0.35, r * 0.2, r * 0.2));
}
// Patte qui avance et se lève en rythme
function limb(c, t, s, phase, size, fn) {
  const a = t * 10 + phase;
  c.save(); if (s.walk) c.translate(Math.sin(a) * size, -Math.max(0, Math.cos(a)) * size * 0.8); fn(); c.restore();
}

// w, h = place occupée par le corps (calée sur la zone de contact), top = hauteur totale du dessin
const CREATURES = {
  dodo: { color: '#5b8fc7', w: 34, h: 32, top: 41, draw(c, t, m, s) {
    const b = Math.sin(t * 10), wing = s.flee ? Math.sin(t * 14) * 0.7 + 0.5 : Math.sin(t * 8) * 0.15;
    for (const [x, ph] of [[-3.5, 0], [4, Math.PI]]) limb(c, t, s, ph, 3.2, () => { const d = `M${x},-9 V-1 h5`; inkLine(c, d, 3.6); inkLine(c, d, 1.6, '#f3a33c'); });
    ink(c, P2('M-10,-17 q-8,-1 -10,-9 q5,2 7,2 q-3,-5 0,-9 q3,5 8,9Z'), '#fff3dc', { d: 1 });
    ink(c, P2('M-14,-13 C-15,-24 -4,-24 2,-21 L5,-29 L14,-26 C14,-18 14,-6 1,-5 C-8,-4 -13,-7 -14,-13Z'), m, { d: 4 });
    ink(c, P2('M-3,-7 C2,-14 9,-14 11,-13 C9,-7 4,-5 -3,-7Z'), '#f3ecd6', { d: 0, lw: 1.1 });
    c.save(); c.translate(-4, -16); c.rotate(wing); ink(c, P2('M5,-2 C-1,-6 -8,-2 -9,5 L-5,4 L-3,7 L0,4 L3,5Z'), tint(m, -0.28), { d: 1 }); c.restore();
    c.save(); c.translate(0, b * 0.6);
    ink(c, P2('M3,-33 q-5,-3 -5,-8 q5,1 6,4 q0,-5 4,-7 q2,5 0,9Z'), '#ff7a4d', { d: 0, lw: 1.3 });
    ink(c, ellPath(8, -30, 7, 6.6), tint(m, 0.15), { d: 2 });
    ink(c, P2('M12,-35 C20,-37 26,-32 23,-23 C21,-26 18,-26 12,-26Z'), '#ffc04a', { d: 2 }); inkLine(c, 'M13,-29.5 L20,-29', 1.2);
    eyeBall(c, 8.5, -32, 2.9, '#fff', s); c.restore();
  } },

  crabe: { color: '#f07a4a', w: 30.86, h: 30, top: 31, draw(c, t, m, s) {
    const step = s.walk ? Math.sin(t * 12) : 0, k = Math.sin(t * 5) * (s.flee ? 0.4 : 0.12);
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) inkLine(c, `M${d * (7 + i * 3)},-7 q${d * 6},${-5 + i} ${d * (7 + i * 1.5)},${7 - Math.max(0, i % 2 ? step : -step) * 2}`, 3);
    for (const d of [-1, 1]) {      // pinces levées
      c.save(); c.scale(d, 1); c.translate(14, -10); c.rotate(-0.95 + k);
      inkLine(c, 'M-2,0 L5,-3', 5); inkLine(c, 'M-2,0 L5,-3', 2.4, m);
      ink(c, P2('M2,-4 C0,-13 8,-18 14,-15 L10,-10 L16,-11 C17,-4 9,1 2,-4Z'), tint(m, 0.12), { d: 2 }); c.restore();
    }
    inkLine(c, 'M-5,-16 L-6,-23 M5,-16 L6,-23', 2.4);
    ink(c, P2('M-18,-7 C-18,-22 18,-22 18,-7 C12,-2 -12,-2 -18,-7Z'), m);
    ink(c, P2('M-14,-11 C-12,-22 12,-22 14,-11 Q0,-6 -14,-11Z'), '#3aa38f', { lw: 1.4 });
    c.fillStyle = '#8fe0c4'; for (const [x, y, r] of [[-6, -14, 2.4], [2, -16, 2], [7, -12, 1.7]]) c.fill(ellPath(x, y, r, r * 0.7));
    eyeBall(c, -6, -24, 3.2, '#fff', s, 0.7); eyeBall(c, 6, -24, 3.2, '#fff', s, 0.7);
    inkLine(c, s.flee ? 'M-2,-4 Q0,-7 2,-4' : 'M-3,-5 Q0,-3 3,-5', 1.2);
  } },

  crapaud: { color: '#58a848', w: 40, h: 30, top: 42, draw(c, t, m, s) {
    const p = 1 + Math.max(0, Math.sin(t * 3)) * 0.16, hop = s.walk ? Math.abs(Math.sin(t * 5)) * 3 : 0;
    c.save(); c.translate(0, -hop);
    ink(c, P2('M-2,-26 v-7 h5 v8Z'), '#f3ead2', { d: 0, lw: 1.3 }); ink(c, P2('M-7,-31 Q0,-43 8,-31 Q0,-28 -7,-31Z'), '#e2574c', { d: 2 });
    ink(c, P2('M-13,-21 v-6 h4 v7Z'), '#f3ead2', { d: 0, lw: 1.3 }); ink(c, P2('M-17,-25 Q-11,-34 -5,-25 Q-11,-23 -17,-25Z'), '#e2574c', { d: 2 });
    c.fillStyle = '#fff'; for (const [x, y] of [[-1, -35], [4, -33], [-12, -28]]) c.fill(ellPath(x, y, 1.2, 1));
    ink(c, P2('M-20,-3 C-24,-18 -12,-27 1,-25 C6,-31 17,-30 18,-23 C24,-18 23,-7 17,-2 C6,1 -10,1 -20,-3Z'), m, { d: 4 });
    ink(c, ellPath(11, -9, 10.5 * p, 7.5 * p), '#e5edab', { d: 2, lw: 1.3 });
    inkLine(c, 'M3,-15 Q13,-10 22,-17', 1.7);
    c.fillStyle = tint(m, -0.3); for (const [x, y, r] of [[-13, -18, 2.2], [-6, -20, 1.7]]) c.fill(ellPath(x, y, r, r * 0.8));
    eyeBall(c, 11, -26, 5, '#ffd34d', s, 1.3, 0.3);
    c.restore();
    c.save(); c.translate(hop * 0.8, 0); ink(c, P2(`M-22,0 C-25,${-13 - hop} -10,${-17 - hop} -5,${-8 - hop} L0,-2 L2,0Z`), tint(m, -0.12)); c.restore();
    ink(c, P2(`M9,0 q-1,${-7 - hop} 5,${-7 - hop} q5,1 6,${7 + hop}Z`), m, { d: 1 });
  } },

  golem: { color: '#98a69b', w: 39.43, h: 46, top: 50, draw(c, t, m, s) {
    const b = Math.sin(t * 5) * 0.8, sw = Math.sin(t * 5) * 2, dark = tint(m, -0.2);
    c.save(); c.translate(0, b); ink(c, P2(`M9,-35 L21,-31 L26,-17 L24,${-3 + sw} L13,${-1 + sw} L9,-14Z`), dark); c.restore();
    const swing = s.smash > 0 ? -2.3 * Math.sin(Math.min(1, s.smash / 0.4) * Math.PI) : 0;   // lève le bras quand il casse une boîte
    limb(c, t * 0.7, s, 0, 3, () => ink(c, P2('M-13,-13 L-16,0 L-3,0 L-3,-12Z'), dark));
    limb(c, t * 0.7, s, Math.PI, 3, () => ink(c, P2('M3,-13 L3,0 L16,0 L13,-13Z'), tint(m, -0.08)));
    c.save(); c.translate(0, b);
    ink(c, P2('M-17,-13 L-22,-30 L-13,-43 L5,-46 L17,-37 L17,-17 L9,-8 L-9,-8Z'), m, { d: 5 });
    inkLine(c, 'M-9,-30 l5,5 l-2,6 M8,-22 l-4,3 l1,5', 1.3, tint(m, -0.4));
    ink(c, P2('M-21,-31 L-13,-43 L5,-46 L13,-40 Q10,-33 6,-38 Q2,-30 -3,-37 Q-7,-28 -12,-35 Q-16,-27 -21,-31Z'), '#6cbf55', { d: 2 });
    ink(c, P2('M2,-37 L6,-46 L19,-46 L25,-38 L22,-28 L7,-27Z'), tint(m, 0.15));
    inkLine(c, 'M8,-38 L23,-37', 3); c.fillStyle = '#ffb62e'; const eh = s.flee ? 5 : 3.4; c.fillRect(11, -36, 4, eh); c.fillRect(18, -36, 4, eh);
    inkLine(c, 'M11,-30 h9', 1.4);
    c.save(); c.translate(-12, -31); c.rotate(swing); c.translate(12, 31);
    ink(c, P2(`M-20,-33 L-10,-36 L-4,-26 L-7,-15 L-3,${-5 - sw} L-8,${1 - sw} L-21,${1 - sw} L-26,${-8 - sw} L-20,-18Z`), tint(m, 0.08), { d: 4 });
    c.restore();
    ink(c, P2('M-15,-36 q-2,-8 -8,-9 q1,7 5,10Z'), '#8fdc6a', { d: 0, lw: 1.3 }); ink(c, P2('M-14,-36 q0,-10 6,-13 q2,8 -4,13Z'), '#6cbf55', { d: 0, lw: 1.3 });
    c.restore();
  } },

  loup: { color: '#6c839d', w: 44, h: 33, top: 37, draw(c, t, m, s) {
    const jaw = Math.sin(t * 5) * 0.5, far = tint(m, -0.28);
    c.save(); c.translate(-15, -19); c.rotate(Math.sin(t * 7) * 0.18); ink(c, P2('M3,4 C-6,4 -14,-1 -17,-11 C-10,-7 -4,-9 2,-5Z'), tint(m, -0.14), { d: 2 }); c.restore();
    limb(c, t, s, Math.PI, 4, () => ink(c, P2('M-10,-14 L-14,-6 L-12,0 L-6,0 L-7,-6 L-3,-14Z'), far, { d: 0 }));
    limb(c, t, s, 0, 4, () => ink(c, P2('M8,-15 L9,0 L14,0 L14,-15Z'), far, { d: 0 }));
    limb(c, t, s, 0.4, 4, () => ink(c, P2('M-17,-15 C-19,-8 -15,-6 -18,0 L-11,0 L-9,-7 L-6,-15Z'), m, { d: 2 }));
    limb(c, t, s, Math.PI + 0.4, 4, () => ink(c, P2('M3,-15 L4,0 L10,0 L11,-15Z'), m, { d: 2 }));
    ink(c, P2('M-18,-19 C-11,-25 2,-25 12,-25 L15,-12 C5,-8 -7,-10 -15,-10Z'), m, { d: 4 });
    ink(c, P2('M-3,-25 L-1,-31 L4,-28 L7,-35 L11,-30 L18,-27 L17,-15 L13,-10 L9,-14 L5,-9 L3,-15 L-2,-15Z'), '#e7dfcb');
    ink(c, P2('M9,-27 L9,-37 L15,-31 L20,-37 L21,-29 L31,-22 L30,-18 L21,-15 L13,-17Z'), tint(m, 0.14));
    inkLine(c, `M29,-18 L20,${-19 + jaw}`, 1.3); c.fillStyle = '#fff'; c.fill(P2('M27,-18.5 l-1,3 l-2,-3Z M23,-18.8 l-1,3 l-2,-3Z'));
    c.fillStyle = INK; c.fill(ellPath(30, -22, 2, 1.6));
    if (s.flee) eyeBall(c, 19, -25, 2.6, '#ffd34d', s); else ink(c, P2('M17,-26 l6,2 l-5,2Z'), '#ffd34d', { d: 0, lw: 1 });
  } },

  dragon: { color: '#d8573f', w: 86, h: 92, top: 110, draw(c, t, m, s) {
    const f = Math.sin(t * 5), b = Math.sin(t * 3.4), dark = tint(m, -0.2), Y = '#f7c14f', BONE = '#f9dc9b';
    c.save(); c.translate(2, -50); c.rotate(-f * 0.08); ink(c, P2('M0,6 L-10,-42 L8,-32 L20,-48 L26,-26 L44,-30 L18,6Z'), '#cf7f3f', { d: 5 }); inkLine(c, 'M4,2 L8,-30 M8,2 L25,-25', 1.5); c.restore();
    ink(c, P2(`M-22,-28 C-44,-26 -52,-10 -66,${-24 + f * 3} C-64,-1 -42,0 -16,-4Z`), m, { d: 5 });
    ink(c, P2(`M-63,${-20 + f * 3} l-10,-6 l3,-10 l9,6 l7,-5 l0,12Z`), Y, { d: 2 });
    limb(c, t * 0.6, s, 0, 4, () => { ink(c, P2('M8,-18 L8,0 L26,0 L22,-20Z'), dark, { d: 2 }); c.fillStyle = BONE; for (const x of [11, 18]) c.fill(P2(`M${x},0 l3,-5 l3,5Z`)); });
    ink(c, P2('M-32,-16 C-38,-46 -10,-60 10,-52 C26,-44 28,-20 16,-7 C0,-1 -26,-1 -32,-16Z'), m, { d: 7 });
    c.save(); c.translate(0, b * 0.8);
    ink(c, P2('M-2,-46 C10,-56 6,-72 16,-84 L38,-76 C28,-62 32,-44 20,-24 C8,-22 -2,-34 -2,-46Z'), m, { d: 5 });
    ink(c, P2('M20,-9 C32,-32 28,-56 38,-73 L30,-77 C18,-58 18,-36 8,-10Z'), BONE);
    inkLine(c, 'M11,-16 L23,-15 M15,-27 L28,-26 M18,-38 L30,-38 M20,-49 L31,-50 M23,-60 L33,-62', 1.3, '#a8763d');
    ink(c, P2('M15,-88 L-2,-104 Q14,-104 24,-94Z M24,-92 L14,-112 Q30,-108 33,-94Z'), BONE, { d: 2 });
    const j = s.charging ? 7 : b * 1.5;      // gueule ouverte juste avant de cracher
    ink(c, P2(`M22,-74 L52,${-66 + j} L56,${-71 + j} L34,-80Z`), dark, { d: 2 });
    if (s.charging) { c.fillStyle = '#ff9a3c'; c.fill(ellPath(54, -70, 6.5, 6.5)); c.fillStyle = '#fff3b0'; c.fill(ellPath(54, -70, 3.5, 3.5)); }
    ink(c, P2('M14,-80 C13,-96 30,-99 42,-91 L60,-86 C66,-83 65,-76 60,-74 L36,-72 C24,-68 15,-72 14,-80Z'), m, { d: 4 });
    c.fillStyle = '#fff'; c.fill(P2('M56,-74 l-2,5 l-3,-5Z M48,-73.5 l-2,5 l-3,-5Z M40,-73 l-2,4 l-3,-4Z')); c.fillStyle = INK; c.fill(ellPath(59, -83, 1.6, 1.2));
    ink(c, P2('M28,-88 L41,-85 L31,-80Z'), '#ffe15c', { d: 0, lw: 1.4 }); c.fillStyle = INK; c.fill(ellPath(34.5, -84.3, 1.4, 2.6)); inkLine(c, 'M26,-91 L42,-86', 2.8);
    c.restore();
    for (let i = 0; i < 4; i++) ink(c, P2(`M${-30 + i * 9},${-39 - i * 5} l2,-10 l7,5Z`), Y, { d: 0, lw: 1.4 });
    c.save(); c.translate(-10, -44); c.rotate(f * 0.12); ink(c, P2('M10,6 C-2,-22 -16,-38 -40,-48 L-36,-30 L-50,-24 L-36,-14 L-42,0 L-24,2 L-18,12Z'), '#f2a154', { d: 6 }); inkLine(c, 'M8,4 L-36,-30 M4,6 L-36,-14 M0,8 L-24,2', 1.6); c.restore();
    limb(c, t * 0.6, s, Math.PI, 4, () => { ink(c, P2('M-32,-8 C-34,-26 -10,-28 -6,-12 L-3,0 L-28,0Z'), m, { d: 4 }); c.fillStyle = BONE; for (const x of [-26, -18, -10]) c.fill(P2(`M${x},0 l3,-5 l3,5Z`)); });
  } },
};
// Anciens noms d'apparence, toujours acceptés
const LOOK_ALIASES = { blob: 'dodo', armored: 'crabe', brute: 'golem', boss: 'dragon' };

// ================================================================ Le bouffon (joueur et clone)
// a / b = les deux couleurs du costume et du chapeau
const JESTER_COLORS = {
  player: { a: '#e0332f', b: '#38343f', skin: '#ffd7b5', cheek: '#ff9c86', glove: '#fff8ea', pompom: '#ffffff', gold: '#ffc94d' },
  clone:  { a: '#9b59d0', b: '#38343f', skin: '#e6d6ff', cheek: '#c79bf0', glove: '#f3eaff', pompom: '#d9b3ff', gold: '#d9b3ff' },
};

const Jester = {
  // Pieds en (0,0), regard vers la droite. t = horloge de course, time = temps du jeu.
  // s = { walk, air, rising }
  draw(c, t, time, C, s) {
    const breath = s.walk ? -Math.abs(Math.sin(t * 10)) * 1.4 : Math.sin(time * 3) * 0.4;
    const swing = s.walk ? Math.sin(t * 10) : 0;
    const shoe = (x, col) => ink(c, P2(`M${x - 3},-8 L${x - 3.4},-2.6 Q${x - 3.6},0 ${x - 1},0 L${x + 3.5},0 Q${x + 8},-0.6 ${x + 7},-5.4 Q${x + 5.4},-3 ${x + 2.6},-3.4 L${x + 2.6},-8Z`), col, { d: 1.2, lw: 1.4 });
    const leg = (x, col, phase, airX, airY, rot) => {
      if (s.air) { c.save(); c.translate(airX, airY); c.translate(x, -7); c.rotate(rot); c.translate(-x, 7); shoe(x, col); c.restore(); }
      else limb(c, t, s, phase, 3.4, () => shoe(x, col));
    };
    // bras : pivote à l'épaule, manche puis gant
    const arm = (x, col, angle) => {
      c.save(); c.translate(x, -15.5 + breath); c.rotate(angle);
      ink(c, P2('M-2.4,-1 Q0,-3 2.4,-1 L2.8,5.5 L-2.8,5.5Z'), col, { d: 1.2, lw: 1.4 });
      ink(c, ellPath(0, 7, 2.7, 2.5), C.glove, { d: 0, lw: 1.3 }); c.restore();
    };
    const armUp = s.rising ? 2.5 : 1.9;

    arm(5.5, C.b, s.air ? -armUp : -0.35 - swing * 0.8);
    leg(4, C.b, Math.PI, 1, -1.5, s.rising ? -0.5 : 0.25);
    leg(-3.5, C.a, 0, -1, -0.5, s.rising ? 0.6 : -0.1);

    c.save(); c.translate(0, breath);
    // costume : moitié / moitié, losange aux couleurs inversées
    const body = P2('M-7,-17 L7,-17 Q9.4,-10 8.4,-6 Q0,-3.4 -8.4,-6 Q-9.4,-10 -7,-17Z');
    c.save(); c.clip(body);
    c.fillStyle = C.a; c.fillRect(-12, -20, 12, 20); c.fillStyle = C.b; c.fillRect(0, -20, 12, 20);
    c.fillStyle = C.b; c.fill(P2('M0,-13 L0,-5.4 L-3.4,-9.2Z')); c.fillStyle = C.a; c.fill(P2('M0,-13 L3.4,-9.2 L0,-5.4Z'));
    c.restore();
    ink(c, body, 'rgba(0,0,0,0)', { d: 2 });
    // collerette
    [[-9, C.b], [-3, C.a], [3, C.b]].forEach(([x, col]) => ink(c, P2(`M${x},-17.5 h6 l-3,5.6Z`), col, { d: 0, lw: 1.3 }));
    c.fillStyle = C.gold; for (const x of [-6, 0, 6]) c.fill(ellPath(x, -11.6, 1.2, 1.2));

    // tête
    ink(c, P2('M-8.4,-24 C-8.6,-30 8.8,-30 9,-24 C9.2,-18.6 5,-16 0.4,-16 C-4.6,-16 -8.2,-18.6 -8.4,-24Z'), C.skin, { d: 2 });
    c.fillStyle = C.cheek; c.fill(ellPath(-3, -19.6, 1.9, 1.3)); c.fill(ellPath(7, -19.8, 1.5, 1.3));
    const blink = !s.air && time % 3.4 < 0.12;
    for (const x of [0.4, 6]) {
      if (blink) { inkLine(c, `M${x - 1.6},-22.6 h3.2`, 1.3); continue; }
      c.fillStyle = INK; c.fill(ellPath(x, -22.8, 1.5, 2.2)); c.fillStyle = '#fff'; c.fill(ellPath(x + 0.5, -23.6, 0.6, 0.7));
    }
    if (s.air) { c.fillStyle = INK; c.fill(ellPath(3.4, -18.4, 1.5, 1.5)); }
    else inkLine(c, 'M0.2,-19 Q3.6,-16.8 6.6,-19.4', 1.2);

    c.translate(0.3, -28);
    this.hat(c, C, s.walk ? Math.sin(t * 10) * 1.6 : s.air ? (s.rising ? 1.5 : -1.5) : Math.sin(time * 3) * 0.7, s.air ? (s.rising ? 3 : -3) : 0);
    c.restore();

    arm(-5.5, C.a, s.air ? armUp : 0.35 + swing * 0.8);
  },

  // Trois branches relevées ; lift : les pompons traînent vers le bas en montant, vers le haut en tombant
  hat(c, C, sway, lift) {
    const back = [-17 + sway, -7 + lift], front = [18 + sway * 0.6, -9 + lift], top = [-10 + sway * 1.4, -22 + lift * 0.6];
    ink(c, P2(`M-2,-3 Q-9,-20 ${back} Q-12,-6 -9,-1Z`), C.b, { d: 2 });
    ink(c, P2(`M1,-3 Q13,-22 ${front} Q12,-7 9,-1Z`), C.a, { d: 2 });
    const mid = P2(`M-6,-3 Q-4,-15 ${top} C-1,-25 6,-13 5,-3Z`);
    c.save(); c.clip(mid); c.fillStyle = C.a; c.fillRect(-20, -34, 32, 34); c.fillStyle = C.b;
    for (let j = 0; j < 6; j++) for (let i = -3; i < 3; i++) c.fill(P2(`M${i * 6},${-5 - j * 6} l3,3 l-3,3 l-3,-3Z`));
    c.restore();
    ink(c, mid, 'rgba(0,0,0,0)', { d: 2 });
    ink(c, rrPath(-10, -4, 20.5, 6, 3), C.b, { d: 1.4 });
    c.fillStyle = C.a; c.fillRect(-8, -0.6, 16.5, 1.3);
    for (const [x, y] of [back, front, top]) ink(c, ellPath(x, y, 3, 3), C.pompom, { d: 1.2, lw: 1.4 });
  },

  // Dessin transparent d'un seul bloc (invisibilité, clone à placer) : sans ça, les formes
  // superposées se verraient les unes à travers les autres.
  faded(ctx, draw) {
    const W = 72, H = 84, ox = 36, oy = 72, k = JUNGLE_RES;
    if (!this.pad) { this.pad = document.createElement('canvas'); this.pad.width = W * k; this.pad.height = H * k; }
    const c = this.pad.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W * k, H * k); c.setTransform(k, 0, 0, k, ox * k, oy * k);
    draw(c);
    ctx.drawImage(this.pad, -ox, -oy, W, H);
  },
  halo(c, r, rgb, a) {
    const g = c.createRadialGradient(0, -18, r * 0.3, 0, -18, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.fill(ellPath(0, -18, r, r));
  },
};


// ================================================================ Emblème de maîtrise
// L'émote que le crabe affiche au-dessus de sa tête quand un couteau rebondit sur lui :
// gemme turquoise et ailes dorées qui se déploient.
const Emote = {
  duration: 3,     // secondes à l'écran
  scale: 0.7,      // taille de l'emblème
  size: 130,       // côté de l'image de travail
  pad: null,

  // Centre de l'emblème en (0,0). left = temps restant, time = temps du jeu.
  draw(ctx, left, time) {
    const age = this.duration - left, k = 3;
    const pop = clamp(age / 0.5, 0, 1) - 1;
    const grow = 1 + 2.7 * pop ** 3 + 1.7 * pop ** 2;             // surgit en dépassant un peu sa taille
    const open = 1 - (1 - clamp((age - 0.2) / 0.65, 0, 1)) ** 3;    // déploiement des ailes
    const out = clamp(left / 0.5, 0, 1);                           // disparition
    if (!this.pad) { this.pad = document.createElement('canvas'); this.pad.width = this.pad.height = this.size * k; }
    const c = this.pad.getContext('2d'), h = this.size / 2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.size * k, this.size * k);
    c.setTransform(k, 0, 0, k, h * k, h * k);
    this.rays(c, time, open);
    this.crest(c, age, open);

    ctx.save();
    ctx.scale(this.scale, this.scale);
    ctx.save();
    ctx.translate(0, Math.sin(age * 2.5) * 1.5 - (1 - out) * 10);
    ctx.scale(grow, grow);
    ctx.globalAlpha *= out;
    ctx.drawImage(this.pad, -h, -h, this.size, this.size);
    ctx.restore();

    if (age < 0.8) {   // onde de choc à l'apparition
      const q = age / 0.8;
      ctx.strokeStyle = `rgba(190,255,246,${1 - q})`; ctx.lineWidth = 5 * (1 - q) + 0.5;
      ctx.stroke(ellPath(0, 0, 14 + q * 46, 14 + q * 46));
    }
    ctx.restore();
  },

  rays(c, time, open) {
    const g = c.createRadialGradient(0, 0, 6, 0, 0, 50);
    g.addColorStop(0, 'rgba(150,255,240,0.85)'); g.addColorStop(0.5, 'rgba(60,205,215,0.4)'); g.addColorStop(1, 'rgba(60,205,215,0)');
    c.fillStyle = g; c.fill(ellPath(0, 0, 50, 50));
    c.save(); c.rotate(time * 0.3);
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 ? 42 : 56) * open;
      c.rotate(Math.PI / 5); c.fill(P2(`M-5,0 L0,${-r} L5,0Z`));
    }
    c.restore();
  },

  crest(c, age, open) {
    const GOLD = '#f2b83c', LIGHT = '#ffdf83';
    const feather = P2('M0,3 C6,-9 22,-15 39,-13 C35,-3 19,7 2,8Z');
    for (const d of [-1, 1]) {
      // ailes : trois plumes, la plus longue en haut
      [[0.45, 0.62, tint(GOLD, -0.22)], [0.03, 0.82, GOLD], [-0.42, 1, LIGHT]].forEach(([a, s, col]) => {
        c.save(); c.scale(d, 1); c.translate(8, 2); c.rotate(a * open + (1 - open) * 1.2); c.scale(s * (0.4 + 0.6 * open), s);
        ink(c, feather, col, { d: 2.4, lw: 1.7 / s }); inkLine(c, 'M8,2 Q20,-6 32,-9', 1.1, 'rgba(120,70,10,0.6)');
        c.restore();
      });
    }
    // monture dorée
    ink(c, P2('M0,-22 L7,-15 L17,-13 L15,8 L6,17 L0,28 L-6,17 L-15,8 L-17,-13 L-7,-15Z'), GOLD, { d: 3 });
    // gemme taillée
    const gem = P2('M0,-15 L11,-8 L10,6 L0,18 L-10,6 L-11,-8Z');
    ink(c, gem, '#22b8bd', { d: 0 });
    c.save(); c.clip(gem);
    c.fillStyle = '#8ff5e6'; c.fill(P2('M0,-15 L-11,-8 L-5,-5Z M0,-15 L-5,-5 L5,-5Z'));
    c.fillStyle = '#4fdcd6'; c.fill(P2('M-11,-8 L-5,-5 L-5,4 L-10,6Z M-5,-5 L5,-5 L5,4 L-5,4Z'));
    c.fillStyle = '#137f93'; c.fill(P2('M5,4 L10,6 L0,18Z'));
    const x = -26 + ((age * 0.65) % 1.3) * 50;     // reflet qui balaie la gemme
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill(P2(`M${x},-18 h6 l-12,40 h-6Z`));
    c.restore();
    inkLine(c, 'M-11,-8 L-5,-5 L5,-5 L11,-8 M-5,-5 L-5,4 L5,4 L5,-5 M-5,4 L-10,6 M5,4 L10,6 M-5,4 L0,18 L5,4', 0.7, 'rgba(8,60,75,0.7)');
    c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke(gem);
  },
};
