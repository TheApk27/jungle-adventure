'use strict';
// Petites fonctions utilitaires partagées par tout le moteur.

const VIEW_W = 960;   // résolution interne du canvas
const VIEW_H = 540;
const STEP = 1 / 60;  // pas de simulation fixe

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function approach(v, target, delta) {
  if (v < target) return Math.min(v + delta, target);
  if (v > target) return Math.max(v - delta, target);
  return v;
}

// Chevauchement de deux rectangles {x,y,w,h}, avec une marge optionnelle (tolérance)
function overlap(a, b, shrink = 0) {
  return a.x + shrink < b.x + b.w - shrink &&
         a.x + a.w - shrink > b.x + shrink &&
         a.y + shrink < b.y + b.h - shrink &&
         a.y + a.h - shrink > b.y + shrink;
}

// Texte de textes.js, avec ses {mots} remplacés. Clé affichée telle quelle si le fichier est illisible.
function txt(key, vars = {}) {
  if (typeof TEXTES === 'undefined') return `[${key}]`;
  return fillIn(TEXTES[key], vars);
}
function fillIn(str, vars) { return String(str ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m); }

function centerX(b) { return b.x + b.w / 2; }
function centerY(b) { return b.y + b.h / 2; }

// Chemin de rectangle arrondi (compatible tous navigateurs)
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const UI_FONT = '"Trebuchet MS","Segoe UI",Arial,sans-serif';
