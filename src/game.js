'use strict';
// Boucle de jeu, états (titre / jeu / mort / victoire / fin), sorts, objectifs.

const SPELLS = [
  { id: 'invis', key: '1', icon: '👻', text: 'sortInvis' },
  { id: 'trap',  key: '2', icon: '📦', text: 'sortTrap' },
  { id: 'knife', key: '3', icon: '🔪', text: 'sortKnife' },
  { id: 'clone', key: '4', icon: '👥', text: 'sortClone' },
];

const OBJECTIVES = ['reach', 'kill', 'boss'];

const Game = {
  canvas: null, ctx: null,
  state: 'title',          // title | play | pounce | dead | win | end | nolevels
  time: 0,
  stateTimer: 0,
  levelIndex: 0,
  startLevel: 0,
  level: null,
  player: null, clone: null, controlled: null,
  enemies: [], knives: [], traps: [], bullets: [], particles: [], rings: [],
  confetti: [], balloons: [],
  spells: {},              // id -> { available, charges, max, recharge, timer }
  opts: {},
  objective: 'reach',
  goalOpen: true,
  stealth: false, alert: 0,  // infiltration : jauge de repérage de 0 à 1 (1 = repéré)
  light: 0,                  // rayon de lumière en cases (0 = niveau éclairé normalement)
  spotter: null,             // qui a repéré le joueur
  catcher: null,             // chat embusqué qui a sauté sur le joueur
  knifeCd: 0,
  camera: { x: 0, y: 0 },
  shake: 0,
  deaths: 0, retries: 0, totalTime: 0, levelTime: 0, banner: 0,

  init() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    Input.init(this.canvas);

    if (typeof LEVELS === 'undefined' || !Array.isArray(LEVELS) || LEVELS.length === 0) {
      this.state = 'nolevels';
    } else {
      // ?level=3 dans l'URL : démarre directement au niveau 3 (pratique pour tester)
      const lv = parseInt(new URLSearchParams(location.search).get('level'), 10);
      if (!isNaN(lv)) {
        this.startLevel = clamp(lv - 1, 0, LEVELS.length - 1);
        this.loadLevel(this.startLevel);
      }
    }

    let last = performance.now(), acc = 0;
    const frame = now => {
      acc += Math.min(0.1, (now - last) / 1000);
      last = now;
      while (acc >= STEP) {
        this.update(STEP);
        Input.endStep();
        acc -= STEP;
      }
      Render.draw(this);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },

  // Mode debug : N / P = niveau suivant / précédent, limites "|" et erreurs des niveaux visibles.
  // Retenu tant que l'onglet reste ouvert (F5 compris), jamais au-delà.
  debug: (() => { try { return sessionStorage.getItem('debug') === '1'; } catch (e) { return false; } })(),

  toggleDebug() {
    this.debug = !this.debug;
    try { sessionStorage.setItem('debug', this.debug ? '1' : '0'); } catch (e) { /* stockage interdit : tant pis */ }
    Sound.play('select');
  },

  // ------------------------------------------------------------ Niveaux
  loadLevel(i) {
    const def = LEVELS[i];
    this.levelIndex = i;
    this.level = new Level(def, i);
    const L = this.level;
    const s = L.start;
    this.player = Character.spawnAt(s.x / TILE, s.y / TILE, false);
    this.clone = null;
    this.controlled = this.player;
    this.enemies = L.enemySpawns.map(sp => new Enemy(sp.x, sp.y, resolveEnemyType(sp.opts, L.warnings)));
    this.knives = [];
    this.traps = [];
    this.bullets = [];
    this.particles = [];
    this.rings = [];
    this.knifeCd = 0;
    this.shake = 0;
    this.alert = 0;
    this.spotter = null;
    this.catcher = null;

    const d = CONFIG.defaults;
    this.opts = {
      invisDuration: def.invisDuration ?? d.invisDuration,
      invisDash:     def.invisDash ?? d.invisDash ?? 2,
      cloneDuration: def.cloneDuration ?? d.cloneDuration ?? 10,
      cloneFear:     def.cloneFear ?? d.cloneFear ?? 3,
      knifeCooldown: def.knifeCooldown ?? d.knifeCooldown,
      fleeDuration:  def.fleeDuration ?? d.fleeDuration,
      fleeSpeed:     def.fleeSpeed ?? d.fleeSpeed ?? 3,
      trapArmTime:   def.trapArmTime ?? d.trapArmTime ?? 1,
      trapRadius:    def.trapRadius ?? d.trapRadius ?? 0,
      spotTime:      def.spotTime ?? d.spotTime ?? 0.3,
      sight:         def.sight ?? d.sight ?? 4,
      darkness:      clamp(def.darkness ?? d.darkness ?? 1, 0, 1),
    };
    this.stealth = !!def.stealth;
    this.light = def.light === true ? d.light ?? 6 : def.light || 0;
    for (const e of this.enemies) e.sight = this.stealth ? e.sight ?? this.opts.sight : 0;
    if (!this.stealth && L.wards.some(w => !w.reveal)) L.warnings.push('Ward jaune sans effet : il manque `stealth: true` dans le niveau');

    // Sorts : true = infini, nombre = charges fixes, { charges, recharge, start } = charges qui se rechargent
    const sp = def.spells || {};
    for (const k of Object.keys(sp)) {
      if (!SPELLS.some(s2 => s2.id === k)) L.warnings.push(`Sort inconnu "${k}" (invis, trap, knife, clone)`);
    }
    for (const s2 of SPELLS) {
      const v = sp[s2.id];
      const cfg = { available: v !== undefined && v !== false, charges: 0, max: 0, recharge: 0, timer: 0 };
      if (v === true) { cfg.charges = cfg.max = Infinity; }
      else if (typeof v === 'number') { cfg.charges = cfg.max = v; }
      else if (v && typeof v === 'object') {
        cfg.max = v.charges ?? 1;
        cfg.charges = v.start ?? cfg.max;
        cfg.recharge = v.recharge || 0;
      }
      this.spells[s2.id] = cfg;
    }

    // Objectif
    this.objective = def.objective || 'reach';
    if (!OBJECTIVES.includes(this.objective)) {
      L.warnings.push(`Objectif inconnu "${this.objective}" (reach, kill, boss)`);
      this.objective = 'reach';
    }
    if (this.objective === 'reach' && !L.goal) L.warnings.push('Pas d\'arrivée "*"');
    if (this.objective === 'boss' && !this.enemies.some(e => e.boss)) L.warnings.push('Objectif "boss" mais aucun boss dans le niveau');
    this.goalOpen = this.objectiveDone();
    L.warnings.forEach(w => console.warn(`[${L.name}] ${w}`));

    this.state = 'play';
    this.levelTime = 0;
    this.banner = 2.5;
    this.updateCamera(0, true);
  },

  characters() { return this.clone ? [this.player, this.clone] : [this.player]; },

  objectiveDone() {
    if (this.objective === 'kill') return this.enemies.every(e => !e.alive);
    if (this.objective === 'boss') return !this.enemies.some(e => e.alive && e.boss);
    return true;
  },

  remainingTargets() {
    if (this.objective === 'kill') return this.enemies.filter(e => e.alive).length;
    if (this.objective === 'boss') return this.enemies.filter(e => e.alive && e.boss).length;
    return 0;
  },

  // Un personnage invisible ou dans un buisson est quand même vu s'il est révélé (crapaud, ward)
  isVisible(ch) { return (ch.invis <= 0 && !ch.bush) || ch.revealed; },

  // ------------------------------------------------------------ Mise à jour
  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt);
    Sound.levelMusic(['title', 'play', 'pounce', 'dead', 'win', 'credits'].includes(this.state), dt);
    switch (this.state) {
      case 'title':
        if (Input.pressed(...KEYS.confirm) || Input.mouse.clicked) {
          this.deaths = this.retries = 0; this.totalTime = 0;
          Sound.play('select');
          this.loadLevel(this.startLevel);
        }
        break;
      case 'play': this.updatePlay(dt); break;
      case 'pounce': this.updatePounce(dt); break;
      case 'dead':
        this.stateTimer -= dt;
        updateParticles(this.particles, dt);
        if (this.catcher) { applyGravity(this.catcher, dt); moveBody(this.catcher, this.level, dt, 'enemy'); }
        if (this.stateTimer <= 0 || Input.pressed(...KEYS.restart)) this.loadLevel(this.levelIndex);
        break;
      case 'win':
        this.stateTimer -= dt;
        updateParticles(this.particles, dt);
        if (this.stateTimer <= 0) {
          if (this.levelIndex + 1 < LEVELS.length) this.loadLevel(this.levelIndex + 1);
          else this.startEnding();
        }
        break;
      case 'end': this.updateEnding(dt); break;
      case 'credits': this.updateCredits(dt); break;
    }
  },

  readMoveInput() {
    return {
      left: Input.down(...KEYS.left),
      right: Input.down(...KEYS.right),
      jumpHeld: Input.down(...KEYS.jump),
      jumpPressed: Input.pressed(...KEYS.jump),
      downPressed: Input.pressed(...KEYS.down),
    };
  },

  updatePlay(dt) {
    const L = this.level;
    this.levelTime += dt;
    this.totalTime += dt;
    this.banner -= dt;

    if (Input.pressed(...KEYS.restart)) { this.retries++; this.loadLevel(this.levelIndex); return; }
    if (this.debug) {
      if (Input.pressed('KeyN')) { this.levelIndex + 1 < LEVELS.length ? this.loadLevel(this.levelIndex + 1) : this.startEnding(); return; }
      if (Input.pressed('KeyP')) { this.loadLevel(Math.max(0, this.levelIndex - 1)); return; }
    }

    // --- Recharge des sorts
    for (const id in this.spells) {
      const s = this.spells[id];
      if (s.recharge > 0 && s.charges < s.max) {
        s.timer += dt;
        if (s.timer >= s.recharge) { s.charges++; s.timer = 0; }
      } else s.timer = 0;
    }

    // --- Sorts
    const c = this.controlled;
    if (Input.pressed(...KEYS.spell1)) this.castInvis(c);
    if (Input.pressed(...KEYS.spell2)) this.castTrap(c);
    if (Input.pressed(...KEYS.spell3)) this.castKnife(c);
    if (Input.pressed(...KEYS.spell4)) {
      if (this.clone) this.dismissClone();
      else this.castClone();
    }
    if (Input.pressed(...KEYS.swap) && this.clone) {
      this.controlled = this.controlled === this.player ? this.clone : this.player;
      Sound.play('swap');
    }

    // --- Durée de vie du clone (cloneDuration: 0 = illimitée). Au bout, il meurt pour de bon.
    if (this.clone && this.opts.cloneDuration > 0) {
      this.clone.life -= dt;
      if (this.clone.life <= 0) this.killCharacter(this.clone);
    }

    // --- Déplacements
    const inp = this.readMoveInput();
    for (const ch of this.characters()) ch.update(dt, L, ch === this.controlled ? inp : null);
    this.updateReveal();

    const targets = this.characters().filter(ch => this.isVisible(ch));
    const shoot = (x, y, vx, vy) => { this.bullets.push(new Bullet(x, y, vx, vy)); Sound.play('shoot'); };
    for (const e of this.enemies) e.update(dt, L, targets, shoot, this.player);
    for (const t of this.traps) t.update(dt, L);
    for (const w of L.wards) w.hurt = Math.max(0, w.hurt - dt);
    this.knifeCd = Math.max(0, this.knifeCd - dt);
    this.updateKnives(dt);
    this.updateBullets(dt);

    // --- Boîtes piège
    for (const t of this.traps) {
      if (!t.alive) continue;
      if (t.y > L.pixelH + 100) { t.alive = false; continue; }
      if (t.justArmed) { t.justArmed = false; Sound.play('armed'); }
      if (!t.armed || t.revealed) {
        // Encore visible, ou révélée par un guetteur : un casseur à proximité la détruit aussitôt
        const breaker = this.enemies.find(e => e.alive && e.breakBoxes &&
          Math.hypot(centerX(e) - centerX(t), centerY(e) - centerY(t)) <= e.breakBoxes * TILE);
        if (breaker) {
          t.alive = false;
          breaker.smash = 0.4;
          Sound.play('break');
          burst(this.particles, centerX(t), centerY(t), '#b5651d', 18, 220, 0.7);
          continue;
        }
        if (!t.armed) continue;
      }
      // Armée : dès qu'un ennemi (non intrépide) marche dessus, elle effraie tous ceux qui
      // la touchent, plus ceux qui sont à moins de `trapRadius` cases.
      const ready = this.enemies.filter(e => e.alive && !e.fearless && e.flee <= 0);
      if (ready.some(e => overlap(e, t))) {
        const r = this.opts.trapRadius * TILE;
        for (const e of ready) {
          const d = Math.hypot(centerX(e) - centerX(t), centerY(e) - centerY(t));
          if (overlap(e, t) || d <= r) e.scare(centerX(t), this.opts);
        }
        t.alive = false;
        Sound.play('scare');
        burst(this.particles, centerX(t), centerY(t), '#f1c40f', 16, 200);
        burst(this.particles, centerX(t), centerY(t), '#b5651d', 8, 150);
      }
    }

    // --- Dangers pour les ennemis
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (L.touchesSpikes(e) || e.y > L.pixelH + 100) this.killEnemy(e);
    }

    // --- Dangers pour les personnages
    for (const ch of this.characters()) {
      if (L.touchesSpikes(ch) || ch.y > L.pixelH + 64) { this.killCharacter(ch); continue; }
      const bullet = this.bullets.find(b => b.alive && overlap(ch, b, 1));
      if (bullet) { bullet.alive = false; this.killCharacter(ch); continue; }
      if (!this.isVisible(ch)) continue;
      if (this.enemies.some(e => e.alive && overlap(ch, e, 3))) this.killCharacter(ch);
    }
    if (this.state !== 'play') return;
    const cat = L.cats.find(c => c.detects(L, this.player));
    if (cat) { this.startPounce(cat); return; }
    if (this.stealth) { this.updateStealth(dt); if (this.state !== 'play') return; }

    this.enemies = this.enemies.filter(e => e.alive);
    this.traps = this.traps.filter(t => t.alive);
    this.knives = this.knives.filter(k => k.alive);
    this.bullets = this.bullets.filter(b => b.alive);

    // --- Objectif
    if (!this.goalOpen && this.objectiveDone()) {
      this.goalOpen = true;
      if (L.goal) {
        Sound.play('unlock');
        burst(this.particles, L.goal.x + 16, L.goal.y + 16, '#ffe66d', 24, 260, 1, 100);
      }
    }
    if (this.goalOpen) {
      const reached = L.goal
        ? overlap(this.player, { x: L.goal.x + 6, y: L.goal.y + 4, w: TILE - 12, h: TILE - 4 })
        : this.objective !== 'reach';
      if (reached) { this.winLevel(); return; }
    }

    const bodies = [...this.characters(), ...this.enemies, ...this.traps];
    if (L.updateMechanisms(dt, bodies)) Sound.play('door');

    updateParticles(this.particles, dt);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter(r => r.life > 0);
    this.updateCamera(dt);
  },

  // Les guetteurs et les wards roses révèlent ce qui est caché dans leur zone : personnages et boîtes armées
  updateReveal() {
    for (const e of this.enemies) e.revealing = false;
    const check = (o, hidden) => {
      o.revealed = false;
      if (!hidden) return;
      for (const e of this.enemies) {
        if (e.alive && e.reveal && this.inRevealZone(e, o)) {
          o.revealed = true;
          e.revealing = true;
        }
      }
    };
    const L = this.level, wards = L.wards.filter(w => w.alive);
    for (const ch of this.characters()) {
      ch.bush = L.bushAt(ch);
      const hidden = ch.invis > 0 || ch.bush > 0;
      check(ch, hidden);
      if (hidden && wards.some(w => w.detects(L, ch))) ch.revealed = true;
    }
    for (const t of this.traps) {
      check(t, t.armed);
      if (t.armed && wards.some(w => w.reveal && Vision.sees(L, Vision.around(w, w.radius), t))) t.revealed = true;
    }
  },

  // Zone d'un guetteur. En infiltration, les murs l'arrêtent, comme les autres regards.
  inRevealZone(e, o) {
    if (this.stealth) return Vision.sees(this.level, Vision.around(e, e.reveal), o);
    return Math.hypot(centerX(e) - centerX(o), centerY(e) - centerY(o)) <= e.reveal * TILE;
  },

  // Infiltration : qui voit le joueur ? (le clone, lui, peut être vu sans risque)
  updateStealth(dt) {
    const L = this.level, p = this.player, visible = this.isVisible(p);
    let by = null;
    for (const e of this.enemies) {
      e.seeing = e.alive && e.flee <= 0 &&
        ((e.reveal > 0 && this.inRevealZone(e, p)) || (e.sight > 0 && visible && Vision.sees(L, Vision.ofEnemy(e), p)));
      if (e.seeing) by = e;
    }
    for (const w of L.wards) {
      w.seeing = w.alive && w.detects(L, p);
      if (w.seeing) by = w;
    }
    const t = this.opts.spotTime;
    if (by) {
      if (this.alert === 0) Sound.play('alert');
      this.alert = t > 0 ? this.alert + dt / t : 1;
      if (this.alert >= 1) this.spotted(by);
    } else this.alert = Math.max(0, this.alert - dt / Math.max(0.3, 2 * t));
  },

  // Le chat embusqué a vu le joueur : tout s'arrête pendant qu'il lui saute dessus
  startPounce(cat) {
    this.state = 'pounce';
    this.catcher = cat;
    this.alert = 0;
    this.controlled = this.player;
    cat.startPounce(this.player);
    Sound.play('roar');
  },

  updatePounce(dt) {
    if (Input.pressed(...KEYS.restart)) { this.deaths++; this.loadLevel(this.levelIndex); return; }   // déjà attrapé : c'est une mort
    updateParticles(this.particles, dt);
    this.updateCamera(dt);
    if (!this.catcher.updatePounce(dt)) return;
    const p = this.player;
    burst(this.particles, centerX(p), centerY(p), '#e53935', 20, 220, 0.8);
    burst(this.particles, centerX(p), centerY(p), '#fff8ea', 10, 160, 0.7);
    p.alive = false;
    this.catcher.vx = this.catcher.vy = 0;
    this.deaths++;
    this.shake = 0.3;
    this.state = 'dead';
    this.stateTimer = 1.6;
  },

  spotted(by) {
    this.alert = 1;
    this.spotter = by;
    this.deaths++;
    this.state = 'dead';
    this.stateTimer = 1.6;
    Sound.play('spotted');
  },

  winLevel() {
    const L = this.level;
    this.state = 'win';
    this.stateTimer = 1.8;
    Sound.play('win');
    const x = L.goal ? L.goal.x + 16 : centerX(this.player), y = L.goal ? L.goal.y + 10 : this.player.y;
    for (let i = 0; i < 4; i++) {
      burst(this.particles, x, y, ['#ff6fb5', '#f1c40f', '#3498db', '#2ecc71'][i], 14, 300, 1.2, 300);
    }
  },

  updateKnives(dt) {
    const L = this.level;
    for (const k of this.knives) {
      if (!k.alive) continue;
      k.x += k.vx * dt;
      k.life -= dt;
      if (k.life <= 0) { k.alive = false; continue; }

      const fx = k.vx > 0 ? k.x + k.w : k.x;
      const tx = Math.floor(fx / TILE), ty = Math.floor((k.y + k.h / 2) / TILE);
      if (L.isSolid(tx, ty, 'knife')) {
        const t = L.tileAt(tx, ty);
        if (t && t.type === 'target') { L.hitTarget(t); Sound.play('ding'); }
        else Sound.play('clink');
        burst(this.particles, fx, k.y + 3, '#dfe6e9', 6, 120, 0.3, 200, 3);
        k.alive = false;
        continue;
      }

      const ward = L.wards.find(w => w.alive && overlap(k, w));
      if (ward) {
        k.alive = false;
        if (!ward.breakable) { Sound.play('clink'); continue; }
        ward.hp--;
        ward.hurt = 0.2;
        if (ward.hp > 0) { Sound.play('hit'); continue; }
        ward.alive = false;
        Sound.play('break');
        burst(this.particles, centerX(ward), centerY(ward), ward.reveal ? '#ff5faf' : '#ffd34d', 18, 200, 0.7);
        continue;
      }

      for (const e of this.enemies) {
        if (!e.alive || !overlap(k, e)) continue;
        k.alive = false;
        if (e.immuneKnife || (e.backOnly && k.dir !== e.face)) {   // backOnly : seulement dans le dos
          Sound.play('clink');
          burst(this.particles, fx, k.y + 3, '#f1c40f', 8, 160, 0.3, 200, 3);
          if (e.look === 'crabe') { e.emote = Emote.duration; Sound.play('emote'); }   // il nargue le lanceur
        } else {
          e.hp -= 1;
          e.hurt = 0.2;
          Sound.play('hit');
          if (e.boss) this.shake = 0.15;
          if (e.hp <= 0) this.killEnemy(e);
        }
        break;
      }
    }
  },

  updateBullets(dt) {
    const L = this.level;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      const tx = Math.floor(centerX(b) / TILE), ty = Math.floor(centerY(b) / TILE);
      if (b.life <= 0 || L.isSolid(tx, ty, 'knife') || b.y > L.pixelH + 50) {
        b.alive = false;
        burst(this.particles, centerX(b), centerY(b), '#ff9a3c', 6, 100, 0.3, 0, 3);
      }
    }
  },

  killEnemy(e) {
    e.alive = false;
    const big = e.boss;
    burst(this.particles, centerX(e), centerY(e), e.color, big ? 50 : 16, big ? 320 : 180, big ? 1.2 : 0.6);
    if (big) {
      burst(this.particles, centerX(e), centerY(e), '#ffe66d', 30, 260, 1.2);
      this.shake = 0.6;
      Sound.play('bossdown');
    } else Sound.play('poof');
  },

  killCharacter(ch) {
    burst(this.particles, centerX(ch), centerY(ch), ch.isClone ? '#9b59b6' : '#e53935', 20, 220, 0.8);
    if (ch.isClone) {
      this.clone = null;
      this.controlled = this.player;
      Sound.play('poof');
      this.cloneScare(ch);
      return;
    }
    ch.alive = false;
    this.deaths++;
    this.state = 'dead';
    this.stateTimer = 1.2;
    Sound.play('die');
  },

  // Le clone est mort : il effraie les monstres autour de lui (pas quand on le fait disparaître soi-même)
  cloneScare(ch) {
    const r = this.opts.cloneFear * TILE, x = centerX(ch), y = centerY(ch);
    if (r <= 0) return;
    this.rings.push({ x, y, r, life: 0.45, max: 0.45 });
    let any = false;
    for (const e of this.enemies) {
      if (!e.alive || e.fearless || Math.hypot(centerX(e) - x, centerY(e) - y) > r) continue;
      e.scare(x, this.opts);
      any = true;
    }
    if (any) Sound.play('scare');
  },

  // ------------------------------------------------------------ Sorts
  // Consomme une charge si possible (sinon petit bruit d'erreur)
  useCharge(id) {
    const s = this.spells[id];
    if (!s.available) return false;
    if (s.charges <= 0) { Sound.play('error'); return false; }
    s.charges--;
    return true;
  },

  castInvis(c) {
    if (!this.spells.invis.available) return;
    if (c.invis > 0) { Sound.play('error'); return; }
    if (!this.useCharge('invis')) return;
    c.invis = this.opts.invisDuration;
    c.startDash(this.opts.invisDash);
    Sound.play('invis');
    burst(this.particles, centerX(c), centerY(c), '#ffffff', 12, 120, 0.5, 0);
  },

  castTrap(c) {
    if (!this.spells.trap.available) return;
    const L = this.level;
    const box = new TrapBox(0, c.y + c.h - 20, this.opts.trapArmTime);
    box.x = c.facing > 0 ? c.x + c.w + 2 : c.x - 2 - box.w;
    // Si l'emplacement devant est dans un mur, on la pose aux pieds du personnage
    const x0 = Math.floor(box.x / TILE), x1 = Math.floor((box.x + box.w - 0.01) / TILE);
    const y0 = Math.floor(box.y / TILE), y1 = Math.floor((box.y + box.h - 0.01) / TILE);
    let blocked = false;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.isSolid(x, y, 'box')) blocked = true;
    if (blocked) box.x = centerX(c) - box.w / 2;
    if (!this.useCharge('trap')) return;
    this.traps.push(box);
    Sound.play('trap');
  },

  castKnife(c) {
    if (!this.spells.knife.available || this.knifeCd > 0) return;
    if (!this.useCharge('knife')) return;
    this.knifeCd = this.opts.knifeCooldown;
    const x = c.facing > 0 ? c.x + c.w : c.x;
    this.knives.push(new Knife(x, c.y + c.h * 0.4, c.facing));
    Sound.play('knife');
  },

  // Le clone apparaît au contact du joueur : devant lui, sinon derrière, sinon à sa place
  castClone() {
    if (!this.useCharge('clone')) return;
    const p = this.player, side = p.facing * (p.w + 1);
    const c = this.clone = new Character(p.x, p.y, true);
    const dx = [side, -side].find(d => { c.x = p.x + d; return this.cloneFits(c); });
    c.x = p.x + (dx || 0);
    c.facing = p.facing;
    c.life = this.opts.cloneDuration;
    this.controlled = c;
    Sound.play('clone');
    burst(this.particles, centerX(c), centerY(c), '#d6a6ff', 18, 180, 0.6, 0);
  },

  cloneFits(c) {
    const L = this.level;
    const x0 = Math.floor(c.x / TILE), x1 = Math.floor((c.x + c.w - 0.01) / TILE);
    const y0 = Math.floor(c.y / TILE), y1 = Math.floor((c.y + c.h - 0.01) / TILE);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.isSolid(x, y, 'player')) return false;
    return !L.touchesSpikes(c) && !this.enemies.some(e => overlap(c, e));
  },

  dismissClone() {
    if (!this.clone) return;
    burst(this.particles, centerX(this.clone), centerY(this.clone), '#9b59b6', 14, 150);
    this.clone = null;
    this.controlled = this.player;
    Sound.play('poof');
  },

  // ------------------------------------------------------------ Caméra
  updateCamera(dt, snap = false) {
    const L = this.level;
    const f = { x: centerX(this.controlled), y: centerY(this.controlled) };
    const bottomPad = 100;   // marge sous le niveau pour que la barre de sorts ne cache pas le sol
    const fullH = L.pixelH + bottomPad;
    let tx = f.x - VIEW_W / 2, ty = f.y - VIEW_H * 0.55;
    tx = L.pixelW <= VIEW_W ? (L.pixelW - VIEW_W) / 2 : clamp(tx, 0, L.pixelW - VIEW_W);
    ty = fullH <= VIEW_H ? fullH - VIEW_H : clamp(ty, 0, fullH - VIEW_H);
    if (snap) { this.camera.x = tx; this.camera.y = ty; return; }
    const k = 1 - Math.exp(-dt * 8);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
  },

  // ------------------------------------------------------------ Fin
  startEnding() {
    this.state = 'end';
    this.stateTimer = 0;
    this.confetti = [];
    this.balloons = [];
    Sound.play('win');
    setTimeout(() => { if (this.state === 'end') Sound.playMusic(); }, 700);
  },

  updateEnding(dt) {
    this.stateTimer += dt;
    const colors = ['#ff6fb5', '#f1c40f', '#3498db', '#2ecc71', '#e74c3c', '#9b59b6', '#ffffff'];
    for (let i = 0; i < 3; i++) {
      this.confetti.push({
        x: Math.random() * VIEW_W, y: -10, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, w: 6 + Math.random() * 6, h: 3 + Math.random() * 4,
        color: colors[(Math.random() * colors.length) | 0],
      });
    }
    if (Math.random() < dt * 1.5) {
      this.balloons.push({ x: 40 + Math.random() * (VIEW_W - 80), y: VIEW_H + 60, vy: 40 + Math.random() * 40,
                           phase: Math.random() * 6, color: colors[(Math.random() * 6) | 0] });
    }
    for (const c of this.confetti) { c.x += c.vx * dt + Math.sin(this.time * 3 + c.rot) * 0.5; c.y += c.vy * dt; c.rot += c.vr * dt; }
    for (const b of this.balloons) b.y -= b.vy * dt;
    this.confetti = this.confetti.filter(c => c.y < VIEW_H + 20);
    this.balloons = this.balloons.filter(b => b.y > -100);

    if (this.stateTimer > 2 && (Input.pressed('Enter', 'NumpadEnter') || Input.mouse.clicked)) {
      Sound.stopMusic();                 // la musique du bouffon reprend avec les crédits
      this.stateTimer = 0;
      this.state = Credits.list().length ? 'credits' : 'title';
    }
  },

  // Retour au titre à la fin du défilement, ou dès qu'on appuie sur Entrée
  updateCredits(dt) {
    this.stateTimer += dt;
    if (this.stateTimer > Credits.duration() || Input.pressed('Enter', 'NumpadEnter') || Input.mouse.clicked) this.state = 'title';
  },
};

// Le lancement (Game.init) se fait à la fin du chargement : voir loader.js
