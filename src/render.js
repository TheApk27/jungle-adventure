'use strict';
// Tout le dessin : décor, tuiles, personnages, HUD, écran titre et écran d'anniversaire.
// Aucun asset externe : tout est dessiné au canvas (+ quelques emojis). L'habillage jungle est dans jungle.js.

const Render = {
  draw(g) {
    const ctx = g.ctx;
    const res = g.canvas.width / VIEW_W;   // le canvas est plus fin que les coordonnées du jeu (960 x 540)
    ctx.setTransform(res, 0, 0, res, 0, 0);

    if (g.state !== 'dead') this.setGrey(g, 0);
    if (g.state === 'nolevels') return this.drawMessage(ctx, 'Aucun niveau trouvé dans levels.js');
    if (g.state === 'title') return this.drawTitle(ctx, g);
    if (g.state === 'end') return this.drawEnd(ctx, g);
    if (g.state === 'credits') return Credits.draw(ctx, g);

    const cam = g.camera;
    const camBottom = Math.max(0, g.level.pixelH + 100 - VIEW_H);
    this.drawSky(ctx, cam.x, Math.max(0, camBottom - cam.y), g.time);

    const sh = g.shake > 0 ? 6 * g.shake / 0.6 : 0;
    ctx.save();
    ctx.translate(-Math.round(cam.x + (Math.random() - 0.5) * sh), -Math.round(cam.y + (Math.random() - 0.5) * sh));
    this.drawLevel(ctx, g);
    for (const w of g.level.wards) if (w.alive) Vision.draw(ctx, g.level, Vision.around(w, w.radius), WardArt.rgb(w), w.seeing);
    for (const e of g.enemies) this.drawEnemyZones(ctx, e, g);
    this.drawGoal(ctx, g);
    if (g.clone) this.drawCloneZone(ctx, g.clone, g);
    for (const t of g.traps) this.drawTrap(ctx, t, g);
    for (const w of g.level.wards) if (w.alive) WardArt.draw(ctx, w, g.time);
    // Un personnage caché est derrière l'herbe, les monstres passent devant
    const chars = g.characters().filter(c => c.alive);
    for (const c of chars) if (c.bush) this.drawCharacter(ctx, c, g);
    this.drawBushes(ctx, g, chars);
    for (const c of g.level.cats) if (c.eye && c !== g.catcher) CatArt.glint(ctx, c, g.time);
    for (const e of g.enemies) this.drawEnemy(ctx, e, g);
    for (const c of chars) if (!c.bush) this.drawCharacter(ctx, c, g);
    if (g.catcher) this.drawCat(ctx, g.catcher, g);
    for (const k of g.knives) this.drawKnife(ctx, k);
    for (const b of g.bullets) this.drawBullet(ctx, b, g);
    this.drawParticles(ctx, g.particles);
    for (const r of g.rings) this.drawRing(ctx, r);
    for (const e of g.enemies) if (e.emote > 0) this.drawEmote(ctx, e, g);
    if (g.light > 0) this.drawDarkness(ctx, g);
    if (g.alert > 0) this.drawAlert(ctx, g);
    ctx.restore();

    this.drawHUD(ctx, g);

    if (g.state === 'dead') {
      const fade = clamp(((g.spotter || g.catcher ? 1.6 : 1.2) - g.stateTimer) * 3, 0, 1);
      // L'écran perd ses couleurs, puis s'assombrit un peu pour que le texte ressorte
      this.setGrey(g, fade);
      ctx.fillStyle = `rgba(20,20,24,${0.3 * fade})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.bigText(ctx, txt(g.catcher ? 'croque' : g.spotter ? 'repere' : 'mort'), VIEW_W / 2, VIEW_H / 2, 64, '#fff');
      this.text(ctx, txt('recommencer'), VIEW_W / 2, VIEW_H / 2 + 50, 18, '#fff', 'center');
    }
    if (g.state === 'win') this.bigText(ctx, txt('gagne'), VIEW_W / 2, VIEW_H / 2, 64, '#ffe66d');
  },

  // Décolore toute la scène, fond compris (0 = couleurs normales, 1 = gris)
  grey: 0,
  setGrey(g, k) {
    if (k === this.grey) return;
    this.grey = k;
    g.canvas.parentNode.style.filter = k > 0 ? `grayscale(${k})` : '';
  },

  // ------------------------------------------------------------ Décor
  // Décor, tuiles et créatures sont dessinés par src/jungle.js
  drawSky(ctx, camX, lift, time) { Backdrop.draw(ctx, camX, lift, time); },

  // ------------------------------------------------------------ Tuiles
  drawLevel(ctx, g) {
    const L = g.level, cam = g.camera;
    const x0 = Math.floor(cam.x / TILE) - 1, x1 = Math.ceil((cam.x + VIEW_W) / TILE) + 1;
    const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1), y1 = Math.min(L.h - 1, Math.ceil((cam.y + VIEW_H) / TILE));

    Tiles.drawStatic(ctx, L, x0, x1);     // sol, plateformes, pics, fosses
    for (let ty = y0; ty <= y1; ty++) {   // ce qui bouge ou change
      for (let tx = Math.max(0, x0); tx <= Math.min(L.w - 1, x1); tx++) {
        const px = tx * TILE, py = ty * TILE;
        const t = L.tiles[ty][tx];
        if (!t) continue;
        switch (t.type) {
          case 'stopper':
            if (g.debug) {
              ctx.strokeStyle = 'rgba(255,0,0,0.6)';
              ctx.lineWidth = 2;
              ctx.setLineDash([4, 4]);
              ctx.beginPath(); ctx.moveTo(px + TILE / 2, py); ctx.lineTo(px + TILE / 2, py + TILE); ctx.stroke();
              ctx.setLineDash([]);
            }
            break;
          case 'door': this.drawDoor(ctx, t, px, py, L); break;
          case 'target': this.drawTarget(ctx, t, px, py, L, g.time); break;
          case 'plate': this.drawPlate(ctx, t, px, py, L); break;
        }
      }
    }
  },

  drawDoor(ctx, d, px, py, L) {
    const color = L.channels[d.channels[0]].color;
    if (d.style === 'sol' && Tiles.settled(d)) return;      // déjà peint avec le terrain
    if (d.anim < 0.05) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.save();
    ctx.globalAlpha = 0.3 + d.anim * 0.7;
    ctx.translate(px + TILE / 2, py + TILE / 2);
    ctx.scale(0.3 + d.anim * 0.7, 0.3 + d.anim * 0.7);
    if (d.style === 'sol') {             // morceau de terrain qui apparaît ou disparaît
      ctx.translate(-px - TILE / 2, -py - TILE / 2);
      const m = Tiles.grid(L, true);
      Tiles.base(ctx, '#', d.x, d.y, m);
      Tiles.edges(ctx, '#', d.x, d.y, m);
    } else if (d.style === 'bridge') {   // rondins couchés
      for (let i = 0; i < 3; i++) ink(ctx, rrPath(-15.5, -15.5 + i * 10.5, 31, 10, 4), i % 2 ? tint(color, -0.15) : color, { d: 2 });
    } else {                             // rondins debout, liés par une corde
      for (let i = 0; i < 3; i++) ink(ctx, rrPath(-15.5 + i * 10.5, -15.5, 10, 31, 4), i % 2 ? tint(color, -0.15) : color, { d: 2 });
      ink(ctx, rrPath(-16, -4, 32, 7, 2), '#e8cf96', { d: 1, lw: 1.4 });
      inkLine(ctx, 'M-10,-4 l-3,7 M-3,-4 l-3,7 M4,-4 l-3,7 M11,-4 l-3,7', 1.1, '#9a7a45');
    }
    ctx.restore();
  },

  drawTarget(ctx, t, px, py, L, time) {
    const color = L.channels[t.channel].color;
    const cx = px + TILE / 2, cy = py + TILE / 2;
    ink(ctx, rrPath(px + 1, py + 1, TILE - 2, TILE - 2, 4), '#93a08c');
    if (t.on) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.45 + 0.2 * Math.sin(time * 6);
      ctx.fill(ellPath(cx, cy, 15, 15));
      ctx.globalAlpha = 1;
    }
    ink(ctx, ellPath(cx, cy, 11.5, 11.5), '#fff8e4', { d: 0, lw: 1.6 });
    ctx.fillStyle = color; ctx.fill(ellPath(cx, cy, 8.8, 8.8));
    ctx.fillStyle = '#fff8e4'; ctx.fill(ellPath(cx, cy, 5.8, 5.8));
    ctx.fillStyle = color; ctx.fill(ellPath(cx, cy, 3, 3));
    if (t.flash > 0) {
      ctx.strokeStyle = `rgba(255,255,255,${t.flash * 3})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 14 + (0.3 - t.flash) * 30, 0, Math.PI * 2); ctx.stroke();
    }
    if (t.mode === 'timer' && t.on) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(px + 2, py + TILE - 4, (TILE - 4) * (t.timer / t.time), 3);
    }
  },

  drawPlate(ctx, p, px, py, L) {
    // Plaque quittée mais encore active : elle remonte peu à peu, avec une jauge du temps restant
    const left = p.pressed || !p.latency ? 0 : p.timer / p.latency;
    const color = L.channels[p.channel].color, h = p.pressed ? 3 : 7 - 4 * left;
    ink(ctx, rrPath(px + 5, py + TILE - 4 - h, TILE - 10, h + 2, [4, 4, 0, 0]), color, { d: 1.5, lw: 1.5 });
    ink(ctx, rrPath(px + 1.5, py + TILE - 5, TILE - 3, 5, 2), '#93a08c', { d: 1, lw: 1.5 });
    if (left > 0) {
      ctx.fillStyle = 'rgba(20,30,24,0.75)';
      ctx.fillRect(px + 3, py + TILE - 19, TILE - 6, 5);
      ctx.fillStyle = color;
      ctx.fillRect(px + 4, py + TILE - 18, (TILE - 8) * left, 3);
    }
  },

  drawGoal(ctx, g) {
    const G = g.level.goal;
    if (!G) return;
    const bob = Math.sin(g.time * 3) * 3;
    const cx = G.x + TILE / 2, cy = G.y + TILE / 2 + bob;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!g.goalOpen) {
      // Gâteau verrouillé tant que l'objectif n'est pas rempli
      ctx.globalAlpha = 0.3;
      ctx.font = `28px ${EMOJI_FONT}`;
      ctx.fillText('🎂', cx, cy);
      ctx.globalAlpha = 1;
      ctx.font = `15px ${EMOJI_FONT}`;
      ctx.fillText('🔒', cx + 10, cy + 9);
      return;
    }
    const grd = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
    grd.addColorStop(0, 'rgba(255,240,150,0.8)');
    grd.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
    ctx.font = `28px ${EMOJI_FONT}`;
    ctx.fillText('🎂', cx, cy);
  },

  // ------------------------------------------------------------ Entités
  // Le bouffon (joueur ou clone) : dessin dans src/jungle.js
  drawCharacter(ctx, c, g) {
    const x = Math.round(c.x), y = Math.round(c.y);
    const pose = { walk: Math.abs(c.vx) > 20 && c.onGround, air: !c.onGround, rising: c.vy < 0 };
    const colors = c.isClone ? JESTER_COLORS.clone : JESTER_COLORS.player;
    if (c.dash > 0) {   // élan : silhouettes et traits de vitesse derrière lui
      const back = -c.dashDir, cx = x + c.w / 2;
      for (const i of [3, 2, 1]) {
        ctx.save();
        ctx.translate(cx + back * i * 11, y + c.h);
        ctx.scale(c.facing, 1);
        ctx.globalAlpha *= 0.34 - i * 0.08;
        Jester.faded(ctx, k => Jester.draw(k, c.anim * 1.8, g.time, colors, pose));
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [dy, a, b] of [[7, 16, 44], [16, 20, 56], [24, 14, 38]]) { ctx.moveTo(cx + back * a, y + dy); ctx.lineTo(cx + back * b, y + dy); }
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x + c.w / 2, y + c.h);
    if (c.isClone) Jester.halo(ctx, 32, '190,120,255', 0.5 + 0.15 * Math.sin(g.time * 4));
    if (c.revealed) Jester.halo(ctx, 36, '255,50,50', 0.75 + 0.25 * Math.sin(g.time * 15));  // repéré par un guetteur
    if (c.invis > 0) {
      const blink = c.invis < 0.6 && Math.floor(c.invis * 10) % 2 === 0;
      ctx.globalAlpha *= c.revealed ? 0.8 : blink ? 0.7 : 0.32 + 0.08 * Math.sin(g.time * 20);
    }
    ctx.scale(c.facing, 1);
    const draw = k => Jester.draw(k, c.anim * 1.8, g.time, colors, pose);
    if (ctx.globalAlpha < 1) Jester.faded(ctx, draw); else draw(ctx);
    ctx.restore();

    // Temps restant du clone : jauge au-dessus de sa tête, rouge sur la fin
    if (c.isClone && g.opts.cloneDuration > 0) {
      const q = clamp(c.life / g.opts.cloneDuration, 0, 1);
      ctx.fillStyle = 'rgba(20,12,30,0.75)';
      ctx.fillRect(x - 6, y - 43, 32, 5);
      ctx.fillStyle = c.life < 2 ? '#ff5a5a' : '#d6a6ff';
      ctx.fillRect(x - 5, y - 42, 30 * q, 3);
    }

    // Indicateur "contrôlé" quand il y a un clone
    if (g.clone && g.controlled === c) {
      const by = y - 32 + Math.sin(g.time * 6) * 2;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(x + 4, by); ctx.lineTo(x + 16, by); ctx.lineTo(x + 10, by + 7);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
    }
  },

  // Chat embusqué, visible seulement quand il bondit
  drawCat(ctx, cat, g) {
    const pose = g.state !== 'pounce' ? 'stand' : cat.t < AmbushCat.CROUCH ? 'crouch' : 'leap';
    ctx.save();
    ctx.translate(centerX(cat), cat.y + cat.h);
    ctx.scale(cat.dir * 1.15, 1.15);
    CatArt.draw(ctx, pose, g.time);
    ctx.restore();
  },

  drawBushes(ctx, g, chars) {
    const x0 = g.camera.x / TILE - 2, x1 = (g.camera.x + VIEW_W) / TILE + 1;
    for (const t of g.level.bushes) {
      if (t.x < x0 || t.x > x1) continue;
      const inside = chars.filter(c => c.bush === t.id);
      BushArt.draw(ctx, t, g.time, inside.length > 0,
        inside.some(c => Math.abs(c.vx) > 20 && Math.abs(centerX(c) / TILE - t.x - 0.5) < 1.2));
    }
  },

  // Tout est noir, sauf autour du joueur et du clone (et de celui qui vient de repérer le joueur)
  drawDarkness(ctx, g) {
    const at = (o, r) => ({ x: centerX(o), y: centerY(o), r: r * TILE });
    const lights = g.characters().map(c => at(c, g.light));
    if (g.spotter || g.catcher) lights.push(at(g.spotter || g.catcher, 3));
    ctx.save();
    ctx.setTransform(g.canvas.width / VIEW_W, 0, 0, g.canvas.width / VIEW_W, 0, 0);
    Darkness.draw(ctx, g.level, lights, g.camera, g.opts.darkness);
    ctx.restore();
  },

  // Œil au-dessus du joueur, qui se remplit de rouge pendant qu'on le voit
  drawAlert(ctx, g) {
    const p = g.player, cx = centerX(p), cy = p.y - 36, a = clamp(g.alert, 0, 1);
    const eye = P2(`M${cx - 13},${cy} Q${cx},${cy - 14} ${cx + 13},${cy} Q${cx},${cy + 14} ${cx - 13},${cy}Z`);
    ctx.save();
    ctx.fillStyle = '#fff'; ctx.fill(eye);
    ctx.save(); ctx.clip(eye); ctx.fillStyle = '#e02020'; ctx.fillRect(cx - 13, cy + 7 - 14 * a, 26, 14); ctx.restore();
    ctx.fillStyle = INK; ctx.fill(ellPath(cx, cy, 3.4, 4));
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(eye);
    ctx.restore();
  },

  // Zones des capacités (sous les entités)
  drawEnemyZones(ctx, e, g) {
    const cx = centerX(e), cy = centerY(e);
    if (e.sight > 0 && e.flee <= 0) Vision.draw(ctx, g.level, Vision.ofEnemy(e), '255,190,40', e.seeing);
    if (e.reveal && g.stealth) Vision.draw(ctx, g.level, Vision.around(e, e.reveal), '255,235,130', e.revealing || e.seeing);
    else if (e.reveal) {
      const r = e.reveal * TILE;
      ctx.fillStyle = e.revealing ? 'rgba(255,70,70,0.16)' : 'rgba(255,235,130,0.12)';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = e.revealing ? 'rgba(255,70,70,0.7)' : 'rgba(240,200,60,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (e.breakBoxes && g.spells.trap && g.spells.trap.available) {
      ctx.strokeStyle = 'rgba(230,126,34,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.arc(cx, cy, e.breakBoxes * TILE, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  },

  drawEnemy(ctx, e, g) {
    const x = Math.round(e.x), y = Math.round(e.y);
    const fleeing = e.flee > 0;
    ctx.save();
    if (fleeing) ctx.translate(Math.sin(g.time * 60), 0);
    // La créature est calée sur la zone de contact de l'ennemi (e.w x e.h), pieds au sol
    const art = CREATURES[e.look], cx = x + e.w / 2;
    const s = (e.w / art.w + e.h / art.h) / 2;
    ctx.translate(cx, y + e.h);
    ctx.scale(e.face * s, s);
    if (e.charging) this.drawCharge(ctx, art, g.time);
    art.draw(ctx, e.anim, e.hurt > 0 ? '#ffffff' : e.color,
      { walk: Math.abs(e.vx) > 1 && e.onGround, flee: fleeing, smash: e.smash || 0, charging: e.charging });
    ctx.restore();

    // Indicateurs au-dessus de la tête
    const top = Math.min(y, y + e.h - art.top * s);
    let iy = top - 10;
    if (e.reveal) { this.drawEye(ctx, cx, iy, e.revealing, g.time); iy -= 16; }
    if (e.breakBoxes) {
      ctx.save();
      ctx.translate(cx, iy);
      if (e.smash > 0) ctx.rotate(Math.sin(e.smash * 40) * 0.5);
      this.drawNoBox(ctx);
      ctx.restore();
      iy -= 18;
    }
    if (fleeing) {
      const by = iy + Math.abs(Math.sin(g.time * 10)) * -4;
      ctx.font = `bold 18px ${UI_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = '#000';
      ctx.strokeText('!', cx, by);
      ctx.fillStyle = '#feca57';
      ctx.fillText('!', cx, by);
    }
    // Petite barre de vie pour les ennemis à plusieurs PV (hors boss : barre dans le HUD)
    if (!e.boss && e.maxHp > 1 && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x, top - 4, e.w, 4);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(x, top - 4, e.w * e.hp / e.maxHp, 4);
    }
  },

  // Halo de braise derrière un monstre qui va tirer. Un dégradé et pas shadowBlur :
  // cette ombre floue faisait tomber Firefox à 5 images par seconde.
  drawCharge(ctx, art, time) {
    const k = 0.95 + 0.07 * Math.sin(time * 30);
    ctx.save();
    ctx.translate(0, -art.h * 0.5);
    ctx.scale(art.w * k, art.h * k);
    const grd = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 1);
    grd.addColorStop(0, 'rgba(255,154,60,0.95)'); grd.addColorStop(0.45, 'rgba(255,154,60,0.45)'); grd.addColorStop(1, 'rgba(255,154,60,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },

  // Emblème de maîtrise, au-dessus de la tête et devant tout le reste
  drawEmote(ctx, e, g) {
    const art = CREATURES[e.look], s = (e.w / art.w + e.h / art.h) / 2;
    ctx.save();
    ctx.translate(centerX(e), e.y + e.h - art.top * s - 6 - 34 * Emote.scale);
    Emote.draw(ctx, e.emote, g.time);
    ctx.restore();
  },

  // Boîte piège barrée : ce monstre casse les boîtes
  drawNoBox(ctx) {
    ink(ctx, rrPath(-7, -7, 14, 13, 2), '#c98a4b', { d: 1.5, lw: 1.4 });
    inkLine(ctx, 'M-6,-3.2 h12 M-6,2.2 h12', 1, '#85552c');
    inkLine(ctx, 'M-8.5,7.5 L8.5,-8.5', 5);
    inkLine(ctx, 'M-8.5,7.5 L8.5,-8.5', 2.8, '#ff4545');
  },

  drawEye(ctx, cx, cy, alert, time) {
    const open = alert ? 1 : 0.55 + 0.15 * Math.sin(time * 2);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#2d1b3d';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(cx, cy, 8, 5 * open, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = alert ? '#e74c3c' : '#3d6fb6';
    ctx.beginPath(); ctx.arc(cx, cy, 3.2 * Math.min(1, open + 0.2), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(cx, cy, 1.4, 0, Math.PI * 2); ctx.fill();
  },

  drawKnife(ctx, k) {
    ctx.save();
    ctx.translate(k.x + k.w / 2, k.y + k.h / 2);
    ctx.scale(k.dir, 1);
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(-8, -2, 6, 4);
    ctx.fillStyle = '#2d3436';
    ctx.fillRect(-2, -3, 2, 6);
    ctx.fillStyle = '#dfe6e9';
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(8, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
    ctx.restore();
  },

  drawBullet(ctx, b, g) {
    const cx = centerX(b), cy = centerY(b);
    const grd = ctx.createRadialGradient(cx, cy, 1, cx, cy, 10);
    grd.addColorStop(0, 'rgba(255,250,200,1)');
    grd.addColorStop(0.35, 'rgba(255,140,40,1)');
    grd.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(cx, cy, 10 + Math.sin(g.time * 30), 0, Math.PI * 2); ctx.fill();
  },

  // Boîte piège : bien visible pendant l'armement, puis presque transparente (invisible pour les ennemis)
  drawTrap(ctx, t, g) {
    const x = Math.round(t.x), y = Math.round(t.y);
    const pop = t.age < 0.15 ? (0.15 - t.age) * 20 : 0;
    ctx.save();
    if (t.revealed) {   // repérée par un guetteur : même halo rouge que le joueur
      ctx.translate(centerX(t), centerY(t) + 18);
      Jester.halo(ctx, 28, '255,50,50', 0.75 + 0.25 * Math.sin(g.time * 15));
      ctx.translate(-centerX(t), -centerY(t) - 18);
      ctx.globalAlpha = 0.85;
    } else if (t.armed) ctx.globalAlpha = 0.35 + 0.1 * Math.sin(g.time * 4);
    ink(ctx, rrPath(x + 0.5, y + 0.5 - pop, t.w - 1, t.h - 1, 3), '#c98a4b', { d: 2 });
    inkLine(ctx, `M${x + 2},${y + 6 - pop} h${t.w - 4} M${x + 2},${y + 14 - pop} h${t.w - 4}`, 1.1, '#85552c');
    ctx.font = `bold 14px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
    ctx.strokeText('?', x + t.w / 2, y + t.h / 2 + 1 - pop);
    ctx.fillStyle = '#ffe66d';
    ctx.fillText('?', x + t.w / 2, y + t.h / 2 + 1 - pop);
    ctx.restore();
    if (g.opts.trapRadius > 0) {   // zone d'effet
      ctx.strokeStyle = t.armed ? 'rgba(255,230,109,0.7)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.arc(centerX(t), centerY(t), g.opts.trapRadius * TILE, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!t.armed) {
      const p = clamp(t.age / t.armTime, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - 1, y - 8, t.w + 2, 5);
      ctx.fillStyle = Math.floor(g.time * (4 + p * 12)) % 2 ? '#2ecc71' : '#a3f7bf';
      ctx.fillRect(x, y - 7, t.w * p, 3);
    }
  },

  // Onde de peur à la mort du clone, jusqu'au rayon réel de l'effet
  drawRing(ctx, r) {
    const q = 1 - r.life / r.max, R = r.r * (1 - (1 - q) ** 3);
    ctx.fillStyle = `rgba(178,102,255,${0.28 * (1 - q)})`;
    ctx.strokeStyle = `rgba(214,166,255,${1 - q})`;
    ctx.lineWidth = 6 * (1 - q) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  },

  // Rayon de peur autour du clone, comme pour la boîte piège
  drawCloneZone(ctx, c, g) {
    if (g.opts.cloneFear <= 0) return;
    ctx.strokeStyle = 'rgba(214,166,255,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(centerX(c), centerY(c), g.opts.cloneFear * TILE, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  },

  drawParticles(ctx, list) {
    for (const p of list) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  },

  // ------------------------------------------------------------ HUD
  drawHUD(ctx, g) {
    const L = g.level;

    // Titre + indice + objectif
    const title = txt('niveau', { n: L.index + 1, total: LEVELS.length, nom: L.name });
    const obj = this.objectiveText(g);
    ctx.font = `bold 18px ${UI_FONT}`;
    let w = ctx.measureText(title).width;
    ctx.font = `14px ${UI_FONT}`;
    if (L.hint) w = Math.max(w, ctx.measureText(L.hint).width);
    const quiet = g.stealth ? txt('infiltration') : '';
    if (obj) w = Math.max(w, ctx.measureText(obj).width);
    if (quiet) w = Math.max(w, ctx.measureText(quiet).width);
    const ph = 34 + (L.hint ? 20 : 0) + (obj ? 20 : 0) + (quiet ? 20 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(ctx, 10, 10, w + 24, ph, 8); ctx.fill();
    this.text(ctx, title, 22, 28, 18, '#fff', 'left', true);
    let ly = 51;
    if (L.hint) { this.text(ctx, L.hint, 22, ly, 14, '#ffe66d', 'left'); ly += 20; }
    if (obj) this.text(ctx, obj, 22, ly, 14, g.goalOpen ? '#7dff9a' : '#ff9f9f', 'left', true);
    if (quiet) this.text(ctx, quiet, 22, ly + (obj ? 20 : 0), 14, '#ffd38a', 'left', true);

    // Morts + niveaux recommencés avec R + chrono
    const secs = Math.floor(g.totalTime);
    const stats = [['drawSkull', g.deaths], ['drawRetry', g.retries], ['drawClock', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`]];
    const icon = 18, gap = 5, space = 14;      // largeur d'une icône, écart avec son texte, écart entre deux compteurs
    ctx.font = `16px ${UI_FONT}`;
    const widths = stats.map(([, v]) => ctx.measureText(v).width);
    const sw = widths.reduce((sum, w) => sum + icon + gap + w, space * (stats.length - 1));
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(ctx, VIEW_W - sw - 34, 10, sw + 24, 32, 8); ctx.fill();
    let sx = VIEW_W - 22 - sw;
    stats.forEach(([draw, v], i) => {
      this[draw](ctx, sx + icon / 2, 26);
      this.text(ctx, v, sx + icon + gap, 27, 16, '#fff', 'left');
      sx += icon + gap + widths[i] + space;
    });
    if (g.debug) {
      ctx.fillStyle = 'rgba(150,0,0,0.75)';
      rr(ctx, VIEW_W - 246, 46, 236, 20, 6); ctx.fill();
      this.text(ctx, 'DEBUG  •  N / P : changer de niveau', VIEW_W - 128, 56, 12, '#fff', 'center', true);
    }

    // Sorts
    let x = 14;
    const y = VIEW_H - 84;
    for (const s of SPELLS) {
      if (!g.spells[s.id].available) continue;
      this.drawSpellSlot(ctx, g, s, x, y);
      x += 70;
    }
    if (g.clone) {
      this.text(ctx, txt('aideClone'), 16, y - 14, 14, '#fff', 'left', true);
    }

    // Barres de vie des boss
    g.enemies.filter(e => e.boss && e.alive).forEach((b, i) => {
      const bw = 320, bx = VIEW_W - bw - 16, by = VIEW_H - 46 - i * 40;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      rr(ctx, bx - 8, by - 20, bw + 16, 38, 8); ctx.fill();
      this.text(ctx, '👑 ' + (b.name || 'Boss'), bx, by - 8, 13, '#ffe66d', 'left', true);
      ctx.fillStyle = '#3a0a0a';
      ctx.fillRect(bx, by + 2, bw, 10);
      ctx.fillStyle = b.hurt > 0 ? '#fff' : '#e74c3c';
      ctx.fillRect(bx, by + 2, bw * Math.max(0, b.hp) / b.maxHp, 10);
      this.text(ctx, `${Math.max(0, b.hp)} / ${b.maxHp}`, bx + bw, by - 8, 12, '#fff', 'right');
    });

    // Bannière de début de niveau
    if (g.banner > 0 && g.state === 'play') {
      ctx.globalAlpha = Math.min(1, g.banner);
      this.bigText(ctx, L.name, VIEW_W / 2, VIEW_H * 0.35, 44, '#fff');
      ctx.globalAlpha = 1;
    }

    // Avertissements de parsing (mode debug)
    if (g.debug && L.warnings.length) {
      ctx.fillStyle = 'rgba(150,0,0,0.85)';
      ctx.fillRect(0, VIEW_H - 22 - (L.warnings.length - 1) * 18, VIEW_W, 22 + (L.warnings.length - 1) * 18);
      L.warnings.forEach((wr, i) => this.text(ctx, '⚠ ' + wr, 10, VIEW_H - 11 - (L.warnings.length - 1 - i) * 18, 13, '#fff', 'left'));
    }
  },

  objectiveText(g) {
    if (g.objective === 'reach') return '';
    if (g.goalOpen) return txt(g.level.goal ? 'objectifRempliGateau' : 'objectifRempli');
    const n = g.remainingTargets();
    if (g.objective === 'kill') return txt(n > 1 ? 'objectifTuer' : 'objectifTuerUn', { n });
    return txt(n > 1 ? 'objectifBoss' : 'objectifBossUn', { n });
  },

  // Icônes des compteurs, centrées en (x, y)
  drawSkull(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ink(ctx, P2('M0,-8.2 C5,-8.2 8,-5 8,-1 C8,1.6 6.8,3.2 4.8,4 L4.8,6.6 Q4.8,8 3.4,8 L-3.4,8 Q-4.8,8 -4.8,6.6 L-4.8,4 C-6.8,3.2 -8,1.6 -8,-1 C-8,-5 -5,-8.2 0,-8.2Z'), '#fff3dc', { d: 1.4, lw: 1.5 });
    ctx.fillStyle = INK;
    ctx.fill(ellPath(-3.2, -0.6, 2, 2.3)); ctx.fill(ellPath(3.2, -0.6, 2, 2.3));
    ctx.fill(P2('M0,2 L1.2,3.9 L-1.2,3.9Z'));
    inkLine(ctx, 'M-1.6,5.8 L-1.6,7.6 M1.6,5.8 L1.6,7.6', 1);
    ctx.restore();
  },
  drawClock(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y + 1.4);
    ink(ctx, rrPath(-2.4, -9.8, 4.8, 3, 1), '#ffd34d', { d: 0, lw: 1.3 });
    ink(ctx, P2('M4.4,-7 L6.4,-8.2 L7.8,-6.2 L6,-4.8Z'), '#ffd34d', { d: 0, lw: 1.3 });
    ink(ctx, ellPath(0, 0, 7.2, 7.2), '#e5484d', { d: 1.4, lw: 1.5 });
    ctx.fillStyle = '#fff3dc'; ctx.fill(ellPath(0, 0, 4.7, 4.7));
    inkLine(ctx, 'M0,-3 L0,0 L2.2,1.2', 1.5);
    ctx.restore();
  },
  // Flèche dorée qui fait un tour : niveaux recommencés
  drawRetry(ctx, x, y) {
    const ring = new Path2D(), head = P2('M0,-10 L6,-6 L0,-2Z');
    ring.arc(0, 0, 6, 0.06 * Math.PI, 1.5 * Math.PI);
    ctx.save();
    ctx.translate(x, y + 1.4);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(ring);
    ctx.lineWidth = 2.4; ctx.stroke(head);
    ctx.strokeStyle = ctx.fillStyle = '#ffd34d'; ctx.lineWidth = 2.6; ctx.stroke(ring);
    ctx.fill(head);
    ctx.restore();
  },

  drawSpellSlot(ctx, g, s, x, y) {
    const sp = g.spells[s.id];
    const empty = sp.charges <= 0;
    const c = g.controlled;
    const active = (s.id === 'invis' && c.invis > 0) || (s.id === 'clone' && g.clone);

    ctx.fillStyle = active ? 'rgba(120,60,180,0.8)' : 'rgba(0,0,0,0.55)';
    rr(ctx, x, y, 62, 62, 10); ctx.fill();
    if (active) {
      ctx.strokeStyle = '#d6a6ff'; ctx.lineWidth = 2;
      rr(ctx, x, y, 62, 62, 10); ctx.stroke();
    }
    ctx.globalAlpha = empty && !active ? 0.3 : 1;
    ctx.font = `28px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(s.icon, x + 31, y + 28);
    ctx.globalAlpha = 1;

    this.text(ctx, s.key, x + 8, y + 11, 13, '#ffe66d', 'left', true);
    this.text(ctx, txt(s.text), x + 31, y + 72, 11, '#fff', 'center', true);

    // Charges : ∞, petites pastilles (jusqu'à 5) ou "n/max".
    // Une seule charge qui se recharge = autant qu'on veut, la barre bleue montre l'attente
    if (sp.max === Infinity || (sp.max === 1 && sp.recharge > 0)) {
      this.text(ctx, '∞', x + 56, y + 52, 15, '#fff', 'right', true);
    } else if (sp.max <= 5) {
      const pw = 9, px0 = x + 31 - (sp.max * pw) / 2 + pw / 2;
      for (let i = 0; i < sp.max; i++) {
        ctx.fillStyle = i < sp.charges ? '#ffffff' : 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.arc(px0 + i * pw, y + 50, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      this.text(ctx, `${sp.charges}/${sp.max}`, x + 56, y + 52, 13, '#fff', 'right', true);
    }
    // Recharge en cours
    if (sp.recharge > 0 && sp.charges < sp.max) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 6, y + 57, 50, 3);
      ctx.fillStyle = '#7fdbff';
      ctx.fillRect(x + 6, y + 57, 50 * (sp.timer / sp.recharge), 3);
    }

    if (s.id === 'invis' && c.invis > 0) {
      ctx.fillStyle = '#d6a6ff';
      ctx.fillRect(x + 6, y + 3, 50 * (c.invis / g.opts.invisDuration), 3);
    }
    if (s.id === 'clone' && g.clone && g.opts.cloneDuration > 0) {
      ctx.fillStyle = g.clone.life < 2 ? '#ff5a5a' : '#d6a6ff';
      ctx.fillRect(x + 6, y + 3, 50 * clamp(g.clone.life / g.opts.cloneDuration, 0, 1), 3);
    }
    if (s.id === 'knife' && g.knifeCd > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x, y + 62 * (1 - g.knifeCd / g.opts.knifeCooldown), 62, 62 * (g.knifeCd / g.opts.knifeCooldown));
    }
  },

  // ------------------------------------------------------------ Écrans
  // Bande de sol en bas de l'écran, décalée de x (elle se répète)
  drawTitleGround(ctx, x) {
    this.titleGround = this.titleGround || bakeImage(VIEW_W, 72, c => {
      c.translate(0, TILE);
      Tiles.paint(c, { at: (x, y) => (y < 0 ? '.' : '#') }, 0, VIEW_W / TILE, 2);
    });
    for (let sx = -(x % VIEW_W); sx < VIEW_W; sx += VIEW_W) ctx.drawImage(this.titleGround, sx, VIEW_H - 72, VIEW_W, 72);
  },

  drawTitle(ctx, g) {
    this.drawSky(ctx, g.time * 30, 330, g.time);
    this.drawTitleGround(ctx, 0);

    this.bigText(ctx, CONFIG.title, VIEW_W / 2, 110, 46, '#fff');
    if (g.debug) this.text(ctx, 'DEBUG', VIEW_W - 14, 20, 12, '#ff9f9f', 'right', true);
    this.text(ctx, txt('sousTitre', { prenom: CONFIG.friendName }), VIEW_W / 2, 160, 20, '#2c3e50', 'center', false);

    // le bouffon qui sautille, en grand, à gauche du texte
    const hop = g.time * 4;
    const fake = { x: -10, y: -28 - Math.abs(Math.sin(hop)) * 18, w: 20, h: 28, vx: 0, vy: Math.sin(hop * 2) > 0 ? -1 : 1,
                   onGround: false, facing: 1, anim: 0, invis: 0, isClone: false };
    ctx.save();
    ctx.translate(140, VIEW_H - 40);
    ctx.scale(2.2, 2.2);
    this.drawCharacter(ctx, fake, { clone: null, time: g.time });
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    rr(ctx, VIEW_W / 2 - 250, 195, 500, 210, 12); ctx.fill();
    const lines = typeof TEXTES === 'undefined' ? [] : (TEXTES.commandes || []).slice(0, 8);
    lines.forEach(([k, v], i) => {
      this.text(ctx, k, VIEW_W / 2 - 30, 220 + i * 24, 16, '#ffe66d', 'right', true);
      this.text(ctx, v, VIEW_W / 2 - 10, 220 + i * 24, 16, '#fff', 'left');
    });

    if (Math.floor(g.time * 2) % 2 === 0) {
      this.bigText(ctx, txt('commencer'), VIEW_W / 2, 440, 24, '#fff');
    }
  },

  drawEnd(ctx, g) {
    const grd = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    grd.addColorStop(0, '#2c1a4d');
    grd.addColorStop(1, '#7b3fa0');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    for (const b of g.balloons) {
      const bx = b.x + Math.sin(g.time * 1.5 + b.phase) * 12;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(bx, b.y + 26); ctx.quadraticCurveTo(bx + 6, b.y + 45, bx, b.y + 65); ctx.stroke();
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.ellipse(bx, b.y, 18, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(bx - 6, b.y - 8, 4, 7, -0.4, 0, Math.PI * 2); ctx.fill();
    }

    const t = g.stateTimer;
    const appear = Math.min(1, t / 1.2);

    ctx.globalAlpha = appear;
    const halo = ctx.createRadialGradient(VIEW_W / 2, 140, 10, VIEW_W / 2, 140, 110);
    halo.addColorStop(0, 'rgba(255,230,150,0.75)');
    halo.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(VIEW_W / 2, 140, 110, 0, Math.PI * 2); ctx.fill();
    ctx.font = `${Math.round(90 + Math.sin(g.time * 3) * 4)}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎂', VIEW_W / 2, 140);

    this.waveText(ctx, CONFIG.endMessage, VIEW_W / 2, 250, 54, g.time);
    this.waveText(ctx, CONFIG.friendName + ' !', VIEW_W / 2, 320, 64, g.time + 1);

    const secs = Math.floor(g.totalTime);
    this.text(ctx, txt('bilan', { morts: g.deaths, retry: g.retries, min: Math.floor(secs / 60), s: secs % 60 }), VIEW_W / 2, 410, 16, '#d6c6ff', 'center');
    if (t > 2) this.text(ctx, txt(Credits.list().length ? 'voirCredits' : 'retourTitre'), VIEW_W / 2, 505, 14, 'rgba(255,255,255,0.7)', 'center');
    ctx.globalAlpha = 1;

    for (const c of g.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  },

  drawMessage(ctx, msg) {
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.text(ctx, msg, VIEW_W / 2, VIEW_H / 2, 22, '#fff', 'center');
  },

  // ------------------------------------------------------------ Texte
  text(ctx, str, x, y, size, color, align = 'left', bold = false) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${UI_FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  },

  bigText(ctx, str, x, y, size, color) {
    ctx.font = `bold ${size}px ${UI_FONT}`;
    const w = ctx.measureText(str).width, max = VIEW_W - 60;
    if (w > max) { size *= max / w; ctx.font = `bold ${size}px ${UI_FONT}`; }   // texte trop long : on le réduit
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, size / 7);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  },

  waveText(ctx, str, x, y, size, time) {
    ctx.font = `bold ${size}px ${UI_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size / 7;
    const chars = [...str];
    const total = ctx.measureText(str).width;
    let cx = x - total / 2;
    chars.forEach((ch, i) => {
      const cw = ctx.measureText(ch).width;
      const cy = y + Math.sin(time * 4 + i * 0.5) * 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeText(ch, cx, cy);
      ctx.fillStyle = `hsl(${(time * 80 + i * 25) % 360}, 90%, 70%)`;
      ctx.fillText(ch, cx, cy);
      cx += cw;
    });
  },
};

// ================================================================ Crédits
// Les lignes de textes.js défilent pendant que les monstres courent après le bouffon.
const Credits = {
  SPEED: 45,               // pixels par seconde
  FROM: 420, HOLD: 210,    // hauteurs où apparaît le titre et où s'arrête la dernière ligne
  HEAD: 85, LINE: 62,      // place du titre, et d'un crédit
  NAME: 28,                // place de chaque nom en plus sous le même rôle
  WAIT: 5,                 // secondes d'arrêt sur la dernière ligne

  list() {
    const c = typeof TEXTES === 'undefined' ? null : TEXTES.credits;
    return Array.isArray(c) ? c.filter(l => Array.isArray(l)) : [];
  },
  size(entry) { return this.LINE + Math.max(0, entry.length - 2) * this.NAME; },
  height() { return this.HEAD + this.list().reduce((h, entry) => h + this.size(entry), 0) + 30; },
  scrollTime() { return (this.FROM + this.height() - this.HOLD) / this.SPEED; },
  duration() { return this.scrollTime() + this.WAIT; },

  draw(ctx, g) {
    const t = g.stateTimer, run = g.time * 150;
    Render.drawSky(ctx, run, 330, g.time);
    ctx.fillStyle = 'rgba(6,22,26,0.62)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    Render.drawTitleGround(ctx, run);
    this.parade(ctx, g);

    const top = this.FROM - Math.min(t, this.scrollTime()) * this.SPEED, mid = VIEW_W / 2;
    // Chaque ligne apparaît en bas et s'efface en haut
    const line = (y, fn) => {
      const a = clamp((400 - y) / 50, 0, 1) * clamp((y - 5) / 45, 0, 1);
      if (a <= 0) return;
      ctx.globalAlpha = a; fn(y); ctx.globalAlpha = 1;
    };
    line(top, y => Render.bigText(ctx, txt('creditsTitre'), mid, y, 42, '#ffe66d'));
    let at = top + this.HEAD;
    for (const entry of this.list()) {
      const [role, ...names] = entry.map(s => fillIn(s, { prenom: CONFIG.friendName }));
      line(at - 11, y => Render.text(ctx, role, mid, y, 15, '#a9dcc4', 'center'));
      names.forEach((name, i) => line(at + 11 + i * this.NAME, y => Render.text(ctx, name, mid, y, 23, '#fff', 'center', true)));
      at += this.size(entry);
    }
    line(top + this.height(), y => Render.bigText(ctx, txt('creditsFin'), mid, y, 40, '#ffe66d'));
    Render.text(ctx, txt('retourTitre'), VIEW_W - 20, 22, 13, 'rgba(255,255,255,0.6)', 'right');
  },

  // Le bouffon court devant, la jungle entière derrière lui
  parade(ctx, g) {
    const ground = VIEW_H - 40;
    [['dragon', 95, 1.15], ['golem', 235, 1.1], ['crapaud', 340, 1.1], ['crabe', 430, 1.1], ['loup', 530, 1.1], ['dodo', 625, 1.1]].forEach(([look, x, s], i) => {
      const art = CREATURES[look];
      ctx.save();
      ctx.translate(x + Math.sin(g.time * 1.3 + i * 2) * 10, ground);
      ctx.scale(s, s);
      art.draw(ctx, g.time * 1.4 + i, art.color, { walk: true, flee: false, smash: 0, charging: false });
      ctx.restore();
    });
    ctx.save();
    ctx.translate(765 + Math.sin(g.time * 0.9) * 14, ground);
    ctx.scale(1.6, 1.6);
    const hero = { x: -10, y: -28, w: 20, h: 28, vx: 190, vy: 0, onGround: true, facing: 1, anim: g.time * 1.2, invis: 0, isClone: false };
    Render.drawCharacter(ctx, hero, { clone: null, time: g.time });
    ctx.restore();
  },
};
