/* MrrCode AI Studio — Transaction Manager.
   Контрольные точки, история, diff, откат задачи и восстановление проекта. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Transactions) return;

  function host() { return window.MrrHost; }
  function st() { return host().state; }

  let seq = 0;
  const history = [];
  let active = null;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function snap() {
    const s = st();
    return {
      id: 'tx' + Date.now().toString(36) + (++seq),
      at: new Date().toISOString(),
      files: clone(s.files),
      scene: s.scene.map((o) => Object.assign({}, o)),
      layers: clone(s.layers || []),
      activeLayer: s.activeLayer,
      activeFile: s.activeFile,
      entryFile: host().entryFile,
      sprites: (s.sprites || []).map((sp) => ({
        name: sp.name, dataUrl: sp.dataUrl, frames: sp.frames || null, mrrai: sp.mrrai || null, sizeKb: sp.sizeKb || 0
      })),
      sounds: (s.sounds || []).map((x) => ({ name: x.name, dataUrl: x.dataUrl, type: x.type || '' }))
    };
  }

  function restore(snapshot) {
    const s = st();
    s.files = {};
    for (const k of Object.keys(snapshot.files)) s.files[k] = String(snapshot.files[k]);
    s.scene = snapshot.scene.map((o) => Object.assign({}, o));
    s.layers = clone(snapshot.layers || []);
    s.activeLayer = snapshot.activeLayer;
    s.activeFile = Object.prototype.hasOwnProperty.call(s.files, snapshot.activeFile) ? snapshot.activeFile : Object.keys(s.files)[0];
    s.sprites = (snapshot.sprites || []).map((sp) => {
      const img = new Image();
      img.src = sp.dataUrl;
      return { name: sp.name, dataUrl: sp.dataUrl, img, frames: sp.frames || null, mrrai: sp.mrrai || null, sizeKb: sp.sizeKb || 1 };
    });
    s.sounds = (snapshot.sounds || []).map((x) => ({ name: x.name, dataUrl: x.dataUrl, type: x.type || '' }));
    host().setEntryFile(snapshot.entryFile || 'main.mrr');
    host().setActiveFile(s.activeFile);
    host().refreshEditor();
    host().renderFiles();
    host().renderFileTabs();
    host().renderObjList();
    host().renderProps();
    host().renderScenePreview();
    host().syncCodeToFile();
    if (typeof host().renderSoundList === 'function') host().renderSoundList();
    if (M.ProjectBrain) M.ProjectBrain.invalidate();
  }

  function changedFiles(a, b) {
    const names = new Set(Object.keys(a).concat(Object.keys(b)));
    const out = [];
    for (const n of names) if ((a[n] || '') !== (b[n] || '')) out.push(n);
    return out;
  }

  function lineDiff(a, b) {
    const n = a.length, m = b.length;
    if (n * m > 1_200_000) return null;
    const W = m + 1;
    const dp = new Int32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * W + j] = a[i] === b[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
      }
    }
    const out = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { out.push({ t: ' ', text: a[i] }); i++; j++; }
      else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) { out.push({ t: '-', text: a[i] }); i++; }
      else { out.push({ t: '+', text: b[j] }); j++; }
    }
    while (i < n) out.push({ t: '-', text: a[i++] });
    while (j < m) out.push({ t: '+', text: b[j++] });
    return out;
  }

  const T = {};
  T.snapshot = snap;

  T.begin = function (label) {
    if (active) return active;
    const s = snap();
    s.label = label || 'Изменения ИИ';
    s.before = clone(s.files);
    active = s;
    return s;
  };

  T.current = function () { return active; };

  T.mark = function (file) {
    if (!active) return;
    if (!active.changed) active.changed = new Set();
    active.changed.add(file);
  };

  T.commit = function (snapshot) {
    const s = snapshot || active;
    if (!s) return null;
    const after = st().files;
    s.changed = changedFiles(s.files, after);
    s.sceneChanged = JSON.stringify(s.scene) !== JSON.stringify(st().scene);
    s.spritesChanged = (s.sprites || []).length !== (st().sprites || []).length;
    s.afterFiles = clone(after);
    history.unshift(s);
    while (history.length > 20) history.pop();
    if (active === s) active = null;
    try { host().saveProjectNamed(false); } catch (_) {}
    return s;
  };

  T.abort = function (snapshot) {
    const s = snapshot || active;
    if (!s) return false;
    restore(s);
    if (active === s) active = null;
    return true;
  };

  T.rollback = function (id) {
    const s = history.find((x) => x.id === id) || (active && active.id === id ? active : null);
    if (!s) return false;
    restore(s);
    try { host().saveProjectVersion('Перед откатом задачи ИИ'); } catch (_) {}
    return true;
  };

  T.list = function () {
    return history.map((s) => ({
      id: s.id, label: s.label, at: s.at,
      files: s.changed ? s.changed.slice() : [],
      sceneChanged: !!s.sceneChanged
    }));
  };

  T.preview = function (id) {
    const s = history.find((x) => x.id === id) || active;
    if (!s) return null;
    const after = s.afterFiles || st().files;
    const names = new Set(Object.keys(s.files).concat(Object.keys(after)));
    const files = [];
    for (const n of names) {
      const a = String(s.files[n] || '');
      const b = String(after[n] || '');
      if (a === b) continue;
      const d = lineDiff(a.split('\n'), b.split('\n')) || [];
      let added = 0, removed = 0;
      for (const r of d) { if (r.t === '+') added++; else if (r.t === '-') removed++; }
      files.push({ name: n, added, removed, diff: d.slice(0, 500) });
    }
    let scene = null;
    if (s.sceneChanged) scene = { before: s.scene.length, after: (s.afterScene || st().scene).length };
    return { id: s.id, label: s.label, files, scene };
  };

  T.diffText = function (fromFiles, toFiles) {
    const names = new Set(Object.keys(fromFiles || {}).concat(Object.keys(toFiles || {})));
    const out = [];
    for (const n of names) {
      const a = String((fromFiles || {})[n] || '');
      const b = String((toFiles || {})[n] || '');
      if (a === b) continue;
      const d = lineDiff(a.split('\n'), b.split('\n'));
      if (!d) { out.push('=== ' + n + ' (большой файл) ==='); continue; }
      out.push('=== ' + n + ' ===');
      for (const r of d) if (r.t !== ' ') out.push(r.t + ' ' + r.text);
    }
    return out.join('\n');
  };

  M.Transactions = T;
})();
