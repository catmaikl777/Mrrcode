/* MrrCode AI Studio — процедурная генерация графики.
   Никаких внешних моделей изображений: только Canvas 2D, математика, градиенты и слои. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.SpriteGen) return;

  const S = {};

  const ANIMS = {
    idle: { frames: 4, fps: 6, loop: true },
    walk: { frames: 6, fps: 10, loop: true },
    run: { frames: 8, fps: 14, loop: true },
    jump: { frames: 4, fps: 10, loop: false },
    attack: { frames: 5, fps: 14, loop: false },
    hurt: { frames: 3, fps: 10, loop: false },
    death: { frames: 6, fps: 8, loop: false },
    fly: { frames: 4, fps: 10, loop: true },
    shoot: { frames: 5, fps: 12, loop: false }
  };

  const PALETTES = {
    cat: { body: '#e8944a', dark: '#a45a24', belly: '#f7d9b0', accent: '#3ec9d6', eye: '#2b8a5a', outline: '#2a1a12' },
    orange: { body: '#f08a3c', dark: '#b45a1c', belly: '#ffd9a8', accent: '#3d7bff', eye: '#59d98b', outline: '#2a1608' },
    slate: { body: '#8fa4c4', dark: '#4f6484', belly: '#dbe6f7', accent: '#ff5b6e', eye: '#ffe066', outline: '#16202f' },
    mint: { body: '#68d8a8', dark: '#2f8f68', belly: '#d8ffec', accent: '#ff7a59', eye: '#1d3f5c', outline: '#10291f' },
    violet: { body: '#a47bff', dark: '#5f3dbb', belly: '#e6dcff', accent: '#ffd166', eye: '#ffffff', outline: '#1d1430' },
    crimson: { body: '#e85b62', dark: '#9c2b33', belly: '#ffd2d2', accent: '#ffd166', eye: '#20242c', outline: '#2a0d10' }
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rgb(hex) {
    const h = String(hex).replace('#', '');
    const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    return { r: parseInt(n.slice(0, 2), 16), g: parseInt(n.slice(2, 4), 16), b: parseInt(n.slice(4, 6), 16) };
  }
  function hex(c) { return '#' + [c.r, c.g, c.b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
  function mix(a, b, t) { const x = rgb(a), y = rgb(b); return hex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t }); }
  function alpha(c, a) { const x = rgb(c); return 'rgba(' + x.r + ',' + x.g + ',' + x.b + ',' + a + ')'; }

  function palette(name, overrides) {
    const base = PALETTES[name] || PALETTES.orange;
    const out = Object.assign({}, base, overrides || {});
    out.highlight = mix(out.body, '#ffffff', 0.35);
    out.shadow = mix(out.dark, '#000000', 0.18);
    return out;
  }

  function seeded(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function ctx2d(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    return { cv, c };
  }

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function ellipse(c, x, y, rx, ry, rot) {
    c.beginPath();
    c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2);
  }

  function grad(c, x0, y0, x1, y1, c0, c1) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    return g;
  }

  /* ---------- позы ---------- */
  function poseFor(anim, i, n) {
    const t = n > 1 ? i / n : 0;
    const w = Math.sin(t * Math.PI * 2);
    const p = {
      bob: 0, lean: 0, squash: 1, stretch: 1, legA: 0, legB: 0, armA: 0, armB: 0,
      tail: 0, headTilt: 0, eyes: 'open', mouth: 'neutral', alpha: 1, rot: 0, glow: 0, muzzle: 0, wing: 0
    };
    switch (anim) {
      case 'idle':
        p.bob = Math.sin(t * Math.PI * 2) * 1.2;
        p.squash = 1 + Math.sin(t * Math.PI * 2) * 0.02;
        p.tail = Math.sin(t * Math.PI * 2) * 0.35;
        break;
      case 'walk':
        p.bob = Math.abs(w) * 1.6;
        p.legA = w * 5; p.legB = -w * 5;
        p.armA = -w * 3.5; p.armB = w * 3.5;
        p.tail = w * 0.5;
        break;
      case 'run':
        p.lean = 0.16;
        p.bob = Math.abs(w) * 2.2;
        p.legA = w * 8; p.legB = -w * 8;
        p.armA = -w * 6; p.armB = w * 6;
        p.tail = 0.9 + w * 0.25;
        p.mouth = 'open';
        break;
      case 'jump':
        p.bob = i === 0 ? 2 : -6 - i * 1.5;
        p.squash = i === 0 ? 1.12 : 0.94;
        p.stretch = i === 0 ? 0.9 : 1.08;
        p.legA = -7; p.legB = -5; p.armA = -8; p.armB = -8;
        p.mouth = 'open';
        break;
      case 'attack':
        p.lean = i < 2 ? -0.08 : 0.2;
        p.armA = i === 0 ? -14 : i === 1 ? -4 : 16;
        p.armB = i < 2 ? 6 : -4;
        p.legA = 3; p.legB = -3;
        p.mouth = 'open';
        p.muzzle = i >= 2 ? 1 : 0;
        break;
      case 'hurt':
        p.lean = -0.18;
        p.rot = i * 0.05;
        p.eyes = 'x';
        p.mouth = 'pain';
        p.alpha = i === 2 ? 0.85 : 1;
        break;
      case 'death':
        p.rot = i * 0.22;
        p.bob = i * 2.4;
        p.alpha = 1 - i * 0.12;
        p.eyes = 'x';
        p.mouth = 'pain';
        p.armA = -4; p.armB = -4;
        break;
      case 'fly':
        p.bob = Math.sin(t * Math.PI * 2) * 3;
        p.wing = Math.sin(t * Math.PI * 2) * 1;
        p.armA = -6 - p.wing * 6; p.armB = -6 + p.wing * 6;
        p.legA = -4; p.legB = -2;
        break;
      case 'shoot':
        p.lean = 0.1;
        p.armA = 16; p.armB = -4;
        p.muzzle = i === 1 || i === 2 ? 1 : 0;
        p.mouth = 'open';
        break;
    }
    return p;
  }

  /* ---------- рисование персонажа ---------- */
  function drawShadow(c, cx, cy, s, pal) {
    c.save();
    c.globalAlpha = 0.28;
    ellipse(c, cx, cy, s * 0.3, s * 0.09);
    c.fillStyle = '#000000';
    c.fill();
    c.restore();
  }

  function drawTail(c, x, y, s, pal, swing, kind) {
    c.save();
    c.strokeStyle = pal.outline;
    c.lineWidth = s * 0.075;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x, y);
    if (kind === 'robot') { c.lineTo(x - s * 0.18, y - s * 0.05); c.lineTo(x - s * 0.22, y + s * 0.06); }
    else {
      c.bezierCurveTo(x - s * 0.16, y - s * 0.02 + swing * s * 0.06, x - s * 0.22, y - s * 0.14 + swing * s * 0.1, x - s * 0.2, y - s * 0.2 + swing * s * 0.12);
    }
    c.stroke();
    c.strokeStyle = pal.dark;
    c.lineWidth = s * 0.045;
    c.stroke();
    c.restore();
  }

  function drawCatHead(c, cx, cy, s, pal, p) {
    const r = s * 0.21;
    // уши
    c.save();
    c.fillStyle = pal.body;
    c.strokeStyle = pal.outline;
    c.lineWidth = s * 0.022;
    for (const sgn of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx + sgn * r * 0.62, cy - r * 0.5);
      c.lineTo(cx + sgn * r * 0.95, cy - r * 1.18);
      c.lineTo(cx + sgn * r * 0.18, cy - r * 0.92);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(cx + sgn * r * 0.55, cy - r * 0.55);
      c.lineTo(cx + sgn * r * 0.8, cy - r * 0.98);
      c.lineTo(cx + sgn * r * 0.3, cy - r * 0.8);
      c.closePath();
      c.fillStyle = pal.accent;
      c.globalAlpha = 0.55;
      c.fill();
      c.globalAlpha = 1;
      c.fillStyle = pal.body;
    }
    c.restore();
    // голова
    ellipse(c, cx, cy, r, r * 0.94);
    c.fillStyle = grad(c, cx - r, cy - r, cx + r, cy + r, pal.highlight, pal.body);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.022; c.stroke();
    // полосы
    c.save();
    c.strokeStyle = pal.dark; c.globalAlpha = 0.55; c.lineWidth = s * 0.018; c.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.moveTo(cx + i * r * 0.34, cy - r * 0.82);
      c.quadraticCurveTo(cx + i * r * 0.42, cy - r * 0.6, cx + i * r * 0.3, cy - r * 0.44);
      c.stroke();
    }
    c.restore();
    // морда
    ellipse(c, cx, cy + r * 0.28, r * 0.62, r * 0.42);
    c.fillStyle = alpha(pal.belly, 0.95);
    c.fill();
    // глаза
    drawEyes(c, cx, cy - r * 0.08, s, pal, p, r);
    // нос и рот
    c.fillStyle = pal.accent;
    c.beginPath(); c.moveTo(cx - s * 0.022, cy + r * 0.16); c.lineTo(cx + s * 0.022, cy + r * 0.16); c.lineTo(cx, cy + r * 0.28); c.closePath(); c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.014; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx, cy + r * 0.3);
    if (p.mouth === 'open') { c.lineTo(cx, cy + r * 0.5); c.moveTo(cx - r * 0.16, cy + r * 0.42); c.quadraticCurveTo(cx, cy + r * 0.56, cx + r * 0.16, cy + r * 0.42); }
    else if (p.mouth === 'pain') { c.lineTo(cx - r * 0.1, cy + r * 0.46); c.moveTo(cx, cy + r * 0.3); c.lineTo(cx + r * 0.1, cy + r * 0.46); }
    else { c.moveTo(cx - r * 0.12, cy + r * 0.36); c.quadraticCurveTo(cx, cy + r * 0.42, cx + r * 0.12, cy + r * 0.36); }
    c.stroke();
    // усы
    c.globalAlpha = 0.7;
    for (const sgn of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        c.beginPath();
        c.moveTo(cx + sgn * r * 0.42, cy + r * (0.22 + k * 0.1));
        c.quadraticCurveTo(cx + sgn * r * 0.9, cy + r * (0.16 + k * 0.12), cx + sgn * r * 1.12, cy + r * (0.1 + k * 0.18));
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  function drawEyes(c, cx, cy, s, pal, p, r) {
    const ex = r * 0.34, ey = r * 0.02, er = Math.max(1.6, s * 0.036);
    for (const sgn of [-1, 1]) {
      const x = cx + sgn * ex;
      if (p.eyes === 'x') {
        c.strokeStyle = pal.outline; c.lineWidth = s * 0.02; c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x - er * 0.7, cy + ey - er * 0.7); c.lineTo(x + er * 0.7, cy + ey + er * 0.7);
        c.moveTo(x + er * 0.7, cy + ey - er * 0.7); c.lineTo(x - er * 0.7, cy + ey + er * 0.7);
        c.stroke();
        continue;
      }
      ellipse(c, x, cy + ey, er, er * 1.12);
      c.fillStyle = '#ffffff'; c.fill();
      ellipse(c, x + (sgn > 0 ? 0.4 : -0.4), cy + ey + er * 0.18, er * 0.5, er * 0.62);
      c.fillStyle = pal.eye; c.fill();
      ellipse(c, x + (sgn > 0 ? 0.1 : -0.1), cy + ey - er * 0.28, er * 0.2, er * 0.22);
      c.fillStyle = '#ffffff'; c.fill();
      c.strokeStyle = pal.outline; c.lineWidth = s * 0.01; ellipse(c, x, cy + ey, er, er * 1.12); c.stroke();
    }
  }

  function drawCatBody(c, cx, cy, s, pal, p) {
    const bw = s * 0.19 * p.squash, bh = s * 0.23 * p.stretch;
    ellipse(c, cx, cy, bw, bh);
    c.fillStyle = grad(c, cx - bw, cy - bh, cx + bw, cy + bh, pal.highlight, pal.body);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.022; c.stroke();
    // живот
    ellipse(c, cx, cy + bh * 0.24, bw * 0.62, bh * 0.58);
    c.fillStyle = alpha(pal.belly, 0.9); c.fill();
    // блик
    c.save();
    c.globalAlpha = 0.35;
    ellipse(c, cx - bw * 0.42, cy - bh * 0.42, bw * 0.3, bh * 0.22, -0.5);
    c.fillStyle = '#ffffff'; c.fill();
    c.restore();
    // шарф
    c.save();
    c.strokeStyle = pal.accent; c.lineWidth = s * 0.045; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - bw * 0.72, cy - bh * 0.42); c.quadraticCurveTo(cx, cy - bh * 0.5, cx + bw * 0.72, cy - bh * 0.42); c.stroke();
    c.globalAlpha = 0.8;
    c.beginPath(); c.moveTo(cx + bw * 0.55, cy - bh * 0.42); c.quadraticCurveTo(cx + bw * 0.95, cy - bh * 0.1, cx + bw * 0.62, cy + bh * 0.08); c.stroke();
    c.restore();
  }

  function drawLimbs(c, cx, cy, s, pal, p) {
    const lw = s * 0.062, lh = s * 0.16;
    c.save();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.075; c.lineCap = 'round';
    // ноги
    for (const [sgn, off] of [[-1, p.legA], [1, p.legB]]) {
      const x = cx + sgn * s * 0.09;
      c.beginPath(); c.moveTo(x, cy + s * 0.15); c.lineTo(x + off * 0.5, cy + s * 0.15 + lh); c.stroke();
    }
    c.strokeStyle = pal.dark; c.lineWidth = s * 0.045;
    for (const [sgn, off] of [[-1, p.legA], [1, p.legB]]) {
      const x = cx + sgn * s * 0.09;
      c.beginPath(); c.moveTo(x, cy + s * 0.15); c.lineTo(x + off * 0.5, cy + s * 0.15 + lh); c.stroke();
    }
    // лапы
    c.fillStyle = pal.belly;
    for (const [sgn, off] of [[-1, p.legA], [1, p.legB]]) {
      const x = cx + sgn * s * 0.09 + off * 0.5;
      ellipse(c, x, cy + s * 0.15 + lh, s * 0.04, s * 0.026);
      c.fill();
    }
    // руки
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.072; c.lineCap = 'round';
    for (const [sgn, off] of [[-1, p.armA], [1, p.armB]]) {
      const x = cx + sgn * s * 0.17;
      c.beginPath(); c.moveTo(x, cy - s * 0.04); c.lineTo(x + off * 0.6, cy + s * 0.09); c.stroke();
    }
    c.strokeStyle = pal.body; c.lineWidth = s * 0.04;
    for (const [sgn, off] of [[-1, p.armA], [1, p.armB]]) {
      const x = cx + sgn * s * 0.17;
      c.beginPath(); c.moveTo(x, cy - s * 0.04); c.lineTo(x + off * 0.6, cy + s * 0.09); c.stroke();
    }
    c.restore();
  }

  function drawSlime(c, cx, cy, s, pal, p) {
    const w = s * 0.28 * p.squash, h = s * 0.24 * p.stretch;
    c.save();
    c.beginPath();
    c.moveTo(cx - w, cy + h * 0.8);
    c.bezierCurveTo(cx - w * 1.05, cy - h * 0.4, cx - w * 0.55, cy - h, cx, cy - h);
    c.bezierCurveTo(cx + w * 0.55, cy - h, cx + w * 1.05, cy - h * 0.4, cx + w, cy + h * 0.8);
    c.closePath();
    c.fillStyle = grad(c, cx, cy - h, cx, cy + h, pal.highlight, pal.body);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.024; c.stroke();
    c.globalAlpha = 0.5;
    ellipse(c, cx - w * 0.35, cy - h * 0.35, w * 0.22, h * 0.14, -0.4);
    c.fillStyle = '#ffffff'; c.fill();
    c.globalAlpha = 1;
    c.restore();
    const r = s * 0.18;
    drawEyes(c, cx, cy - s * 0.02, s, pal, p, r);
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.016; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx - s * 0.05, cy + s * 0.07);
    c.quadraticCurveTo(cx, cy + s * 0.1 + (p.mouth === 'open' ? s * 0.03 : 0), cx + s * 0.05, cy + s * 0.07);
    c.stroke();
  }

  function drawRobot(c, cx, cy, s, pal, p) {
    const bw = s * 0.2, bh = s * 0.22;
    roundRect(c, cx - bw, cy - bh * 0.6, bw * 2, bh * 1.6, s * 0.05);
    c.fillStyle = grad(c, cx - bw, cy - bh, cx + bw, cy + bh, pal.highlight, pal.body);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.024; c.stroke();
    c.strokeStyle = pal.dark; c.lineWidth = s * 0.014;
    c.beginPath(); c.moveTo(cx - bw * 0.75, cy - bh * 0.1); c.lineTo(cx + bw * 0.75, cy - bh * 0.1); c.stroke();
    ellipse(c, cx, cy - bh * 0.22, s * 0.028, s * 0.028);
    c.fillStyle = p.glow ? pal.accent : pal.eye; c.fill();
    c.strokeStyle = pal.accent; c.lineWidth = s * 0.018;
    c.beginPath(); c.moveTo(cx, cy - bh * 0.6); c.lineTo(cx, cy - bh * 0.95); c.stroke();
    c.beginPath(); c.arc(cx, cy - bh * 1.02, s * 0.026, 0, Math.PI * 2); c.fillStyle = pal.accent; c.fill();
    drawEyes(c, cx, cy - s * 0.08, s, pal, p, s * 0.15);
    drawLimbs(c, cx, cy, s, pal, p);
    // наплечники
    c.fillStyle = pal.dark;
    ellipse(c, cx - s * 0.17, cy - s * 0.05, s * 0.06, s * 0.045); c.fill();
    ellipse(c, cx + s * 0.17, cy - s * 0.05, s * 0.06, s * 0.045); c.fill();
  }

  function drawKnight(c, cx, cy, s, pal, p) {
    drawCatBody(c, cx, cy, s, pal, p);
    const r = s * 0.2;
    // шлем
    ellipse(c, cx, cy - s * 0.24, r, r * 0.9);
    c.fillStyle = grad(c, cx - r, cy - s * 0.24 - r, cx + r, cy - s * 0.24 + r, mix(pal.body, '#ffffff', 0.5), pal.dark);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.022; c.stroke();
    roundRect(c, cx - r * 0.72, cy - s * 0.25, r * 1.44, r * 0.42, s * 0.02);
    c.fillStyle = 'rgba(20,28,40,.7)'; c.fill();
    drawEyes(c, cx, cy - s * 0.23, s, Object.assign({}, pal, { eye: '#ffd166' }), p, r * 0.75);
    // плюмаж
    c.strokeStyle = pal.accent; c.lineWidth = s * 0.04; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx, cy - s * 0.43); c.quadraticCurveTo(cx - s * 0.08, cy - s * 0.55, cx - s * 0.16, cy - s * 0.5); c.stroke();
    // меч
    c.save();
    c.translate(cx + s * 0.2, cy + s * 0.02);
    c.rotate(-0.5 + (p.armA || 0) * 0.02);
    c.fillStyle = '#cfd8e6'; c.fillRect(-s * 0.015, -s * 0.26, s * 0.03, s * 0.24);
    c.fillStyle = pal.accent; c.fillRect(-s * 0.06, -s * 0.03, s * 0.12, s * 0.025);
    c.restore();
  }

  function drawBird(c, cx, cy, s, pal, p) {
    const bw = s * 0.18, bh = s * 0.16;
    ellipse(c, cx, cy, bw, bh);
    c.fillStyle = grad(c, cx, cy - bh, cx, cy + bh, pal.highlight, pal.body);
    c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.02; c.stroke();
    // крылья
    for (const sgn of [-1, 1]) {
      c.save();
      c.translate(cx + sgn * bw * 0.75, cy - s * 0.01);
      c.rotate(sgn * (0.35 + p.wing * 0.5));
      ellipse(c, sgn * s * 0.06, 0, s * 0.1, s * 0.05);
      c.fillStyle = pal.dark; c.fill();
      c.strokeStyle = pal.outline; c.lineWidth = s * 0.012; c.stroke();
      c.restore();
    }
    // голова
    const hx = cx + s * 0.13, hy = cy - s * 0.14;
    ellipse(c, hx, hy, s * 0.12, s * 0.11);
    c.fillStyle = pal.highlight; c.fill(); c.strokeStyle = pal.outline; c.stroke();
    // клюв
    c.beginPath(); c.moveTo(hx + s * 0.1, hy); c.lineTo(hx + s * 0.19, hy + s * 0.025); c.lineTo(hx + s * 0.1, hy + s * 0.05); c.closePath();
    c.fillStyle = '#ffb347'; c.fill(); c.stroke();
    drawEyes(c, hx, hy - s * 0.01, s, pal, p, s * 0.1);
    // лапы
    c.strokeStyle = '#ffb347'; c.lineWidth = s * 0.02; c.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      c.beginPath(); c.moveTo(cx + sgn * s * 0.05, cy + bh * 0.8); c.lineTo(cx + sgn * s * 0.05, cy + bh * 1.4); c.stroke();
    }
  }

  function drawPlant(c, cx, cy, s, pal, p) {
    c.save();
    // горшок
    c.beginPath(); c.moveTo(cx - s * 0.14, cy + s * 0.12); c.lineTo(cx + s * 0.14, cy + s * 0.12); c.lineTo(cx + s * 0.1, cy + s * 0.3); c.lineTo(cx - s * 0.1, cy + s * 0.3); c.closePath();
    c.fillStyle = grad(c, cx - s * 0.14, cy, cx + s * 0.14, cy, '#b5653f', '#7c3f24'); c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.018; c.stroke();
    // стебель
    c.strokeStyle = pal.dark; c.lineWidth = s * 0.035; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx, cy + s * 0.14); c.quadraticCurveTo(cx - s * 0.02, cy - s * 0.05, cx + s * 0.02, cy - s * 0.16); c.stroke();
    // листья
    for (const sgn of [-1, 1]) {
      c.save(); c.translate(cx + sgn * s * 0.02, cy - s * 0.02); c.rotate(sgn * (0.6 + p.armA * 0.02));
      ellipse(c, sgn * s * 0.1, 0, s * 0.11, s * 0.055);
      c.fillStyle = grad(c, 0, -s * 0.05, 0, s * 0.05, pal.highlight, pal.body); c.fill();
      c.strokeStyle = pal.outline; c.lineWidth = s * 0.012; c.stroke();
      c.restore();
    }
    // лицо на листе
    ellipse(c, cx + s * 0.02, cy - s * 0.16, s * 0.1, s * 0.08);
    c.fillStyle = pal.highlight; c.fill(); c.strokeStyle = pal.outline; c.lineWidth = s * 0.014; c.stroke();
    drawEyes(c, cx + s * 0.02, cy - s * 0.17, s, pal, p, s * 0.08);
    c.restore();
  }

  function drawHumanoid(c, cx, cy, s, pal, p) {
    // голова
    ellipse(c, cx, cy - s * 0.22, s * 0.12, s * 0.13);
    c.fillStyle = grad(c, cx, cy - s * 0.35, cx, cy - s * 0.09, pal.highlight, pal.body); c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.02; c.stroke();
    // волосы
    c.beginPath(); c.arc(cx, cy - s * 0.245, s * 0.125, Math.PI * 1.05, Math.PI * 1.95); c.fillStyle = pal.dark; c.fill();
    drawEyes(c, cx, cy - s * 0.215, s, pal, Object.assign({}, p, { eyes: p.eyes }), s * 0.11);
    // тело
    roundRect(c, cx - s * 0.1, cy - s * 0.1, s * 0.2, s * 0.22, s * 0.04);
    c.fillStyle = grad(c, cx - s * 0.1, cy, cx + s * 0.1, cy, pal.highlight, pal.body); c.fill();
    c.strokeStyle = pal.outline; c.lineWidth = s * 0.018; c.stroke();
    // пояс
    c.fillStyle = pal.accent; c.fillRect(cx - s * 0.1, cy + s * 0.06, s * 0.2, s * 0.022);
    drawLimbs(c, cx, cy + s * 0.03, s * 0.9, pal, p);
  }

  function drawCreature(c, s, kind, pal, p, cx, cy) {
    c.save();
    c.translate(cx, cy);
    c.rotate(p.rot || 0);
    c.rotate((p.lean || 0) * 0.5);
    c.scale(p.squash, p.stretch);
    c.translate(-cx, -cy + (p.bob || 0));
    c.globalAlpha = p.alpha == null ? 1 : p.alpha;
    c.lineJoin = 'round';

    drawShadow(c, cx, cy + s * 0.34, s, pal);
    if (kind === 'slime') drawSlime(c, cx, cy, s, pal, p);
    else if (kind === 'robot') { drawTail(c, cx - s * 0.16, cy + s * 0.05, s, pal, p.tail, 'robot'); drawRobot(c, cx, cy, s, pal, p); }
    else if (kind === 'knight') { drawTail(c, cx - s * 0.17, cy + s * 0.06, s, pal, p.tail, 'cat'); drawKnight(c, cx, cy, s, pal, p); }
    else if (kind === 'bird') drawBird(c, cx, cy, s, pal, p);
    else if (kind === 'plant') drawPlant(c, cx, cy, s, pal, p);
    else if (kind === 'humanoid') drawHumanoid(c, cx, cy, s, pal, p);
    else {
      // cat / generic
      drawTail(c, cx - s * 0.15, cy + s * 0.08, s, pal, p.tail, 'cat');
      drawLimbs(c, cx, cy, s, pal, p);
      drawCatBody(c, cx, cy, s, pal, p);
      drawCatHead(c, cx + s * 0.01, cy - s * 0.26, s, pal, p);
      if (p.muzzle) {
        c.save();
        c.globalAlpha = 0.9;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ellipse(c, cx + Math.cos(a) * s * 0.2, cy - s * 0.26 + Math.sin(a) * s * 0.2, s * 0.035, s * 0.035);
          c.fillStyle = i % 2 ? '#ffe066' : '#ff9f43'; c.fill();
        }
        c.restore();
      }
    }
    c.restore();
  }

  /* ---------- сборка листа ---------- */
  function sheet(kind, pal, size, anim) {
    const conf = ANIMS[anim] || ANIMS.idle;
    const n = conf.frames;
    const scale = 4;
    const cell = size * scale;
    const out = ctx2d(cell * n, cell);
    const o = out.c;
    for (let i = 0; i < n; i++) {
      const cellCtx = ctx2d(cell, cell);
      const p = poseFor(anim, i, n);
      drawCreature(cellCtx.c, cell, kind, pal, p, cell / 2, cell / 2 + cell * 0.02);
      o.drawImage(cellCtx.cv, i * cell, 0);
    }
    const final = ctx2d(size * n, size);
    final.c.imageSmoothingEnabled = true;
    final.c.imageSmoothingQuality = 'high';
    final.c.drawImage(out.cv, 0, 0, size * n, size);
    return { dataUrl: final.cv.toDataURL('image/png'), frames: { cols: n, rows: 1 }, fps: conf.fps, loop: conf.loop };
  }

  function singleFrame(kind, pal, size, anim) {
    const scale = 4;
    const cell = size * scale;
    const src = ctx2d(cell, cell);
    const p = poseFor(anim || 'idle', 0, (ANIMS[anim] || ANIMS.idle).frames);
    drawCreature(src.c, cell, kind, pal, p, cell / 2, cell / 2 + cell * 0.02);
    const final = ctx2d(size, size);
    final.c.imageSmoothingEnabled = true;
    final.c.imageSmoothingQuality = 'high';
    final.c.drawImage(src.cv, 0, 0, size, size);
    return final.cv.toDataURL('image/png');
  }

  function install(name, dataUrl, meta, persist) {
    const s = window.MrrHost.state;
    const img = new Image();
    img.src = dataUrl;
    const entry = {
      name, dataUrl, img, frames: meta.frames || null,
      sizeKb: Math.max(1, Math.round(dataUrl.length * 0.75 / 1024)),
      mrrai: Object.assign({ kind: 'sprite', at: new Date().toISOString() }, meta || {})
    };
    const idx = s.sprites.findIndex((x) => x.name === name);
    if (idx >= 0) s.sprites[idx] = entry; else s.sprites.push(entry);
    window.MrrHost.renderFiles();
    if (persist !== false) { try { window.MrrHost.saveProjectNamed(false); } catch (_) {} }
    if (window.MrrAI.ProjectBrain) window.MrrAI.ProjectBrain.invalidate();
    return { name, frames: entry.frames, sizeKb: entry.sizeKb, width: meta.width || null, height: meta.height || null };
  }

  function resolveKind(text) {
    const t = String(text || '').toLowerCase();
    if (/слиз|slime|желе/.test(t)) return 'slime';
    if (/робот|robot|дрон|droid|mech/.test(t)) return 'robot';
    if (/рыцар|knight|воин|warrior|paladin/.test(t)) return 'knight';
    if (/птиц|bird|ворон|crow|fly|лета/.test(t)) return 'bird';
    if (/растен|plant|цвет|flower|дерев/.test(t)) return 'plant';
    if (/человек|human|hero|герой|персонаж|adventurer/.test(t)) return 'humanoid';
    return 'cat';
  }

  S.ANIMS = ANIMS;
  S.PALETTES = PALETTES;
  S.palette = palette;
  S.resolveKind = resolveKind;

  S.createCharacter = function (opts) {
    const o = opts || {};
    const base = String(o.name || 'hero').replace(/[^\wА-Яа-яЁё-]/g, '_');
    const kind = o.kind && o.kind !== 'auto' ? resolveKind(o.kind) : resolveKind((o.description || '') + ' ' + (o.kind || ''));
    const pal = palette(o.palette || 'orange', o.colors || {});
    const size = clamp(Number(o.size) || 64, 32, 128);
    const anims = Array.isArray(o.animations) && o.animations.length ? o.animations.filter((a) => ANIMS[a]) : ['idle', 'walk', 'jump', 'attack', 'hurt', 'death'];
    const assets = [];
    for (const anim of anims) {
      const conf = ANIMS[anim];
      const name = base + '_' + anim;
      const sh = sheet(kind, pal, size, anim);
      assets.push(install(name, sh.dataUrl, {
        frames: { cols: conf.frames, rows: 1 }, fps: conf.fps, kind, animation: anim,
        width: size * conf.frames, height: size, palette: o.palette || 'orange'
      }, false));
    }
    // статичный первый кадр idle под базовым именем
    const staticName = base;
    install(staticName, singleFrame(kind, pal, size, 'idle'), { frames: null, kind, animation: 'idle', width: size, height: size, palette: o.palette || 'orange' }, false);
    try { window.MrrHost.saveProjectNamed(false); } catch (_) {}
    return {
      base, kind, size, palette: o.palette || 'orange',
      assets,
      usage: 'sprite("' + base + '", x, y, ' + size + ', ' + size + '); spriteAnim("' + base + '_walk", x, y, ' + size + ', ' + size + ', ' + size + ', ' + size + ', ' + ANIMS.walk.fps + ');'
    };
  };

  S.createAnimation = function (opts) {
    const o = opts || {};
    return S.createCharacter(Object.assign({}, o, {
      animations: [o.animation || 'idle']
    }));
  };

  /* ---------- тайлы ---------- */
  S.createTiles = function (opts) {
    const o = opts || {};
    const size = clamp(Number(o.tileSize) || 32, 8, 128);
    const theme = String(o.theme || 'grass');
    const variants = clamp(Number(o.variants) || 8, 1, 32);
    const rand = seeded(o.seed || 7);
    const cell = size * 4;
    const sheetCv = ctx2d(cell * variants, cell);
    for (let v = 0; v < variants; v++) {
      const c = sheetCv.c;
      c.save();
      c.translate(v * cell, 0);
      const baseHue = theme === 'lava' ? 12 : theme === 'water' ? 205 : theme === 'stone' ? 220 : theme === 'brick' ? 14 : 105;
      const top = 'hsl(' + baseHue + ',' + (theme === 'stone' ? 12 : 45) + '%,' + (theme === 'stone' ? 58 : 48) + '%)';
      const bot = 'hsl(' + baseHue + ',' + (theme === 'stone' ? 10 : 38) + '%,' + (theme === 'stone' ? 34 : 30) + '%)';
      c.fillStyle = grad(c, 0, 0, 0, cell, top, bot);
      c.fillRect(0, 0, cell, cell);
      // текстура
      c.globalAlpha = 0.18;
      for (let i = 0; i < 90; i++) {
        const r = size * (0.01 + rand() * 0.05);
        c.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
        c.beginPath(); c.arc(rand() * cell, rand() * cell, r, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
      if (theme === 'brick') {
        c.strokeStyle = 'rgba(40,16,8,.55)'; c.lineWidth = cell * 0.05;
        for (let row = 0; row < 2; row++) {
          const y = (row + 1) * cell / 2;
          c.beginPath(); c.moveTo(0, y); c.lineTo(cell, y); c.stroke();
          const off = row % 2 ? cell / 4 : cell / 2;
          c.beginPath(); c.moveTo(off, y - cell / 2); c.lineTo(off, y); c.stroke();
        }
      }
      if (theme === 'grass') {
        c.globalAlpha = 0.7;
        for (let i = 0; i < 22; i++) {
          const x = rand() * cell;
          c.strokeStyle = 'hsl(120,55%,' + (40 + rand() * 20) + '%)';
          c.lineWidth = size * 0.02;
          c.beginPath(); c.moveTo(x, cell * 0.36); c.quadraticCurveTo(x - size * 0.04, cell * 0.2, x + (rand() - 0.5) * size * 0.1, cell * 0.12); c.stroke();
        }
        c.globalAlpha = 1;
      }
      if (theme === 'stone') {
        c.strokeStyle = 'rgba(20,26,36,.5)'; c.lineWidth = cell * 0.03;
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.moveTo(rand() * cell, rand() * cell);
          c.lineTo(rand() * cell, rand() * cell);
          c.stroke();
        }
      }
      // контур тайла
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = cell * 0.03;
      c.strokeRect(0, 0, cell, cell);
      // блик сверху
      c.fillStyle = 'rgba(255,255,255,.18)';
      c.fillRect(0, 0, cell, cell * 0.06);
      c.restore();
    }
    const final = ctx2d(size * variants, size);
    final.c.imageSmoothingQuality = 'high';
    final.c.drawImage(sheetCv.cv, 0, 0, size * variants, size);
    const name = String(o.name || theme + '_tiles').replace(/[^\wА-Яа-яЁё-]/g, '_');
    return install(name, final.cv.toDataURL('image/png'), { frames: { cols: variants, rows: 1 }, kind: 'tileset', tileSize: size, theme });
  };

  /* ---------- фон ---------- */
  S.createBackground = function (opts) {
    const o = opts || {};
    const w = clamp(Number(o.width) || 800, 64, 1600);
    const h = clamp(Number(o.height) || 450, 64, 900);
    const theme = String(o.theme || 'night');
    const cv = ctx2d(w * 2, h * 2);
    const c = cv.c;
    const rand = seeded(o.seed || 11);
    let sky0 = '#0b1220', sky1 = '#22355a', ground = '#16241a';
    if (theme === 'sunset') { sky0 = '#2b1b4d'; sky1 = '#ff8a5c'; ground = '#3a2438'; }
    if (theme === 'forest') { sky0 = '#08170f'; sky1 = '#2c5a3a'; ground = '#14291a'; }
    if (theme === 'cave') { sky0 = '#0a0d14'; sky1 = '#243040'; ground = '#1a1e25'; }
    if (theme === 'ice') { sky0 = '#0d2233'; sky1 = '#9fd8ff'; ground = '#dff2ff'; }
    const g = c.createLinearGradient(0, 0, 0, h * 2);
    g.addColorStop(0, sky0); g.addColorStop(1, sky1);
    c.fillStyle = g; c.fillRect(0, 0, w * 2, h * 2);
    // звёзды / снег
    for (let i = 0; i < 140; i++) {
      c.globalAlpha = 0.3 + rand() * 0.7;
      c.fillStyle = '#ffffff';
      const r = (theme === 'ice' ? 1.5 : 0.8) * (0.5 + rand());
      c.beginPath(); c.arc(rand() * w * 2, rand() * h * 1.2, r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // дальние горы / лес
    for (let layer = 0; layer < 3; layer++) {
      const baseY = h * 2 * (0.55 + layer * 0.1);
      const amp = h * (0.18 - layer * 0.04);
      c.beginPath(); c.moveTo(0, h * 2);
      for (let x = 0; x <= w * 2; x += 30) {
        c.lineTo(x, baseY - Math.sin(x * 0.004 + layer * 2) * amp - rand() * 8);
      }
      c.lineTo(w * 2, h * 2); c.closePath();
      c.fillStyle = theme === 'forest' ? 'rgba(10,30,18,' + (0.35 + layer * 0.15) + ')' : 'rgba(10,18,32,' + (0.25 + layer * 0.15) + ')';
      c.fill();
    }
    // земля
    const gg = c.createLinearGradient(0, h * 1.55, 0, h * 2);
    gg.addColorStop(0, ground); gg.addColorStop(1, '#0a0f0a');
    c.fillStyle = gg; c.fillRect(0, h * 1.55, w * 2, h * 0.45);
    if (theme === 'grass' || theme === 'forest') {
      for (let i = 0; i < 240; i++) {
        const x = rand() * w * 2, y = h * 1.55 + rand() * h * 0.4;
        c.strokeStyle = 'rgba(90,180,90,.35)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rand() - 0.5) * 8, y - 8 - rand() * 14); c.stroke();
      }
    }
    const final = ctx2d(w, h);
    final.c.imageSmoothingQuality = 'high';
    final.c.drawImage(cv.cv, 0, 0, w, h);
    const name = String(o.name || theme + '_bg').replace(/[^\wА-Яа-яЁё-]/g, '_');
    return install(name, final.cv.toDataURL('image/png'), { frames: null, kind: 'background', width: w, height: h, theme });
  };

  S.generateIcon = function (opts) {
    const o = opts || {};
    const size = clamp(Number(o.size) || 64, 16, 256);
    const cv = ctx2d(size * 4, size * 4);
    const c = cv.c;
    const pal = palette(o.palette || 'violet');
    c.save(); c.scale(4, 4);
    roundRect(c, 2, 2, size - 4, size - 4, size * 0.22);
    const g = c.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, pal.highlight); g.addColorStop(1, pal.dark);
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = '#ffffff';
    c.font = '700 ' + Math.round(size * 0.44) + 'px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(o.glyph || '◆').slice(0, 2), size / 2, size / 2 + size * 0.03);
    c.restore();
    const final = ctx2d(size, size);
    final.c.imageSmoothingQuality = 'high';
    final.c.drawImage(cv.cv, 0, 0, size, size);
    const name = String(o.name || 'icon').replace(/[^\wА-Яа-яЁё-]/g, '_');
    return install(name, final.cv.toDataURL('image/png'), { frames: null, kind: 'icon', width: size, height: size });
  };

  S.remove = function (name) {
    const s = window.MrrHost.state;
    const before = s.sprites.length;
    s.sprites = s.sprites.filter((x) => x.name !== name);
    window.MrrHost.renderFiles();
    try { window.MrrHost.saveProjectNamed(false); } catch (_) {}
    if (window.MrrAI.ProjectBrain) window.MrrAI.ProjectBrain.invalidate();
    return s.sprites.length !== before;
  };

  S.list = function () {
    return window.MrrHost.state.sprites.map((s) => ({
      name: s.name, w: s.img && s.img.naturalWidth || 0, h: s.img && s.img.naturalHeight || 0,
      frames: s.frames || null, kb: s.sizeKb || 0, generated: !!s.mrrai, kind: s.mrrai && s.mrrai.kind
    }));
  };

  M.SpriteGen = S;
})();
