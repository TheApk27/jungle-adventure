'use strict';
// Chargement d'un niveau ASCII + tuiles + mécanismes (canaux, portes, cibles, plaques).

const TILE = 32;

// Légende par défaut. Chaque niveau peut la compléter / la surcharger via `legend`.
const DEFAULT_LEGEND = {
  '.': null,
  ' ': null,
  '#': { type: 'solid' },
  '-': { type: 'oneway' },            // plateforme traversable par dessous
  '^': { type: 'spikes' },            // pics posés sur le sol
  'v': { type: 'spikepit' },          // fosse à pics enfoncée dans le sol (on tombe dedans)
  '|': { type: 'stopper' },           // limite de patrouille : demi-tour des ennemis, sauf s'ils fuient
  '@': { type: 'player' },
  '*': { type: 'goal' },
  '%': { type: 'bush' },              // buisson : on y est caché
  'w': { type: 'ward' },              // ward jaune : voit autour d'elle
  'W': { type: 'ward', reveal: true },   // ward rose : voit aussi les invisibles
  'M': { type: 'chat' },              // matou borgne embusqué dans un buisson
  // Ennemis (types définis dans enemies.js)
  'D': { type: 'enemy', kind: 'dodo' },
  'L': { type: 'enemy', kind: 'loup' },
  'C': { type: 'enemy', kind: 'crabe' },
  'O': { type: 'enemy', kind: 'crapaud' },
  'G': { type: 'enemy', kind: 'golem' },
  'B': { type: 'enemy', kind: 'dragon' },
};

const NAMED_COLORS = {
  rouge: '#e74c3c', bleu: '#3498db', vert: '#2ecc71', jaune: '#f1c40f', violet: '#9b59b6',
  orange: '#e67e22', rose: '#ff6fb5', cyan: '#1abc9c', blanc: '#ecf0f1',
};
const CHANNEL_PALETTE = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ff6fb5'];

// Entrée de légende d'un niveau, complétée :
//  - caractère par défaut : on ne change que les propriétés données → D: { speed: 120 }
//  - nouvelle lettre avec `kind` : c'est un ennemi                  → f: { kind: 'dodo', speed: 120 }
function resolveLegendEntry(entry, base) {
  if (!entry) return entry;
  if (base && (!entry.type || entry.type === base.type)) return Object.assign({}, base, entry);
  if (!entry.type && entry.kind) return Object.assign({ type: 'enemy' }, entry);
  return entry;
}

class Level {
  constructor(def, index) {
    this.def = def || {};
    this.index = index;
    this.name = this.def.name || `Niveau ${index + 1}`;
    this.hint = this.def.hint || '';
    this.warnings = [];
    this.channels = {};
    this.doors = [];
    this.targets = [];
    this.plates = [];
    this.enemySpawns = [];
    this.wards = [];
    this.cats = [];
    this.bushes = [];
    this.start = null;
    this.goal = null;

    const legend = Object.assign({}, DEFAULT_LEGEND);
    const custom = this.def.legend || {};
    for (const ch of Object.keys(custom)) legend[ch] = resolveLegendEntry(custom[ch], DEFAULT_LEGEND[ch]);
    const rows = Array.isArray(this.def.map) ? this.def.map : [];
    this.h = rows.length;
    this.w = rows.reduce((m, r) => Math.max(m, r.length), 0);
    this.tiles = [];
    const unknown = new Set();
    for (let y = 0; y < this.h; y++) {
      const line = [];
      for (let x = 0; x < this.w; x++) {
        const ch = rows[y][x] !== undefined ? rows[y][x] : '.';
        let e = legend[ch];
        if (e === undefined) { unknown.add(ch); e = null; }
        line.push(e ? this.makeTile(e, x, y, ch) : null);
      }
      this.tiles.push(line);
    }
    if (unknown.size) this.warnings.push(`Caractères inconnus : ${[...unknown].map(c => `"${c}"`).join(' ')}`);
    if (!this.start) { this.warnings.push('Pas de point de départ "@"'); this.start = { x: 0, y: 0 }; }

    this.pixelW = this.w * TILE;
    this.pixelH = this.h * TILE;

    this.numberBushes();
    this.updateMechanisms(0, []);
    for (const d of this.doors) d.anim = d.solid ? 1 : 0;
  }

  makeTile(e, x, y, ch) {
    switch (e.type) {
      case 'solid': case 'oneway': case 'spikes': case 'spikepit': case 'stopper':
        return { type: e.type, x, y };
      case 'player':
        this.start = { x: x * TILE, y: y * TILE };
        return null;
      case 'goal':
        this.goal = { x: x * TILE, y: y * TILE, w: TILE, h: TILE };
        return null;
      case 'bush': return this.addBush(x, y);
      case 'ward':
        this.wards.push(new Ward(x, y, e));
        return e.bush ? this.addBush(x, y) : null;     // bush: true = ward cachée dans un buisson
      case 'chat':
        this.cats.push(new AmbushCat(x, y, e));
        return this.addBush(x, y);
      case 'enemy':
        this.enemySpawns.push({ x: x * TILE, y: y * TILE, opts: e });
        return null;
      case 'door': case 'bridge': case 'sol': {
        const chans = [].concat(e.channel || 'defaut');
        chans.forEach(c => this.registerChannel(c, e.color));
        const t = { type: 'door', style: e.type, x, y, channels: chans,
                    // inverted : plein quand le canal est actif (toujours pour un pont, par défaut pour un sol)
                    inverted: e.type === 'bridge' || (e.type === 'sol') !== !!e.inverted, solid: true, anim: 1 };
        this.doors.push(t);
        return t;
      }
      case 'target': {
        const c = e.channel || 'defaut';
        this.registerChannel(c, e.color);
        const t = { type: 'target', x, y, channel: c, mode: e.mode || 'toggle',
                    time: e.time || 3, on: !!e.startOn, timer: 0, flash: 0 };
        if (t.on && t.mode === 'timer') t.timer = t.time;
        this.targets.push(t);
        return t;
      }
      case 'plate': {
        const c = e.channel || 'defaut';
        this.registerChannel(c, e.color);
        let latency = e.latency === undefined ? 0 : e.latency;
        if (!Number.isFinite(latency) || latency < 0) {
          const w = `Plaque "${ch}" : latency doit être un nombre de secondes (ex. 2)`;
          if (!this.warnings.includes(w)) this.warnings.push(w);
          latency = 0;
        }
        // latency : secondes pendant lesquelles la plaque reste active une fois quittée
        const t = { type: 'plate', x, y, channel: c, pressed: false, latency, timer: 0 };
        this.plates.push(t);
        return t;
      }
      default:
        this.warnings.push(e.type
          ? `Type inconnu "${e.type}" pour le caractère "${ch}"`
          : `Légende "${ch}" : il manque "type" (ou "kind" pour un ennemi)`);
        return null;
    }
  }

  addBush(x, y) {
    const t = { type: 'bush', x, y, id: 0 };
    this.bushes.push(t);
    return t;
  }

  // Les cases de buisson qui se touchent forment un seul buisson (même numéro)
  numberBushes() {
    let id = 0;
    for (const b of this.bushes) {
      if (b.id) continue;
      const todo = [b]; b.id = ++id;
      while (todo.length) {
        const q = todo.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this.tileAt(q.x + dx, q.y + dy);
          if (n && n.type === 'bush' && !n.id) { n.id = id; todo.push(n); }
        }
      }
    }
    for (const w of [...this.wards, ...this.cats]) w.bush = this.bushAt(w);
  }

  // Numéro du buisson où se trouve le milieu du corps (0 = aucun)
  bushAt(b) {
    const t = this.tileAt(Math.floor(centerX(b) / TILE), Math.floor(centerY(b) / TILE));
    return t && t.type === 'bush' ? t.id : 0;
  }

  // Distance libre depuis (x, y) dans la direction (ax, ay) de longueur 1, au plus max.
  // onHit(tx, ty) est appelé avec la case qui arrête le rayon, s'il y en a une.
  rayDist(x, y, ax, ay, max, onHit) {
    let tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (this.isSolid(tx, ty, 'sight')) return 0;
    const sx = ax > 0 ? 1 : -1, sy = ay > 0 ? 1 : -1;
    let nx = ax ? ((tx + (ax > 0 ? 1 : 0)) * TILE - x) / ax : Infinity;
    let ny = ay ? ((ty + (ay > 0 ? 1 : 0)) * TILE - y) / ay : Infinity;
    const ix = ax ? TILE / Math.abs(ax) : Infinity, iy = ay ? TILE / Math.abs(ay) : Infinity;
    for (;;) {
      let d;
      if (nx < ny) { d = nx; nx += ix; tx += sx; } else { d = ny; ny += iy; ty += sy; }
      if (d >= max) return max;
      if (this.isSolid(tx, ty, 'sight')) { if (onHit) onHit(tx, ty); return d; }
    }
  }

  registerChannel(name, color) {
    let c = this.channels[name];
    if (!c) {
      c = this.channels[name] = {
        active: false,
        color: NAMED_COLORS[name] || CHANNEL_PALETTE[Object.keys(this.channels).length % CHANNEL_PALETTE.length],
      };
    }
    if (color) c.color = color;
    return c;
  }

  tileAt(tx, ty) {
    if (ty < 0 || ty >= this.h || tx < 0 || tx >= this.w) return null;
    return this.tiles[ty][tx];
  }

  // who : 'player' | 'enemy' | 'box' | 'knife'
  isSolid(tx, ty, who) {
    if (tx < 0 || tx >= this.w) return true;      // murs invisibles à gauche/droite
    if (ty < 0 || ty >= this.h) return false;     // ciel ouvert en haut, vide en bas
    const t = this.tiles[ty][tx];
    if (!t) return false;
    switch (t.type) {
      case 'solid': case 'target': return true;
      case 'door': return t.solid;
      default: return false;
    }
  }

  // Limite de patrouille : une ligne sans épaisseur au milieu de la case "|".
  // Renvoie sa position x si un corps dont le bord avant passe de x0 à x1 la franchit, sinon null.
  patrolLine(x0, x1, top, bottom) {
    const tx0 = Math.floor(Math.min(x0, x1) / TILE), tx1 = Math.floor(Math.max(x0, x1) / TILE);
    const ty0 = Math.floor(top / TILE), ty1 = Math.floor((bottom - 0.01) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = this.tileAt(tx, ty);
        if (!t || t.type !== 'stopper') continue;
        const lx = (tx + 0.5) * TILE;
        if (x1 > x0 ? (x0 <= lx && x1 > lx) : (x0 >= lx && x1 < lx)) return lx;
      }
    }
    return null;
  }

  // Les plaques arrêtent les monstres, même en fuite : bord de la plaque franchi entre x0 et x1, sinon null.
  // Elles barrent aussi l'air au-dessus, jusqu'au prochain bloc ou plateforme : on ne saute pas par-dessus.
  plateEdge(x0, x1, top, bottom) {
    const right = x1 > x0, tx = Math.floor(x1 / TILE), edge = (right ? tx : tx + 1) * TILE;
    if (right ? !(x0 <= edge && x1 > edge) : !(x0 >= edge && x1 < edge)) return null;
    const feet = Math.floor((bottom - 0.01) / TILE);
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty < this.h; ty++) {
      const t = this.tileAt(tx, ty);
      if (t && t.type === 'plate') return edge;
      if (ty >= feet && (this.isSolid(tx, ty, 'enemy') || this.isOneWay(tx, ty))) return null;
    }
    return null;
  }

  isOneWay(tx, ty) {
    const t = this.tileAt(tx, ty);
    return !!t && t.type === 'oneway';
  }

  touchesSpikes(b) {
    const x0 = Math.floor(b.x / TILE), x1 = Math.floor((b.x + b.w - 0.01) / TILE);
    const y0 = Math.floor(b.y / TILE), y1 = Math.floor((b.y + b.h - 0.01) / TILE);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = this.tileAt(x, y);
        if (t && t.type === 'spikes') {
          const s = { x: x * TILE + 4, y: y * TILE + TILE * 0.45, w: TILE - 8, h: TILE * 0.55 };
          if (overlap(b, s)) return true;
        } else if (t && t.type === 'spikepit') {
          // Il faut vraiment tomber dedans : effleurer le bord en marchant ne tue pas
          const s = { x: x * TILE + 3, y: y * TILE + 12, w: TILE - 6, h: TILE - 12 };
          if (overlap(b, s)) return true;
        }
      }
    }
    return false;
  }

  hitTarget(t) {
    t.flash = 0.3;
    if (t.mode === 'once') t.on = true;
    else if (t.mode === 'timer') { t.on = true; t.timer = t.time; }
    else t.on = !t.on;
  }

  // Met à jour plaques / cibles / canaux / portes. Renvoie true si une porte a bougé.
  updateMechanisms(dt, bodies) {
    for (const p of this.plates) {
      const r = { x: p.x * TILE + 2, y: p.y * TILE + TILE - 10, w: TILE - 4, h: 10 };
      p.pressed = bodies.some(b => overlap(b, r));
      p.timer = p.pressed ? p.latency : Math.max(0, p.timer - dt);
    }
    for (const t of this.targets) {
      t.flash = Math.max(0, t.flash - dt);
      if (t.mode === 'timer' && t.on) {
        t.timer -= dt;
        if (t.timer <= 0) t.on = false;
      }
    }
    for (const k in this.channels) this.channels[k].active = false;
    for (const p of this.plates) if (p.pressed || p.timer > 0) this.channels[p.channel].active = true;
    for (const t of this.targets) if (t.on) this.channels[t.channel].active = true;

    let changed = false;
    for (const d of this.doors) {
      const act = d.channels.every(c => this.channels[c].active);
      const wantSolid = d.inverted ? act : !act;
      if (wantSolid && !d.solid) {
        // On ne referme pas une porte sur quelqu'un
        const r = { x: d.x * TILE, y: d.y * TILE, w: TILE, h: TILE };
        if (!bodies.some(b => overlap(b, r))) { d.solid = true; changed = true; }
      } else if (!wantSolid && d.solid) {
        d.solid = false;
        changed = true;
      }
      d.anim = approach(d.anim, d.solid ? 1 : 0, dt * 6);
    }
    return changed;
  }
}
