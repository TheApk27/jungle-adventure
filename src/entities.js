'use strict';
// Physique + entités : personnage (joueur et clone), ennemis, couteau, boîte piège, particules.

const PHYS = {
  gravity: 2000,
  maxFall: 800,
  runSpeed: 210,
  groundAccel: 2400,
  airAccel: 1600,
  friction: 2600,
  jumpVel: 680,       // ~3.5 tuiles de hauteur de saut
  jumpCut: 0.45,      // relâcher le saut tôt = saut plus court
  coyote: 0.1,
  jumpBuffer: 0.12,
  dashSpeed: 450,     // élan au lancer de l'invisibilité
};

// Déplacement + collisions contre la grille, axe par axe.
function moveBody(b, level, dt, who) {
  b.hitWallX = 0;
  b.onGround = false;

  // Axe X
  b.x += b.vx * dt;
  if (b.vx !== 0) {
    const y0 = Math.floor(b.y / TILE), y1 = Math.floor((b.y + b.h - 0.01) / TILE);
    if (b.vx > 0) {
      const tx = Math.floor((b.x + b.w - 0.01) / TILE);
      for (let ty = y0; ty <= y1; ty++) {
        if (level.isSolid(tx, ty, who)) { b.x = tx * TILE - b.w; b.vx = 0; b.hitWallX = 1; break; }
      }
    } else {
      const tx = Math.floor(b.x / TILE);
      for (let ty = y0; ty <= y1; ty++) {
        if (level.isSolid(tx, ty, who)) { b.x = (tx + 1) * TILE; b.vx = 0; b.hitWallX = -1; break; }
      }
    }
  }

  // Axe Y
  const prevBottom = b.y + b.h;
  b.y += b.vy * dt;
  const x0 = Math.floor(b.x / TILE), x1 = Math.floor((b.x + b.w - 0.01) / TILE);
  if (b.vy > 0) {
    const ty = Math.floor((b.y + b.h - 0.01) / TILE);
    for (let tx = x0; tx <= x1; tx++) {
      const oneway = level.isOneWay(tx, ty) && !b.dropping && prevBottom <= ty * TILE + 0.5;
      if (level.isSolid(tx, ty, who) || oneway) {
        b.y = ty * TILE - b.h; b.vy = 0; b.onGround = true; break;
      }
    }
  } else if (b.vy < 0) {
    const ty = Math.floor(b.y / TILE);
    for (let tx = x0; tx <= x1; tx++) {
      if (level.isSolid(tx, ty, who)) { b.y = (ty + 1) * TILE; b.vy = 0; break; }
    }
  }
}

function applyGravity(b, dt) {
  b.vy = Math.min(b.vy + PHYS.gravity * dt, PHYS.maxFall);
}

// ---------------------------------------------------------------- Personnage
class Character {
  constructor(x, y, isClone) {
    this.w = 20; this.h = 28;
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.isClone = isClone;
    this.facing = 1;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.jumping = false;
    this.dropTimer = 0;
    this.dropping = false;
    this.invis = 0;
    this.revealed = false;   // invisible mais repéré par un guetteur
    this.bush = 0;           // numéro du buisson où il se cache (0 = aucun)
    this.dash = 0;           // distance d'élan restante, en pixels
    this.dashDir = 1;
    this.anim = 0;
    this.alive = true;
  }

  // Place le personnage les pieds au bas de la tuile (tx, ty)
  static spawnAt(tx, ty, isClone) {
    return new Character(tx * TILE + (TILE - 20) / 2, ty * TILE + TILE - 28, isClone);
  }

  startDash(tiles) {
    this.dash = Math.max(0, tiles) * TILE;
    this.dashDir = this.facing;
  }

  // Élan tout droit, sans tomber, arrêté par les murs. Un saut demandé pendant l'élan part juste après.
  updateDash(dt, level, inp) {
    const v = Math.min(PHYS.dashSpeed, this.dash / dt);
    this.vx = this.dashDir * v;
    this.vy = 0;
    this.jumping = false;
    moveBody(this, level, dt, 'player');

    // moveBody ne détecte le sol qu'en tombant : on regarde directement sous les pieds
    const feet = this.y + this.h, ty = Math.round(feet / TILE);
    if (Math.abs(feet - ty * TILE) < 0.5) {
      for (let tx = Math.floor(this.x / TILE); tx <= Math.floor((this.x + this.w - 0.01) / TILE); tx++) {
        if (level.isSolid(tx, ty, 'player') || level.isOneWay(tx, ty)) this.onGround = true;
      }
    }
    this.coyote = this.onGround ? PHYS.coyote : Math.max(0, this.coyote - dt);
    if (inp && inp.jumpPressed) this.jumpBuf = PHYS.jumpBuffer;

    this.dash = this.hitWallX ? 0 : this.dash - v * dt;
    if (this.dash < 0.01) {
      this.dash = 0;
      const held = inp && (this.dashDir > 0 ? inp.right : inp.left);
      if (!this.hitWallX) this.vx = this.dashDir * PHYS.runSpeed * (held ? 1 : 0.4);
    }
    this.invis = Math.max(0, this.invis - dt);
    this.anim += dt;
  }

  // inp = null si le personnage n'est pas contrôlé
  update(dt, level, inp) {
    if (this.dash > 0) { this.updateDash(dt, level, inp); return; }
    let dir = 0;
    if (inp) { if (inp.left) dir -= 1; if (inp.right) dir += 1; }

    if (dir) {
      this.vx = approach(this.vx, dir * PHYS.runSpeed, (this.onGround ? PHYS.groundAccel : PHYS.airAccel) * dt);
      this.facing = dir;
    } else {
      this.vx = approach(this.vx, 0, (this.onGround ? PHYS.friction : PHYS.airAccel * 0.5) * dt);
    }

    this.coyote = this.onGround ? PHYS.coyote : Math.max(0, this.coyote - dt);
    this.jumpBuf = inp && inp.jumpPressed ? PHYS.jumpBuffer : Math.max(0, this.jumpBuf - dt);

    if (inp && inp.downPressed && this.onGround) this.dropTimer = 0.2;
    this.dropTimer = Math.max(0, this.dropTimer - dt);
    this.dropping = this.dropTimer > 0;

    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.vy = -PHYS.jumpVel;
      this.jumpBuf = 0; this.coyote = 0; this.jumping = true;
      Sound.play('jump');
    }
    if (this.jumping && this.vy < 0 && !(inp && inp.jumpHeld)) {
      this.vy *= PHYS.jumpCut;
      this.jumping = false;
    }
    if (this.vy >= 0) this.jumping = false;

    applyGravity(this, dt);
    moveBody(this, level, dt, 'player');

    this.invis = Math.max(0, this.invis - dt);
    if (Math.abs(this.vx) > 20) this.anim += dt;
  }
}

// ---------------------------------------------------------------- Ennemis
// Les propriétés viennent de ENEMY_TYPES (enemies.js) + surcharges de la légende du niveau.
const ENEMY_DEFAULTS = {
  look: 'dodo', color: null, size: [0.75, 0.7], name: '',
  hp: 1, speed: 70, dir: -1,
  immuneKnife: false, fearless: false, boss: false, turnAtEdges: true,
  facePlayer: false, backOnly: false,
  reveal: 0, breakBoxes: 0, chase: 0,
  jumpEvery: 0, jumpPower: 2.5,
  shootEvery: 0, shootRange: 10, shotSpeed: 240,
  sight: null, sightAngle: 40,           // regard vers l'avant, utilisé si le niveau a `stealth: true`
  fleeDuration: null, fleeSpeed: null,   // null = réglage du niveau, sinon celui de config.js
};

// Anciens noms anglais, toujours acceptés dans `kind`
const KIND_ALIASES = { walker: 'dodo', wolf: 'loup', armored: 'crabe', watcher: 'crapaud', breaker: 'golem', boss: 'dragon' };

function resolveEnemyType(opts, warnings) {
  let kind = opts.kind || 'dodo';
  const types = typeof ENEMY_TYPES !== 'undefined' ? ENEMY_TYPES : {};
  if (!types[kind] && KIND_ALIASES[kind]) kind = KIND_ALIASES[kind];
  let base = types[kind];
  if (!base) {
    if (warnings) warnings.push(`Type d'ennemi inconnu "${kind}" (${Object.keys(types).join(', ')})`);
    base = types.dodo || {};
  }
  for (const k of Object.keys(opts)) {
    if (k === 'type' || k === 'kind' || k in ENEMY_DEFAULTS) continue;
    const w = `Propriété d'ennemi inconnue "${k}"`;
    if (warnings && !warnings.includes(w)) warnings.push(w);
  }
  const o = Object.assign({}, ENEMY_DEFAULTS, base, opts);
  // Apparence : ancien nom accepté ; sans `color`, la créature garde sa couleur naturelle
  o.look = LOOK_ALIASES[o.look] || o.look;
  if (!CREATURES[o.look]) {
    if (warnings) warnings.push(`Apparence inconnue "${o.look}" (${Object.keys(CREATURES).join(', ')})`);
    o.look = 'dodo';
  }
  o.color = opts.color || (!opts.look && base.color) || CREATURES[o.look].color;
  o.kind = kind;
  delete o.type;
  return o;
}

class Enemy {
  constructor(x, y, o) {
    Object.assign(this, o);
    this.w = Math.round(o.size[0] * TILE);
    this.h = Math.round(o.size[1] * TILE);
    // centré sur sa case, pieds en bas de la case
    this.x = x + (TILE - this.w) / 2;
    this.y = y + TILE - this.h;
    this.vx = 0; this.vy = 0;
    this.maxHp = this.hp;
    this.face = this.dir;    // côté où il regarde (différent de `dir`, son sens de marche, si facePlayer)
    this.flee = 0;
    this.fleeBoost = 1;      // multiplicateur de la fuite en cours, fixé par scare()
    this.hurt = 0;
    this.emote = 0;          // temps restant de l'emblème de maîtrise (crabe touché par un couteau)
    this.anim = Math.random() * 10;
    this.jumpTimer = this.jumpEvery || 0;
    this.shootTimer = this.shootEvery || 0;
    this.charging = false;   // sur le point de tirer
    this.chasing = false;
    this.revealing = false;  // révèle quelqu'un en ce moment
    this.seeing = false;     // voit le joueur en ce moment (infiltration)
    this.onGround = false;
    this.alive = true;
  }

  nearestTarget(targets, range, maxDy) {
    let best = null, bestD = Infinity;
    for (const t of targets) {
      const dx = centerX(t) - centerX(this), dy = centerY(t) - centerY(this);
      if (Math.abs(dx) > range * TILE || (maxDy !== undefined && Math.abs(dy) > maxDy * TILE)) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  // Y a-t-il du sol (et pas de pics) juste devant ?
  groundAhead(level) {
    const fx = this.dir > 0 ? this.x + this.w + 2 : this.x - 2;
    const tx = Math.floor(fx / TILE);
    const footY = Math.floor((this.y + this.h + 2) / TILE);
    const bodyY = Math.floor((this.y + this.h - 4) / TILE);
    const ground = level.isSolid(tx, footY, 'enemy') || level.isOneWay(tx, footY);
    const t = level.tileAt(tx, bodyY);
    return ground && !(t && t.type === 'spikes');
  }

  // facePlayer : toujours tourné vers le vrai joueur, sauf en fuite.
  // facePlayer: 'visible' = il le perd de vue quand il est invisible ou caché.
  updateFacing(player, targets) {
    if (!this.facePlayer || this.flee > 0) { this.face = this.dir; return; }
    if (this.facePlayer === 'visible' && !targets.includes(player)) return;
    const dx = centerX(player) - centerX(this);
    if (Math.abs(dx) > 6) this.face = Math.sign(dx);
  }

  // targets = personnages visibles par les ennemis ; shoot(x, y, vx, vy) crée un projectile
  update(dt, level, targets, shoot, player) {
    const fleeing = this.flee > 0;
    this.flee = Math.max(0, this.flee - dt);
    this.hurt = Math.max(0, this.hurt - dt);
    this.smash = Math.max(0, (this.smash || 0) - dt);
    this.emote = Math.max(0, this.emote - dt);
    this.anim += dt * (fleeing ? this.fleeBoost : 1);

    // Poursuite
    this.chasing = false;
    if (!fleeing && this.chase && this.speed > 0) {
      const t = this.nearestTarget(targets, this.chase, 3);
      if (t && Math.abs(centerX(t) - centerX(this)) > 6) {
        this.dir = Math.sign(centerX(t) - centerX(this));
        this.chasing = true;
      }
    }

    // Bord du vide : demi-tour (ou arrêt s'il poursuit), sauf s'il fuit
    let speed = this.speed * (fleeing ? this.fleeBoost : this.chasing ? 1.6 : 1);
    if (this.onGround && !fleeing && this.turnAtEdges && speed > 0 && !this.groundAhead(level)) {
      if (this.chasing) speed = 0;
      else {
        // Calé pile sur le bord : sinon le petit dépassement varie d'un monstre à l'autre, et
        // deux monstres de même vitesse finissent par se décaler.
        const tx = Math.floor((this.dir > 0 ? this.x + this.w + 2 : this.x - 2) / TILE);
        const edge = this.dir > 0 ? tx * TILE - this.w - 2 : (tx + 1) * TILE + 2;
        if (Math.abs(edge - this.x) <= speed * dt + 0.01) this.x = edge;
        this.dir = -this.dir;
      }
    }
    this.vx = this.dir * speed;

    // Saut périodique
    if (this.jumpEvery) {
      this.jumpTimer -= dt;
      if (this.jumpTimer <= 0 && this.onGround) {
        this.vy = -Math.sqrt(2 * PHYS.gravity * this.jumpPower * TILE);
        this.jumpTimer = this.jumpEvery;
      }
    }

    applyGravity(this, dt);
    const oldX = this.x;
    moveBody(this, level, dt, 'enemy');
    if (this.hitWallX) this.dir = -this.dir;

    // Limite de patrouille "|" (ignorée en fuite) ou plaque de pression : demi-tour, ou arrêt s'il poursuit
    if (this.x !== oldX) {
      const front = this.x > oldX ? this.w : 0;
      const path = [oldX + front, this.x + front, this.y, this.y + this.h];
      const line = (fleeing ? null : level.patrolLine(...path)) ?? level.plateEdge(...path);
      if (line !== null) {
        this.x = line - front;
        this.vx = 0;
        if (!this.chasing) this.dir = -this.dir;
      }
    }

    this.updateFacing(player, targets);

    // Tir
    this.charging = false;
    if (this.shootEvery && !fleeing) {
      this.shootTimer = Math.max(0, this.shootTimer - dt);
      const t = this.nearestTarget(targets, this.shootRange);
      if (t) {
        this.charging = this.shootTimer < 0.5;
        if (this.shootTimer <= 0) {
          const cx = centerX(this), cy = this.y + this.h * 0.35;
          const dx = centerX(t) - cx, dy = centerY(t) - cy, len = Math.hypot(dx, dy) || 1;
          shoot(cx, cy, dx / len * this.shotSpeed, dy / len * this.shotSpeed);
          this.shootTimer = this.shootEvery;
        }
      }
    }
  }

  // opts = réglages du niveau ; ceux du monstre (fleeDuration, fleeSpeed) passent avant.
  // fleeSpeed multiplie la vitesse normale du monstre pendant la fuite.
  scare(fromX, opts) {
    this.flee = this.fleeDuration ?? opts.fleeDuration;
    this.fleeBoost = this.fleeSpeed ?? opts.fleeSpeed;
    this.dir = this.face = centerX(this) >= fromX ? 1 : -1;
  }
}

// ---------------------------------------------------------------- Projectile ennemi
class Bullet {
  constructor(x, y, vx, vy) {
    this.w = 10; this.h = 10;
    this.x = x - 5; this.y = y - 5;
    this.vx = vx; this.vy = vy;
    this.life = 4;
    this.alive = true;
  }
}

// ---------------------------------------------------------------- Couteau
class Knife {
  constructor(x, y, dir) {
    this.w = 16; this.h = 6;
    this.x = dir > 0 ? x : x - this.w;
    this.y = y;
    this.dir = dir;
    this.vx = dir * 620;
    this.life = 1.2;
    this.alive = true;
  }
}

// ---------------------------------------------------------------- Boîte piège
// Visible et inactive pendant `armTime` secondes, puis invisible pour les ennemis et prête à effrayer.
class TrapBox {
  constructor(x, y, armTime) {
    this.w = 22; this.h = 20;
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.onGround = false;
    this.alive = true;
    this.age = 0;
    this.armTime = armTime;
    this.revealed = false;   // armée mais repérée par un guetteur
  }
  get armed() { return this.age >= this.armTime; }
  update(dt, level) {
    const wasArmed = this.armed;
    this.age += dt;
    if (!wasArmed && this.armed) this.justArmed = true;
    applyGravity(this, dt);
    moveBody(this, level, dt, 'box');
  }
}

// ---------------------------------------------------------------- Particules
function burst(list, x, y, color, n = 12, speed = 160, life = 0.6, gravity = 400, size = 4) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.6);
    list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3,
                life: life * (0.6 + Math.random() * 0.4), max: life, color, size, gravity });
  }
}

function updateParticles(list, dt) {
  for (const p of list) {
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
}
