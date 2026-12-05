/* MrrCode AI Studio — Engine Knowledge.
   Единственный источник правды — реальный MRRCODE_API_REGISTRY движка.
   Никакой отдельной устаревающей документации: индекс строится из реестра каждый раз,
   когда меняется объект реестра или его версия. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.EngineKnowledge) return;

  const K = {};
  let cache = null;
  let cacheVersion = null;

  function registry() {
    return window.MRRCODE_API_REGISTRY || { version: '0', entries: [] };
  }

  function build() {
    const r = registry();
    if (cache && cacheVersion === r.version && cache.registry === r) return cache;
    const byName = new Map();
    const fns = [];
    const events = [];
    for (const e of r.entries || []) {
      const item = Object.freeze({
        name: e.name,
        kind: e.kind || 'fn',
        signature: e.signature || e.name + '()',
        description: e.description || '',
        category: e.category || 'utility',
        limitations: Array.isArray(e.limitations) ? e.limitations : [],
        aliases: Array.isArray(e.aliases) ? e.aliases : [],
        params: parseParams(e.signature || '')
      });
      byName.set(item.name, item);
      (item.kind === 'ev' ? events : fns).push(item);
    }
    cache = { registry: r, version: r.version, byName, fns, events };
    cacheVersion = r.version;
    return cache;
  }

  function parseParams(sig) {
    const open = String(sig).indexOf('(');
    const close = String(sig).lastIndexOf(')');
    if (open < 0 || close < open) return [];
    const raw = sig.slice(open + 1, close).trim();
    if (!raw) return [];
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of raw) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      if (ch === ')' || ch === ']' || ch === '}') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; }
      else cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    return parts.map((p) => {
      const t = p.trim();
      const variadic = t.indexOf('...') >= 0;
      const optional = /\?/.test(t) || /=/.test(t);
      const name = t.replace(/\.\.\./g, '').replace(/[?=].*$/, '').replace(/:.*$/, '').trim();
      return { name: name || t, optional, variadic };
    });
  }

  function minArgs(item) {
    return item.params.filter((p) => !p.optional && !p.variadic).length;
  }
  function maxArgs(item) {
    return item.params.some((p) => p.variadic) ? Infinity : item.params.length;
  }

  function tokens(text) {
    return String(text || '').toLowerCase().split(/[^a-zа-яё0-9_]+/i).filter((t) => t.length > 1);
  }

  K.registry = registry;
  K.version = () => registry().version;
  K.count = () => build().fns.length;
  K.get = (name) => build().byName.get(String(name)) || null;
  K.exists = (name) => build().byName.has(String(name));
  K.all = () => build().fns.slice();
  K.events = () => build().events.slice();
  K.byCategory = (cat) => build().fns.filter((e) => e.category === cat);

  K.search = function (query, limit) {
    const q = String(query || '').trim();
    const lim = Math.max(1, Math.min(200, limit || 20));
    if (!q) return build().fns.slice(0, lim);
    const words = tokens(q);
    const scored = [];
    for (const e of build().fns) {
      let score = 0;
      const name = e.name.toLowerCase();
      if (name === q.toLowerCase()) score += 100;
      if (name.startsWith(q.toLowerCase())) score += 40;
      if (name.indexOf(q.toLowerCase()) >= 0) score += 20;
      const hay = (e.name + ' ' + e.category + ' ' + e.description).toLowerCase();
      for (const w of words) {
        if (name === w) score += 25;
        else if (name.indexOf(w) >= 0) score += 8;
        if (hay.indexOf(w) >= 0) score += 3;
      }
      if (score > 0) scored.push({ e, score });
    }
    scored.sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name));
    return scored.slice(0, lim).map((x) => x.e);
  };

  const CORE = [
    'print', 'clear', 'rect', 'circle', 'line', 'text', 'sprite', 'spriteAnim', 'animationFrame',
    'random', 'randomInt', 'floor', 'clamp', 'min', 'max', 'abs', 'sqrt', 'sin', 'cos', 'atan2',
    'distance', 'angleTo', 'lerp', 'length', 'push', 'pop', 'object', 'spawnObject', 'destroyObject',
    'pointerX', 'pointerY', 'pointerDownNow', 'touchCount', 'touchX', 'touchY', 'keyDown', 'keyPressed',
    'screenWidth', 'screenHeight', 'gameWidth', 'gameHeight', 'dt', 'time', 'fps', 'frameCount',
    'overlapRect', 'circleCircle', 'moveBody', 'save', 'load', 'playTone', 'playSound', 'camera'
  ];

  const KEYWORDS = [
    ['text', ['текст', 'надпись', 'шрифт', 'label', 'text', 'hud']],
    ['draw', ['рис', 'фигур', 'shape', 'круг', 'прямоуг', 'линия', 'полигон', 'градиент', 'draw']],
    ['sprite', ['спрайт', 'png', 'картинк', 'анимац', 'кадр', 'sprite', 'anim']],
    ['input', ['касани', 'тач', 'палец', 'клав', 'мыш', 'геймпад', 'input', 'touch']],
    ['physics', ['физик', 'столкнов', 'коллайдер', 'гравитац', 'прыж', 'platform', 'collision']],
    ['scene', ['сцен', 'объект', 'слой', 'тайл', 'scene', 'object', 'layer']],
    ['audio', ['звук', 'музык', 'тон', 'audio', 'sound', 'music']],
    ['save', ['сохран', 'прогресс', 'слот', 'save', 'load']],
    ['camera', ['камер', 'camera', 'zoom', 'тряск']],
    ['math', ['матем', 'угол', 'вектор', 'math', 'angle', 'vector']],
    ['string', ['строк', 'текст', 'string', 'format']],
    ['array', ['массив', 'array', 'список', 'sort']],
    ['time', ['время', 'таймер', 'timer', 'time', 'tween']]
  ];

  const CATS = {
    text: ['drawing', 'text', 'console'],
    draw: ['drawing', 'graphics', 'shapes', 'math'],
    sprite: ['sprite', 'drawing', 'animation', 'assets'],
    input: ['input', 'touch', 'keyboard', 'pointer', 'gamepad'],
    physics: ['physics', 'collision', 'math'],
    scene: ['scene', 'objects', 'layer'],
    audio: ['audio', 'sound'],
    save: ['persistence', 'storage', 'save'],
    camera: ['camera', 'drawing'],
    math: ['math', 'geometry', 'utility'],
    string: ['string', 'text'],
    array: ['array', 'data', 'utility'],
    time: ['time', 'timer', 'animation']
  };

  K.forTask = function (task, options) {
    const opt = options || {};
    const economy = opt.mode === 'economy';
    const limit = opt.limit || (economy ? 34 : opt.mode === 'max' ? 110 : 70);
    const text = String(task || '').toLowerCase();
    const chosen = new Map();
    const push = (e) => { if (e && !chosen.has(e.name)) chosen.set(e.name, e); };
    for (const n of CORE) push(K.get(n));
    for (const [key, words] of KEYWORDS) {
      if (!words.some((w) => text.indexOf(w) >= 0)) continue;
      for (const cat of CATS[key] || []) for (const e of K.byCategory(cat)) push(e);
    }
    // Явно упомянутые имена функций всегда попадают в контекст.
    for (const e of build().fns) {
      if (text.indexOf(e.name.toLowerCase()) >= 0) push(e);
    }
    if (chosen.size < limit) {
      for (const e of K.search(task, limit)) push(e);
      if (chosen.size < limit) for (const e of build().fns) { push(e); if (chosen.size >= limit) break; }
    }
    return Array.from(chosen.values()).slice(0, limit);
  };

  K.line = function (e, maxDesc) {
    const d = String(e.description || '').replace(/\s+/g, ' ').trim();
    const cut = maxDesc || 110;
    return e.signature + ' — ' + (d.length > cut ? d.slice(0, cut - 1) + '…' : d);
  };

  K.promptBlock = function (list) {
    return list.map((e) => K.line(e)).join('\n');
  };

  K.namesBlock = function (list) {
    return list.map((e) => e.signature).join('\n');
  };

  /* ---------- статическая проверка сгенерированного кода ---------- */

  function declaredFunctions(code) {
    const names = new Set();
    const re = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g;
    let m;
    while ((m = re.exec(code))) names.add(m[1]);
    const re2 = /\b(?:let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*function\b/g;
    while ((m = re2.exec(code))) names.add(m[1]);
    return names;
  }

  function importedNames(code) {
    const names = new Set();
    const re = /\bfrom\s+["'][^"']+["']\s+import\s+([^;]+);?/g;
    let m;
    while ((m = re.exec(code))) {
      for (const part of m[1].split(',')) {
        const n = part.trim().split(/\s+as\s+/).pop();
        if (n) names.add(n.trim());
      }
    }
    return names;
  }

  function localVars(code) {
    const names = new Set();
    const re = /\b(?:let|const)\s+([^;=\n]+)/g;
    let m;
    while ((m = re.exec(code))) {
      for (const part of m[1].split(',')) {
        const n = part.trim().match(/^([A-Za-z_$][\w$]*)/);
        if (n) names.add(n[1]);
      }
    }
    const re2 = /\b(?:for|function)\s*\(([^)]*)\)/g;
    while ((m = re2.exec(code))) {
      for (const part of m[1].split(',')) {
        const n = part.trim().replace(/^let\s+/, '').match(/^([A-Za-z_$][\w$]*)/);
        if (n) names.add(n[1]);
      }
    }
    return names;
  }

  const NOT_CALLS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof', 'do']);

  function maskCode(code) {
    const src = String(code);
    let out = '';
    let str = null, line = false, block = false, esc = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i], next = src[i + 1];
      if (line) {
        if (ch === '\n') { line = false; out += '\n'; } else out += ' ';
        continue;
      }
      if (block) {
        if (ch === '*' && next === '/') { block = false; out += '  '; i++; }
        else out += ch === '\n' ? '\n' : ' ';
        continue;
      }
      if (str) {
        out += ch === '\n' ? '\n' : ' ';
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === str) str = null;
        continue;
      }
      if (ch === '/' && next === '/') { line = true; out += '  '; i++; continue; }
      if (ch === '/' && next === '*') { block = true; out += '  '; i++; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { str = ch; out += ' '; continue; }
      out += ch;
    }
    return out;
  }

  function callsIn(code) {
    const clean = maskCode(code);
    const out = [];
    const re = /(^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
    let m;
    while ((m = re.exec(clean))) {
      if (NOT_CALLS.has(m[2])) continue;
      out.push({ name: m[2], index: m.index });
    }
    return out;
  }

  function countArgs(code, callIndex, name) {
    const open = code.indexOf('(', callIndex);
    if (open < 0) return 0;
    let depth = 0, args = 1, inStr = null, esc = false;
    for (let i = open; i < code.length; i++) {
      const ch = code[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') {
        depth--;
        if (depth === 0) {
          const inner = code.slice(open + 1, i).trim();
          if (!inner) return 0;
          return args;
        }
      } else if (ch === ',' && depth === 1) args++;
    }
    return args;
  }

  K.validateCode = function (code, options) {
    const opt = options || {};
    const issues = [];
    const src = String(code || '');
    const declared = declaredFunctions(src);
    const imported = importedNames(src);
    const vars = localVars(src);
    const project = opt.projectFiles || {};
    const projectNames = new Set();
    for (const f of Object.keys(project)) {
      if (f === opt.file) continue;
      for (const n of declaredFunctions(String(project[f] || ''))) projectNames.add(n);
    }
    for (const c of callsIn(src)) {
      const known = K.exists(c.name) || declared.has(c.name) || imported.has(c.name) || projectNames.has(c.name) || vars.has(c.name);
      if (!known) {
        issues.push({ severity: 'error', code: 'UNKNOWN_FUNCTION', message: 'Функция «' + c.name + '()» отсутствует в MRRCODE_API_REGISTRY и не объявлена в проекте.' });
        continue;
      }
      const api = K.get(c.name);
      if (!api) continue;
      const n = countArgs(src, c.index, c.name);
      const min = minArgs(api), max = maxArgs(api);
      if (n < min || n > max) {
        issues.push({
          severity: 'error',
          code: 'ARGS',
          message: '«' + api.name + '» ожидает ' + (max === Infinity ? 'не менее ' + min : min === max ? min : min + '…' + max) + ' арг., передано ' + n + '. Сигнатура: ' + api.signature
        });
      }
    }
    let validatorError = null;
    if (typeof window.MrrCodeValidate === 'function') {
      try {
        window.MrrCodeValidate(src, {
          projectFiles: Object.assign({}, project, opt.file ? { [opt.file]: src } : {}),
          currentFile: opt.file || 'main.mrr'
        });
      } catch (e) {
        validatorError = e;
        issues.unshift({ severity: 'error', code: 'VALIDATOR', message: e.message || String(e) });
      }
    }
    if (typeof window.lintMrrCode === 'function') {
      for (const li of window.lintMrrCode(src) || []) {
        issues.push({ severity: 'error', code: 'LINT', line: li.line, message: li.message });
      }
    }
    return { ok: issues.filter((i) => i.severity === 'error').length === 0, issues, validatorError: validatorError ? validatorError.message : null };
  };

  K.unknownCalls = function (code, projectFiles) {
    return K.validateCode(code, { projectFiles }).issues.filter((i) => i.code === 'UNKNOWN_FUNCTION');
  };

  K.signatureOf = function (name) {
    const e = K.get(name);
    return e ? e.signature : null;
  };

  M.EngineKnowledge = K;
})();
