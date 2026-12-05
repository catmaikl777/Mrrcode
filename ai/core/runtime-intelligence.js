/* MrrCode AI Studio — Runtime Intelligence.
   Реальное состояние игры: ошибки, FPS, сцена, объекты, переменные, скриншоты. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.RuntimeIntel) return;

  const errors = [];
  const MAX_ERRORS = 200;
  let installed = false;
  let screenshots = [];

  function host() { return window.MrrHost; }
  function E() { return host().Engine; }

  function record(type, text) {
    const t = String(text == null ? '' : text).slice(0, 4000);
    if (!t.trim()) return;
    errors.push({ at: Date.now(), type: type || 'log', text: t });
    while (errors.length > MAX_ERRORS) errors.shift();
  }

  const R = {};

  R.install = function () {
    if (installed) return;
    installed = true;
    const orig = window.logConsole;
    if (typeof orig === 'function') {
      window.logConsole = function (text, type) {
        if (type === 'error' || type === 'warn') record(type, text);
        try { return orig.apply(this, arguments); } catch (_) { return null; }
      };
    }
    window.addEventListener('error', (e) => {
      record('error', (e.message || 'Ошибка') + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : ''));
    });
    window.addEventListener('unhandledrejection', (e) => {
      const r = e.reason;
      record('error', 'Promise: ' + (r && r.message ? r.message : String(r)));
    });
    const el = document.getElementById('gameErrorMsg');
    if (el) {
      try {
        new MutationObserver(() => { if (el.textContent.trim()) record('error', el.textContent.trim()); })
          .observe(el, { childList: true, characterData: true, subtree: true });
      } catch (_) {}
    }
  };

  R.errors = function (opts) {
    const o = opts || {};
    let list = errors.slice();
    if (o.since) list = list.filter((e) => e.at >= o.since);
    if (o.type) list = list.filter((e) => e.type === o.type);
    if (o.limit) list = list.slice(-o.limit);
    return list.map((e) => ({ at: new Date(e.at).toISOString(), type: e.type, text: e.text }));
  };
  R.errorCount = function () { return errors.length; };
  R.clearErrors = function () { errors.length = 0; };

  R.running = function () { return !!(E() && E().running); };
  R.paused = function () { return !!(E() && E().paused); };
  R.frames = function () { return E() ? E().frames : 0; };
  R.fps = function () {
    const e = E();
    if (!e || !e.running) return 0;
    if (e.fps && e.fps > 0) return Math.round(e.fps * 10) / 10;
    const dt = e.curDt || 0;
    return dt > 0 ? Math.round((1 / dt) * 10) / 10 : 0;
  };

  R.runtimeScene = function () {
    const e = E();
    if (!e || !Array.isArray(e.runtimeScene)) return [];
    return e.runtimeScene.map((o) => ({
      name: o.name, type: o.type, x: Math.round(Number(o.x) || 0), y: Math.round(Number(o.y) || 0),
      w: o.w, h: o.h, r: o.r, vx: o.vx, vy: o.vy, color: o.color, text: o.text,
      layer: o.layer, visible: o.visible !== false,
      solid: !!(o.solid || o.collider || o.isSolid || o.tag === 'solid' || (Array.isArray(o.tags) && o.tags.indexOf('solid') >= 0)),
      tags: o.tags || []
    }));
  };

  R.handlers = function () {
    const e = E();
    return e && e.handlers ? Object.keys(e.handlers) : [];
  };

  R.vars = function (names) {
    const e = E();
    if (!e || !e.env || !e.env.vars) return {};
    const out = {};
    let list;
    if (Array.isArray(names) && names.length) list = names;
    else {
      list = [];
      for (const [k, v] of e.env.vars) {
        if (v && v.__pf) continue;
        list.push(k);
        if (list.length >= 60) break;
      }
    }
    for (const n of list) {
      let v;
      try { v = e.env.vars.get(n); } catch (_) { continue; }
      if (v && v.__pf) { out[n] = '[function]'; continue; }
      if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) out[n] = v;
      else if (Array.isArray(v)) out[n] = v.slice(0, 20);
      else if (typeof v === 'object') {
        const o = {};
        let i = 0;
        for (const k of Object.keys(v)) { if (i++ >= 20) break; const x = v[k]; if (x == null || ['string', 'number', 'boolean'].includes(typeof x)) o[k] = x; }
        out[n] = o;
      }
    }
    return out;
  };

  R.screenshot = function () {
    const e = E();
    const cv = host().gameCanvas;
    if (!cv) return { ok: false, error: 'Игровое поле недоступно' };
    try {
      const dataUrl = cv.toDataURL('image/png');
      const item = { id: 'shot' + Date.now().toString(36), at: Date.now(), dataUrl, size: Math.round(dataUrl.length * 0.75) };
      screenshots.unshift(item);
      while (screenshots.length > 6) screenshots.pop();
      return { ok: true, id: item.id, size: item.size };
    } catch (err) {
      return { ok: false, error: 'Canvas защищён или пуст: ' + err.message };
    }
  };
  R.getScreenshot = function (id) {
    const s = screenshots.find((x) => x.id === id) || screenshots[0];
    return s ? s.dataUrl : null;
  };
  R.screenshots = function () { return screenshots.map((s) => ({ id: s.id, at: s.at, size: s.size })); };

  R.wait = function (ms) { return new Promise((r) => setTimeout(r, Math.max(0, Math.min(15000, ms)))); };

  R.ensureGame = async function (timeout) {
    if (!R.running()) {
      host().startGame();
      await R.wait(120);
    }
    const limit = timeout || 1500;
    const t0 = Date.now();
    while (Date.now() - t0 < limit) {
      if (R.running() && E().frames > 2) break;
      await R.wait(60);
      if (host().state && !R.running() && R.errorCount()) break;
    }
    if (R.running() && document.hidden && E().frames < 3 && typeof host().pumpFrames === 'function') {
      host().pumpFrames(8, 16);
    }
    return R.running();
  };

  R.start = function () { host().startGame(); return R.running(); };
  R.stop = function () { host().stopGame(); return !R.running(); };
  R.restart = async function () {
    if (R.running()) host().stopGame();
    await R.wait(80);
    host().startGame();
    await R.wait(120);
    return R.running();
  };

  R.pointer = function (x, y, type) {
    const cv = host().gameCanvas;
    if (!cv) return false;
    const r = cv.getBoundingClientRect();
    const cx = r.left + (Number(x) / 800) * r.width;
    const cy = r.top + (Number(y) / 450) * r.height;
    try {
      const ev = new PointerEvent(type || 'pointerdown', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true,
        clientX: cx, clientY: cy
      });
      cv.dispatchEvent(ev);
      return true;
    } catch (_) {
      return false;
    }
  };

  R.inspectCollisions = function (name) {
    const list = R.runtimeScene();
    const target = list.find((o) => o.name === name);
    if (!target) return { ok: false, error: 'Объект «' + name + '» не найден в runtime-сцене' };
    const tw = target.type === 'circle' ? (target.r || 0) * 2 : (target.w || 0);
    const th = target.type === 'circle' ? (target.r || 0) * 2 : (target.h || 0);
    const hits = [];
    for (const o of list) {
      if (o === target) continue;
      if (!(o.solid || o.tags.indexOf('solid') >= 0)) continue;
      const ow = o.type === 'circle' ? (o.r || 0) * 2 : (o.w || 0);
      const oh = o.type === 'circle' ? (o.r || 0) * 2 : (o.h || 0);
      if (target.x < o.x + ow && target.x + tw > o.x && target.y < o.y + oh && target.y + th > o.y) {
        hits.push({ name: o.name, x: o.x, y: o.y, w: ow, h: oh });
      }
    }
    return { ok: true, object: target, collisions: hits, ground: hits.some((h) => h.y >= target.y + th - 4) };
  };

  R.gameError = function () {
    const el = document.getElementById('gameErrorMsg');
    return el ? String(el.textContent || '').trim() : '';
  };

  R.install();
  M.RuntimeIntel = R;
})();
