/* MrrCode AI Studio — Project Brain.
   Индексирует проект инкрементально и отдаёт модели только тот контекст,
   который нужен текущей задаче. Полный проект в запрос никогда не уходит. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.ProjectBrain) return;

  function host() { return window.MrrHost || null; }
  function st() { const h = host(); return h ? h.state : null; }

  function fnv(text) {
    let h = 2166136261 >>> 0;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  const fileCache = new Map();

  function analyzeFile(name, code) {
    const src = String(code || '');
    const key = name + '|' + src.length + '|' + fnv(src);
    const hit = fileCache.get(name);
    if (hit && hit.key === key) return hit.value;
    const functions = [];
    const re = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g;
    let m;
    while ((m = re.exec(src))) {
      const line = src.slice(0, m.index).split('\n').length;
      functions.push({ name: m[1], args: m[2].trim(), line });
    }
    const imports = [];
    const ire = /\bfrom\s+["']([^"']+)["']\s+import\s+([^;]+);?/g;
    while ((m = ire.exec(src))) {
      imports.push({ from: m[1], names: m[2].split(',').map((x) => x.trim()).filter(Boolean) });
    }
    const objects = [];
    const ore = /\bobject\(\s*["']([^"']+)["']/g;
    while ((m = ore.exec(src))) objects.push(m[1]);
    const sprites = [];
    const sre = /\b(?:sprite|spriteAnim|spriteTint|spriteAnimFrame)\(\s*["']([^"']+)["']/g;
    while ((m = sre.exec(src))) sprites.push(m[1]);
    const handlers = functions.filter((f) => /^(start|update|pointerDown|pointerMove|pointerUp|keyDown|keyUp|resize)$/.test(f.name)).map((f) => f.name);
    const value = {
      name, size: src.length, lines: src ? src.split('\n').length : 0,
      functions, imports, objects: Array.from(new Set(objects)), sprites: Array.from(new Set(sprites)),
      handlers, hash: fnv(src)
    };
    fileCache.set(name, { key, value });
    return value;
  }

  const B = {};
  let index = null;
  let indexKey = '';

  function projectKey(s) {
    const names = Object.keys(s.files).sort();
    let acc = names.length + '|' + s.scene.length + '|' + s.sprites.length + '|';
    for (const n of names) acc += n + ':' + String(s.files[n] || '').length + ':' + fnv(s.files[n] || '') + ';';
    if (s.sprites.length) acc += s.sprites.map((sp) => sp.name + (sp.frames ? sp.frames.cols + 'x' + sp.frames.rows : '')).join(',');
    acc += '|' + s.scene.map((o) => (o.name || '') + (o.type || '') + (o.x || 0) + (o.y || 0)).join(',');
    return acc;
  }

  B.build = function (force) {
    const s = st();
    if (!s) return { files: [], objects: [], sprites: [], layers: [], signature: '', symbols: new Map() };
    const key = projectKey(s);
    if (!force && index && indexKey === key) return index;
    const files = Object.keys(s.files).map((n) => analyzeFile(n, s.files[n]));
    const symbols = new Map();
    for (const f of files) for (const fn of f.functions) {
      if (!symbols.has(fn.name)) symbols.set(fn.name, []);
      symbols.get(fn.name).push({ file: f.name, line: fn.line, args: fn.args });
    }
    const objects = (s.scene || []).map((o) => ({
      id: o.id, name: o.name, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, r: o.r,
      layer: o.layer, color: o.color, text: o.text, size: o.size,
      solid: !!(o.solid || o.collider || o.isSolid), tags: o.tags || [], visible: o.visible !== false,
      props: o.tilemap || o.cols ? { cols: o.cols, rows: o.rows, tile: o.tile, tileset: o.tileset } : undefined
    }));
    const sprites = (s.sprites || []).map((sp) => ({
      name: sp.name,
      w: sp.img && sp.img.naturalWidth || 0,
      h: sp.img && sp.img.naturalHeight || 0,
      frames: sp.frames || null,
      kb: sp.sizeKb || 0
    }));
    index = {
      signature: key,
      files, objects, sprites,
      layers: (s.layers || []).map((l) => ({ id: l.id, name: l.name, visible: l.visible !== false })),
      activeFile: s.activeFile,
      entryFile: host() ? host().entryFile : 'main.mrr',
      symbols
    };
    indexKey = key;
    if (fileCache.size > 120) {
      const keep = new Set(files.map((f) => f.name));
      for (const k of fileCache.keys()) if (!keep.has(k)) fileCache.delete(k);
    }
    return index;
  };

  B.summary = function () {
    const ix = B.build();
    const lines = [];
    lines.push('Проект MrrCode: файлов ' + ix.files.length + ', объектов сцены ' + ix.objects.length + ', спрайтов ' + ix.sprites.length + '. Главный файл: ' + ix.entryFile + '. Открыт: ' + ix.activeFile + '.');
    lines.push('Файлы:');
    for (const f of ix.files) {
      const fns = f.functions.slice(0, 8).map((x) => x.name).join(', ');
      lines.push('- ' + f.name + ' (' + f.lines + ' стр.)' + (fns ? ' · ' + fns + (f.functions.length > 8 ? '…' : '') : '') + (f.imports.length ? ' · from ' + f.imports.map((i) => i.from).join(',') : ''));
    }
    if (ix.objects.length) lines.push('Объекты: ' + ix.objects.slice(0, 24).map((o) => o.name + ':' + o.type).join(', ') + (ix.objects.length > 24 ? '…' : ''));
    if (ix.sprites.length) lines.push('Спрайты: ' + ix.sprites.slice(0, 24).map((s) => s.name + ' ' + s.w + '×' + s.h + (s.frames ? ' [' + s.frames.cols + '×' + s.frames.rows + ']' : '')).join(', '));
    return lines.join('\n');
  };

  function scoreFile(f, taskWords, activeFile, entryFile) {
    let score = 0;
    if (f.name === entryFile) score += 8;
    if (f.name === activeFile) score += 6;
    const hay = (f.name + ' ' + f.functions.map((x) => x.name).join(' ')).toLowerCase();
    for (const w of taskWords) {
      if (f.name.toLowerCase().indexOf(w) >= 0) score += 10;
      if (hay.indexOf(w) >= 0) score += 4;
    }
    if (f.handlers.length) score += 3;
    score += Math.min(3, f.functions.length / 4);
    return score;
  }

  B.relevantFiles = function (task, limit) {
    const ix = B.build();
    const words = String(task || '').toLowerCase().split(/[^a-zа-яё0-9_]+/i).filter((w) => w.length > 2);
    const scored = ix.files.map((f) => ({ f, score: scoreFile(f, words, ix.activeFile, ix.entryFile) }));
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit || 4).map((x) => x.f);
  };

  B.contextFor = function (task, options) {
    const opt = options || {};
    const mode = opt.mode || 'economy';
    const budget = opt.budget || (mode === 'economy' ? 8000 : mode === 'max' ? 30000 : 16000);
    const ix = B.build();
    const K = M.EngineKnowledge;
    const parts = [];
    parts.push('КРАТКО О ПРОЕКТЕ\n' + B.summary());
    const relevant = B.relevantFiles(task, opt.maxFiles || (mode === 'economy' ? 2 : mode === 'max' ? 5 : 3));
    let used = parts.join('\n').length;
    const included = [];
    for (const f of relevant) {
      const src = String(st().files[f.name] || '');
      const room = budget - used - 400;
      if (room < 600) break;
      let body = src;
      if (body.length > room) {
        const head = Math.min(room, 3200);
        const tail = Math.min(1800, Math.max(0, room - head - 60));
        body = src.slice(0, head) + '\n…(середина файла опущена для экономии)…\n' + (tail ? src.slice(-tail) : '');
      }
      parts.push('ФАЙЛ ' + f.name + (f.name === ix.entryFile ? ' (главный)' : '') + '\n```\n' + body + '\n```');
      used += body.length + 120;
      included.push(f.name);
    }
    const objs = ix.objects.slice(0, 40).map((o) => {
      const c = Object.assign({}, o);
      delete c.id; delete c.props;
      return c;
    });
    parts.push('СЦЕНА (' + ix.objects.length + ' объектов, JSON до 40):\n' + JSON.stringify(objs));
    parts.push('СЛОИ: ' + (ix.layers || []).map((l) => l.id + '=' + l.name + (l.visible ? '' : '(скрыт)')).join(', '));
    if (ix.sprites.length) parts.push('РЕСУРСЫ: ' + ix.sprites.map((s) => s.name + ' ' + s.w + '×' + s.h + (s.frames ? ' сетка ' + s.frames.cols + '×' + s.frames.rows : '')).join(', '));

    const lastErrors = M.RuntimeIntel ? M.RuntimeIntel.errors({ limit: 6 }) : [];
    if (lastErrors.length && /ошиб|error|баг|bug|падает|не работает|исправ/i.test(task)) {
      parts.push('ПОСЛЕДНИЕ ОШИБКИ РАНТАЙМА:\n' + lastErrors.map((e) => '- ' + e.text).join('\n'));
    }
    const api = K ? K.forTask(task, { mode, limit: opt.apiLimit || (mode === 'economy' ? 34 : 70) }) : [];
    if (api.length) parts.push('ФУНКЦИИ ДВИЖКА ДЛЯ ЭТОЙ ЗАДАЧИ (только они разрешены):\n' + (K ? K.promptBlock(api) : ''));

    return {
      text: parts.join('\n\n'),
      files: included,
      api: api.map((e) => e.name),
      chars: parts.join('\n\n').length,
      budget
    };
  };

  B.findSymbol = function (name) {
    const ix = B.build();
    return ix.symbols.get(String(name)) || [];
  };

  B.dependencies = function (file) {
    const ix = B.build();
    const f = ix.files.find((x) => x.name === file || x.name === file + '.mrr');
    if (!f) return { exists: false, imports: [], importedBy: [] };
    const importedBy = ix.files.filter((x) => x.imports.some((i) => i.from === file || i.from === file.replace(/\.mrr$/, ''))).map((x) => x.name);
    return { exists: true, name: f.name, imports: f.imports, importedBy, handlers: f.handlers, functions: f.functions.map((x) => x.name) };
  };

  B.search = function (query, opts) {
    const o = opts || {};
    const q = String(query || '');
    if (!q) return [];
    const ix = B.build();
    const results = [];
    let re = null;
    if (o.regex) {
      try { re = new RegExp(q, o.caseSensitive ? '' : 'i'); } catch (e) { return [{ error: e.message }]; }
    }
    const limit = Math.min(200, o.limit || 60);
    for (const f of ix.files) {
      const lines = String(st().files[f.name] || '').split('\n');
      for (let i = 0; i < lines.length && results.length < limit; i++) {
        const line = lines[i];
        const hit = re ? re.test(line) : (o.caseSensitive ? line.indexOf(q) >= 0 : line.toLowerCase().indexOf(q.toLowerCase()) >= 0);
        if (hit) results.push({ file: f.name, line: i + 1, text: line.trim().slice(0, 240) });
      }
      if (results.length >= limit) break;
    }
    return results;
  };

  B.invalidate = function () { index = null; indexKey = ''; };
  B.analyzeFile = analyzeFile;

  M.ProjectBrain = B;
})();
