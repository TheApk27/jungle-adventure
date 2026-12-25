'use strict';
// Infiltration : champs de vision, buissons, wards et obscurité.

// ================================================================ Champs de vision
// Un regard = { x, y, r, dir, half } : r en pixels, dir = -1 / 1, half = demi-angle (absent = tout autour).
// Seuls les blocs pleins et les portes fermées arrêtent le regard, pas les plateformes ni les buissons.
const Vision = {
  // Regard d'un monstre, vers l'avant
  ofEnemy(e) {
    return { x: centerX(e), y: e.y + e.h * 0.3, r: e.sight * TILE, dir: e.face, half: e.sightAngle * Math.PI / 360 };
  },
  // Zone ronde d'un crapaud ou d'une ward
  around(o, tiles) { return { x: centerX(o), y: centerY(o), r: tiles * TILE }; },

  hits(L, v, px, py) {
    const dx = px - v.x, dy = py - v.y, d = Math.hypot(dx, dy);
    if (d > v.r) return false;
    if (d < 1) return true;
    if (v.half !== undefined && Math.abs(Math.atan2(dy, dx * v.dir)) > v.half) return false;
    return L.rayDist(v.x, v.y, dx / d, dy / d, d) >= d - 0.5;
  },
  // Un corps est vu si sa tête, son milieu ou ses pieds sont dans la zone
  sees(L, v, b) {
    return [b.y + 4, centerY(b), b.y + b.h - 4].some(y => this.hits(L, v, centerX(b), y));
  },

  // Dessine exactement la zone surveillée, découpée par les murs
  draw(ctx, L, v, rgb, alert) {
    const a0 = v.half === undefined ? 0 : (v.dir > 0 ? 0 : Math.PI) - v.half;
    const a1 = v.half === undefined ? Math.PI * 2 : a0 + 2 * v.half;
    const n = Math.max(12, Math.ceil((a1 - a0) * 28)), p = new Path2D();
    if (v.half !== undefined) p.moveTo(v.x, v.y);
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n, d = L.rayDist(v.x, v.y, Math.cos(a), Math.sin(a), v.r);
      p.lineTo(v.x + Math.cos(a) * d, v.y + Math.sin(a) * d);
    }
    p.closePath();
    const g = ctx.createRadialGradient(v.x, v.y, 4, v.x, v.y, v.r), c = alert ? '255,60,60' : rgb;
    g.addColorStop(0, `rgba(${c},${alert ? 0.6 : 0.5})`); g.addColorStop(1, `rgba(${c},${alert ? 0.32 : 0.22})`);
    ctx.fillStyle = g; ctx.fill(p);
    ctx.strokeStyle = `rgba(${c},0.75)`; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke(p);
  },
};

// ================================================================ Wards
// Jaune : voit les personnages visibles. Rose (`reveal: true`) : voit aussi les invisibles et les boîtes armées.
class Ward {
  constructor(tx, ty, o) {
    this.w = 14; this.h = 26;
    this.x = tx * TILE + (TILE - this.w) / 2;
    this.y = ty * TILE + TILE - this.h;
    this.radius = o.radius ?? 4;
    this.reveal = !!o.reveal;
    this.hp = o.hp ?? 1;            // couteaux nécessaires pour la détruire, 0 = indestructible
    this.breakable = this.hp > 0;
    this.bush = 0;                  // numéro du buisson où elle se trouve (0 = aucun)
    this.alive = true;
    this.seeing = false;
    this.hurt = 0;
  }
  // Peut-elle voir ce personnage ? Un buisson protège, sauf si la ward est dans le même.
  detects(L, ch) {
    if (ch.bush && ch.bush !== this.bush) return false;
    if (ch.invis > 0 && !this.reveal) return false;
    return Vision.sees(L, Vision.around(this, this.radius), ch);
  }
}

const WardArt = {
  rgb(w) { return w.reveal ? '255,95,175' : '255,215,90'; },
  // Totem de bois surmonté d'un œil lumineux
  draw(ctx, w, time) {
    const col = w.hurt > 0 ? '#ffffff' : w.reveal ? '#ff5faf' : '#ffd34d', bob = Math.sin(time * 2.5 + w.x) * 1.2;
    ctx.save();
    ctx.translate(centerX(w), w.y + w.h);
    ink(ctx, P2('M-3.5,1 L-2.6,-13 L2.6,-13 L3.5,1Z'), '#8a5d3b', { d: 1.4, lw: 1.5 });
    ink(ctx, P2('M-7,1 Q-6,-5 0,-5 Q6,-5 7,1Z'), '#93a08c', { d: 1.4, lw: 1.5 });
    ctx.translate(0, -21 + bob);
    ctx.fillStyle = `rgba(${this.rgb(w)},0.35)`; ctx.fill(ellPath(0, 0, 13, 13));
    if (w.reveal) for (const d of [-1, 1]) { ctx.save(); ctx.scale(d, 1); ink(ctx, P2('M5,-3 L14,-10 L12,0 L5,4Z'), tint(col, -0.2), { d: 1, lw: 1.4 }); ctx.restore(); }
    ink(ctx, P2('M0,-10 Q9,-7 8,1 Q6,8 0,10 Q-6,8 -8,1 Q-9,-7 0,-10Z'), col, { d: 2, lw: 1.6 });
    ink(ctx, ellPath(0, 0, 5.4, w.seeing ? 5 : 3.4), '#fff', { d: 0, lw: 1.2 });
    ctx.fillStyle = w.seeing ? '#e02020' : INK; ctx.fill(ellPath(0, 0, 2.2, w.seeing ? 3 : 2.4));
    ctx.restore();
  },
};

// ================================================================ Buissons
const BushArt = {
  W: 60, H: 62, imgs: null,       // quatre touffes préparées à l'avance, pieds au centre du bas
  bake() {
    this.imgs = [0, 1, 2, 3].map(s => bakeImage(this.W, this.H, c => {
      c.translate(this.W / 2, this.H - 6);
      const greens = ['#2f7d43', '#3f9a4c', '#57b457', '#7ccf58'];
      for (let i = 0; i < 11; i++) {
        const x = -16 + (i * 7 % 11) * 3.2, row = i < 4 ? 0 : i < 8 ? 1 : 2;
        const h = [46, 38, 27][row] * (0.86 + rnd(s, i) * 0.26), lean = (rnd(s, i, 3) - 0.5) * 20, w = 4.6 + rnd(s, i, 5) * 1.6;
        const p = P2(`M${x - w},2 Q${x - w + lean * 0.2},${-h * 0.6} ${x + lean},${-h} Q${x + w + lean * 0.35},${-h * 0.5} ${x + w},2Z`);
        ink(c, p, greens[row + (rnd(s, i, 7) > 0.6 ? 1 : 0)], { d: 1.6, lw: 1.5 });
      }
    }));
  },
  // inside = quelqu'un s'y cache : on le voit au travers, et l'herbe bouge s'il marche
  draw(ctx, t, time, inside, stir) {
    if (!this.imgs) this.bake();
    const sway = Math.sin(time * 1.6 + t.x * 0.9) * 0.035 + (stir ? Math.sin(time * 22 + t.x) * 0.07 : 0);
    ctx.save();
    ctx.translate(t.x * TILE + TILE / 2, t.y * TILE + TILE);
    ctx.transform(1, 0, sway, 1, 0, 0);
    if (inside) ctx.globalAlpha = 0.62;
    ctx.drawImage(this.imgs[Math.floor(rnd(t.x, t.y) * 4)], -this.W / 2, -this.H + 6, this.W, this.H);
    ctx.restore();
  },
};

// ================================================================ Obscurité
const Darkness = {
  pad: null, glow: null,         // demi-résolution : l'obscurité, et une lumière à la fois

  // Ce qu'une lumière éclaire : l'espace libre jusqu'aux murs, plus les blocs qu'elle touche
  litArea(L, l) {
    const p = new Path2D();
    if (L.isSolid(Math.floor(l.x / TILE), Math.floor(l.y / TILE), 'sight')) { p.arc(l.x, l.y, l.r, 0, Math.PI * 2); return p; }
    const n = 360, walls = new Set();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, ax = Math.cos(a), ay = Math.sin(a);
      const d = L.rayDist(l.x, l.y, ax, ay, l.r, (tx, ty) => walls.add(tx + ',' + ty));
      p.lineTo(l.x + ax * d, l.y + ay * d);
    }
    p.closePath();
    for (const w of walls) { const [tx, ty] = w.split(',').map(Number); p.rect(tx * TILE - 1, ty * TILE - 3, TILE + 2, TILE + 4); }
    return p;
  },

  // lights = [{ x, y, r }] en coordonnées du niveau, cam = coin haut gauche de la vue,
  // opacity = opacité du noir, de 0 à 1
  draw(ctx, L, lights, cam, opacity) {
    const make = () => Object.assign(document.createElement('canvas'), { width: VIEW_W / 2, height: VIEW_H / 2 });
    if (!this.pad) { this.pad = make(); this.glow = make(); }
    const c = this.pad.getContext('2d'), k = this.glow.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'copy';
    c.fillStyle = `rgba(0,0,0,${opacity})`; c.fillRect(0, 0, this.pad.width, this.pad.height);
    c.globalCompositeOperation = 'destination-out';
    c.filter = 'blur(2px)';      // adoucit le bord des ombres
    for (const l of lights) {
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.clearRect(0, 0, this.glow.width, this.glow.height);
      k.setTransform(0.5, 0, 0, 0.5, -cam.x / 2, -cam.y / 2);
      const g = k.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      g.addColorStop(0, 'rgba(0,0,0,0.88)'); g.addColorStop(0.55, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      k.fillStyle = g; k.fill(this.litArea(L, l));
      c.drawImage(this.glow, 0, 0);
    }
    c.filter = 'none';

    // Autour des lumières, on pose l'image ; partout ailleurs, un simple aplat, bien plus rapide
    const box = (f, side, max, o) => clamp(2 * f(...lights.map(l => (l[side] - cam[side] + o * (l.r + 8)) / 2).map(o < 0 ? Math.floor : Math.ceil)), 0, max);
    const x0 = lights.length ? box(Math.min, 'x', VIEW_W, -1) : 0, x1 = lights.length ? box(Math.max, 'x', VIEW_W, 1) : 0;
    const y0 = lights.length ? box(Math.min, 'y', VIEW_H, -1) : 0, y1 = lights.length ? box(Math.max, 'y', VIEW_H, 1) : 0;
    ctx.fillStyle = `rgba(0,0,0,${opacity})`;
    if (x1 <= x0 || y1 <= y0) { ctx.fillRect(0, 0, VIEW_W, VIEW_H); return; }
    ctx.fillRect(0, 0, VIEW_W, y0); ctx.fillRect(0, y1, VIEW_W, VIEW_H - y1);
    ctx.fillRect(0, y0, x0, y1 - y0); ctx.fillRect(x1, y0, VIEW_W - x1, y1 - y0);
    ctx.drawImage(this.pad, x0 / 2, y0 / 2, (x1 - x0) / 2, (y1 - y0) / 2, x0, y0, x1 - x0, y1 - y0);
  },
};

// ================================================================ Chat embusqué
// Tapi dans un buisson, borgne. Il voit comme une ward jaune, mais sa zone n'est pas dessinée :
// s'il aperçoit le joueur, il lui saute dessus et c'est perdu. Seule l'invisibilité permet de passer.
class AmbushCat {
  constructor(tx, ty, o) {
    this.w = 26; this.h = 24;
    this.x = tx * TILE + (TILE - this.w) / 2;
    this.y = ty * TILE + TILE - this.h;
    this.vx = 0; this.vy = 0;
    this.radius = o.radius ?? 3;
    this.eye = o.eye !== false;     // son œil brille de temps en temps dans le buisson
    this.bush = 0;
    this.dir = -1;
    this.t = 0;                     // temps écoulé depuis qu'il a vu le joueur
  }
  detects(L, ch) {
    if (ch.invis > 0 || (ch.bush && ch.bush !== this.bush)) return false;
    return Vision.sees(L, Vision.around(this, this.radius), ch);
  }

  // Bond : il se ramasse, puis vole en arc jusqu'à sa proie. Renvoie true quand il l'atteint.
  startPounce(prey) {
    this.from = { x: this.x, y: this.y };
    this.to = { x: centerX(prey) - this.w / 2, y: prey.y + prey.h - this.h };
    this.dir = centerX(prey) >= centerX(this) ? 1 : -1;
    this.t = 0;
  }
  updatePounce(dt) {
    this.t += dt;
    const q = clamp((this.t - AmbushCat.CROUCH) / AmbushCat.LEAP, 0, 1);
    this.x = this.from.x + (this.to.x - this.from.x) * q;
    this.y = this.from.y + (this.to.y - this.from.y) * q - Math.sin(q * Math.PI) * 34;
    return q >= 1;
  }
}
AmbushCat.CROUCH = 0.22;
AmbushCat.LEAP = 0.38;

const CatArt = {
  FUR: '#ef9a4d', CREAM: '#fff0d2', STRIPE: '#a8551f', PATCH: '#2b2531',

  // Dans le buisson : son unique œil s'ouvre un instant, puis disparaît
  glint(ctx, cat, time) {
    const p = (time + cat.x * 0.37) % 3.4, open = p < 1.1 ? Math.min(1, Math.min(p, 1.1 - p) * 9) : 0;
    if (open <= 0) return;
    ctx.save();
    ctx.translate(centerX(cat), cat.y + 3);
    ctx.fillStyle = 'rgba(255,200,60,0.3)'; ctx.fill(ellPath(0, 0, 9, 8 * open));
    ink(ctx, ellPath(0, 0, 4.6, 3.6 * open), '#ffd23e', { d: 0, lw: 1.3 });
    ctx.fillStyle = INK; ctx.fill(ellPath(0, 0, 1.1, 3 * open));
    ctx.restore();
  },

  // Pieds en (0,0), regard vers la droite. pose = 'crouch' | 'leap' | 'stand'
  draw(c, pose, time) {
    const leap = pose === 'leap', F = this.FUR, dark = tint(F, -0.2), wag = Math.sin(time * 9) * 4;
    c.save();
    if (pose === 'crouch') { c.translate(Math.sin(time * 60) * 0.8, 0); c.scale(1.08, 0.82); }
    if (leap) { c.translate(0, -4); c.rotate(-0.16); }

    // queue
    const tail = leap ? 'M-17,-15 C-28,-17 -34,-10 -42,-15' : `M-16,-12 C-27,-10 -30,${-22 + wag} -24,${-31 + wag}`;
    inkLine(c, tail, 8.4); inkLine(c, tail, 5.2, F);

    // pattes du fond, puis corps, puis pattes de devant
    const leg = (d, col) => ink(c, P2(d), col, { d: 1.6, lw: 1.6 });
    if (leap) { leg('M-15,-13 L-29,-5 Q-31,-1 -26,0 L-9,-6Z', dark); leg('M9,-16 L27,-18 Q31,-15 27,-11 L10,-8Z', dark); }
    else { leg('M-14,-10 L-15,-2 Q-15,0 -12,0 L-7,0 L-6,-9Z', dark); leg('M10,-10 L10,-2 Q10,0 13,0 L18,0 L16,-10Z', dark); }
    ink(c, P2('M-19,-11 C-20,-23 -7,-24 4,-23 C14,-23 18,-17 16,-9 C10,-4 -14,-3 -19,-11Z'), F, { d: 3 });
    for (const x of [-12, -6, 0]) inkLine(c, `M${x},-22 q-2,5 0,9`, 2.4, this.STRIPE);
    if (leap) { leg('M-13,-9 L-25,2 Q-26,5 -21,5 L-5,-4Z', F); leg('M8,-12 L25,-8 Q30,-5 25,-2 L8,-4Z', F); }
    else { leg('M-18,-10 Q-20,-2 -17,0 L-9,0 Q-7,-6 -8,-12Z', F); leg('M4,-11 L4,-2 Q4,0 7,0 L12,0 L11,-10Z', F); }
    if (leap) for (const [x, y] of [[29, -5], [30, -15]]) inkLine(c, `M${x - 1},${y - 3} l5,-1.5 M${x},${y} l5,0.5 M${x - 1},${y + 3} l4,2.5`, 1.5, '#ffffff');

    // tête
    c.translate(15, leap ? -23 : -25);
    ink(c, P2('M-9,-6 L-9,-18 L-1,-10Z'), dark, { d: 1, lw: 1.6 });
    ink(c, P2('M3,-10 L10,-18 L11,-5Z'), F, { d: 1, lw: 1.6 });
    ink(c, P2('M-11,0 C-12,-12 12,-13 12,-1 C12,8 6,11 1,11 C-6,11 -11,7 -11,0Z'), F, { d: 2.4 });
    inkLine(c, 'M-2,-10 v4 M2,-10.5 v5 M6,-9.5 v4', 1.8, this.STRIPE);
    if (leap || pose === 'crouch') {      // gueule ouverte
      ink(c, P2('M-3,3 Q4,0 11,3 Q10,12 4,12 Q-2,12 -3,3Z'), '#8c1f2b', { d: 0, lw: 1.5 });
      c.fillStyle = '#ff8f9c'; c.fill(ellPath(4, 9.5, 3, 1.8));
      c.fillStyle = '#fff'; c.fill(P2('M-1,3 l3,0 l-1.4,4Z M7,2.6 l3,0 l-1.2,4.2Z M1,11.4 l2,0 l-1,-3Z M6,11.4 l2,-0.4 l-1,-2.8Z'));
    } else {
      ink(c, ellPath(5, 5, 5.6, 3.8), this.CREAM, { d: 0, lw: 1.3 });
      inkLine(c, 'M1.5,5.6 Q3.4,7.6 5.2,5.4 Q7,7.6 9,5.4', 1.2);
    }
    c.fillStyle = '#c94f5a'; c.fill(P2('M3,0.6 h5 l-2.5,2.8Z'));
    inkLine(c, 'M-4,4 l-10,-1 M-4,6 l-9,3 M11,3.4 l7,-2 M11,5.4 l7,2', 0.9, 'rgba(27,42,34,0.8)');
    // bandeau : lanière autour de la tête et cache sur l'œil avant
    inkLine(c, 'M-10.6,-5.5 Q0,-9 11.4,-3.4', 2.4, this.PATCH);
    ink(c, P2('M3.4,-7 Q8.6,-8 11,-4.6 Q11,0.6 7.6,0.8 Q3.6,0.4 3.4,-7Z'), this.PATCH, { d: 0, lw: 1.2 });
    // l'autre œil
    ink(c, P2('M-6.6,-2.6 Q-3,-7 1,-2.4 Q-3,0.4 -6.6,-2.6Z'), '#ffd23e', { d: 0, lw: 1.3 });
    c.fillStyle = INK; c.fill(ellPath(-2.4, -3, 1, 2));
    inkLine(c, 'M-7.4,-6.4 L0.6,-4.6', 1.8);
    c.restore();
  },
};
