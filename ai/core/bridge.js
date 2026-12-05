/* MrrCode AI Studio — MrrAIEngineBridge.
   Мост между моделью и настоящими функциями редактора/движка.
   Каждый инструмент возвращает реальный результат или ошибку; заглушек нет. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Bridge) return;

  function H() { return window.MrrHost; }
  function S() { return H().state; }
  function K() { return M.EngineKnowledge; }
  function PB() { return M.ProjectBrain; }
  function TX() { return M.Transactions; }

  const B = {};
  const OBJECT_TYPES = ['rect', 'circle', 'text', 'tilemap'];
  const PROP_WHITELIST = ['x', 'y', 'w', 'h', 'r', 'color', 'text', 'size', 'visible', 'layer', 'name', 'solid', 'collider', 'isSolid', 'tag', 'tags', 'textColor', 'rotation', 'alpha', 'cols', 'rows', 'tile', 'tileColor', 'tileset', 'tileIndex', 'tiles'];

  function num(v, d) { const n = Number(v); return isFinite(n) ? n : (d == null ? 0 : d); }
  function normFile(name) {
    let n = String(name || '').trim().replace(/\\/g, '/');
    if (!n) throw new Error('Не указано имя файла');
    if (!/\.mrr$/i.test(n)) n += '.mrr';
    if (!/^[\wА-Яа-яЁё$./ -]+$/.test(n)) throw new Error('Недопустимое имя файла: ' + n);
    return n;
  }
  function fileNames() { return Object.keys(S().files); }

  function touch(name) {
    const tx = TX().current();
    if (tx) TX().mark(name);
    if (PB()) PB().invalidate();
    H().renderFiles();
  }

  function setFile(name, code) {
    S().files[name] = String(code);
    if (S().activeFile === name) H().setActiveFile(name);
    touch(name);
  }

  function validateOrThrow(name, code, opts) {
    const o = opts || {};
    if (o.validate === false) return { ok: true };
    const res = K().validateCode(code, { file: name, projectFiles: S().files });
    if (!res.ok && !o.force) {
      const first = res.issues.filter((i) => i.severity === 'error').slice(0, 3).map((i) => '- ' + i.message).join('\n');
      throw new Error('Код не прошёл проверку и НЕ применён:\n' + first);
    }
    return res;
  }

  /* ---------------- проект и файлы ---------------- */

  B.projectInfo = function () {
    const s = S();
    const ix = PB().build();
    return {
      entryFile: H().entryFile,
      activeFile: s.activeFile,
      files: Object.keys(s.files).length,
      lines: Object.values(s.files).reduce((a, c) => a + String(c || '').split('\n').length, 0),
      objects: s.scene.length,
      layers: (s.layers || []).length,
      sprites: s.sprites.length,
      sounds: (s.sounds || []).length,
      running: M.RuntimeIntel.running(),
      apiVersion: K().version(),
      apiFunctions: K().count(),
      projectSignature: ix.signature
    };
  };

  B.listFiles = function () {
    const ix = PB().build();
    return ix.files.map((f) => ({ name: f.name, lines: f.lines, size: f.size, functions: f.functions.map((x) => x.name), entry: f.name === H().entryFile }));
  };

  B.readFile = function (args) {
    const a = args || {};
    const name = normFile(a.name || a.file);
    if (!Object.prototype.hasOwnProperty.call(S().files, name)) throw new Error('Файл не найден: ' + name);
    const src = String(S().files[name]);
    const lines = src.split('\n');
    if (a.startLine || a.endLine) {
      const s = Math.max(1, num(a.startLine, 1));
      const e = Math.min(lines.length, num(a.endLine, lines.length));
      return { name, startLine: s, endLine: e, totalLines: lines.length, code: lines.slice(s - 1, e).join('\n') };
    }
    const max = Math.max(1000, Math.min(60000, num(a.maxChars, 20000)));
    return {
      name, totalLines: lines.length, truncated: src.length > max,
      code: src.length > max ? src.slice(0, max) : src
    };
  };

  B.createFile = function (args) {
    const a = args || {};
    const name = normFile(a.name);
    if (Object.prototype.hasOwnProperty.call(S().files, name)) throw new Error('Файл уже существует: ' + name);
    const code = String(a.code || '');
    validateOrThrow(name, code, a);
    setFile(name, code);
    if (a.open !== false) H().setActiveFile(name);
    return { ok: true, name, lines: code.split('\n').length, created: true };
  };

  B.writeFile = function (args) {
    const a = args || {};
    const name = normFile(a.name || a.file);
    if (!Object.prototype.hasOwnProperty.call(S().files, name)) throw new Error('Файл не найден: ' + name + '. Для нового файла используйте create_file.');
    const code = String(a.code != null ? a.code : '');
    if (!code.trim()) throw new Error('Пустой код не записан: ' + name);
    const res = validateOrThrow(name, code, a);
    const before = String(S().files[name]);
    setFile(name, code);
    return { ok: true, name, lines: code.split('\n').length, changed: before !== code, warnings: (res.issues || []).filter((i) => i.severity !== 'error').length };
  };

  B.patchFile = function (args) {
    const a = args || {};
    const name = normFile(a.name || a.file);
    const src = String(S().files[name] == null ? '' : S().files[name]);
    const search = String(a.search != null ? a.search : '');
    if (!search) throw new Error('patch_file: пустой search');
    const count = src.split(search).length - 1;
    if (!count) throw new Error('patch_file: фрагмент не найден в ' + name);
    if (count > 1 && !a.replaceAll) throw new Error('patch_file: фрагмент встречается ' + count + ' раз. Уточните контекст или укажите replaceAll=true.');
    const next = a.replaceAll ? src.split(search).join(String(a.replace || '')) : src.replace(search, String(a.replace || ''));
    validateOrThrow(name, next, a);
    setFile(name, next);
    return { ok: true, name, replacements: a.replaceAll ? count : 1, lines: next.split('\n').length };
  };

  B.deleteFile = function (args) {
    const name = normFile((args || {}).name);
    if (name === H().entryFile) throw new Error('Нельзя удалить главный файл проекта: ' + name);
    if (!Object.prototype.hasOwnProperty.call(S().files, name)) throw new Error('Файл не найден: ' + name);
    const users = PB().dependencies(name).importedBy;
    delete S().files[name];
    if (S().activeFile === name) H().setActiveFile(fileNames()[0] || 'main.mrr');
    touch(name);
    return { ok: true, name, deleted: true, importedBy: users };
  };

  B.renameFile = function (args) {
    const a = args || {};
    const from = normFile(a.name || a.from);
    const to = normFile(a.to || a.newName);
    if (!Object.prototype.hasOwnProperty.call(S().files, from)) throw new Error('Файл не найден: ' + from);
    if (Object.prototype.hasOwnProperty.call(S().files, to)) throw new Error('Файл уже существует: ' + to);
    const wasEntry = from === H().entryFile;
    S().files[to] = S().files[from];
    delete S().files[from];
    const fromBare = from.replace(/\.mrr$/, '');
    for (const f of fileNames()) {
      const src = String(S().files[f]);
      const next = src.replace(new RegExp('(\\bfrom\\s+["\'])' + fromBare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(["\'])', 'g'), '$1' + to.replace(/\.mrr$/, '') + '$2');
      if (next !== src) S().files[f] = next;
    }
    if (wasEntry) H().setEntryFile(to);
    if (S().activeFile === from) H().setActiveFile(to);
    touch(to);
    return { ok: true, from, to, entry: wasEntry };
  };

  B.searchProject = function (args) {
    const a = args || {};
    const q = String(a.query || '');
    if (!q) throw new Error('search_project: пустой query');
    const results = PB().search(q, { regex: !!a.regex, caseSensitive: !!a.caseSensitive, limit: a.limit || 60 });
    return { query: q, count: results.length, results: results.slice(0, a.limit || 60) };
  };

  B.findSymbol = function (args) {
    const name = String((args || {}).name || '');
    if (!name) throw new Error('find_symbol: пустое имя');
    const decl = PB().findSymbol(name);
    const uses = PB().search(name + '(', { limit: 40 });
    return { name, declarations: decl, usages: uses };
  };

  B.getDependencies = function (args) {
    const name = String((args || {}).file || (args || {}).name || '');
    return PB().dependencies(name);
  };

  B.validateCode = function (args) {
    const a = args || {};
    const name = a.file ? normFile(a.file) : (S().activeFile || 'main.mrr');
    const code = a.code != null ? String(a.code) : String(S().files[name] || '');
    const res = K().validateCode(code, { file: name, projectFiles: S().files });
    const resources = [];
    const re = /\b(?:sprite|spriteAnim|spriteTint|spriteAnimFrame)\(\s*["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(code))) if (!H().spriteByName(m[1])) resources.push('sprite: ' + m[1]);
    const ore = /\bobject\(\s*["']([^"']+)["']/g;
    const names = new Set(S().scene.map((o) => o.name));
    while ((m = ore.exec(code))) if (!names.has(m[1])) resources.push('object: ' + m[1]);
    return { file: name, ok: res.ok && !resources.length, issues: res.issues, missingResources: resources };
  };

  /* ---------------- API ---------------- */

  B.searchApi = function (args) {
    const a = args || {};
    const list = K().search(a.query || '', a.limit || 25);
    return { query: a.query || '', count: list.length, functions: list.map((e) => ({ name: e.name, signature: e.signature, description: e.description, category: e.category, limitations: e.limitations })) };
  };

  B.getApi = function (args) {
    const name = String((args || {}).name || '');
    const e = K().get(name);
    if (!e) throw new Error('Функции «' + name + '» нет в MRRCODE_API_REGISTRY. Не вызывайте её.');
    return { name: e.name, signature: e.signature, kind: e.kind, description: e.description, category: e.category, limitations: e.limitations, params: e.params };
  };

  /* ---------------- сцена ---------------- */

  B.sceneInfo = function () {
    const s = S();
    return {
      objects: s.scene.length,
      layers: (s.layers || []).map((l) => ({ id: l.id, name: l.name, visible: l.visible !== false, active: l.id === s.activeLayer })),
      activeLayer: s.activeLayer,
      selected: s.selectedId || null,
      list: s.scene.map((o) => ({ id: o.id, name: o.name, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, r: o.r, layer: o.layer, solid: !!(o.solid || o.collider), visible: o.visible !== false }))
    };
  };

  B.addObject = function (args) {
    const a = args || {};
    const type = String(a.type || 'rect');
    if (OBJECT_TYPES.indexOf(type) < 0) throw new Error('add_object: допустимые типы — ' + OBJECT_TYPES.join(', '));
    let nm = String(a.name || type);
    let n = 1;
    while (S().scene.some((o) => o.name === nm)) { n++; nm = String(a.name || type) + '_' + n; }
    const layer = a.layer && (S().layers || []).some((l) => l.id === a.layer) ? a.layer : S().activeLayer || S().layers[0].id;
    const o = { id: H().uid(), type, name: nm, x: num(a.x, 0), y: num(a.y, 0), layer, color: a.color || (type === 'rect' ? '#ff8844' : type === 'circle' ? '#70d6ff' : '#ffffff') };
    if (type === 'rect') { o.w = num(a.w, 120); o.h = num(a.h, 70); }
    if (type === 'circle') o.r = num(a.r, 40);
    if (type === 'text') { o.text = String(a.text || 'Текст'); o.size = num(a.size, 24); }
    if (type === 'tilemap') {
      o.cols = Math.max(1, num(a.cols, 20)); o.rows = Math.max(1, num(a.rows, 10)); o.tile = Math.max(4, num(a.tile, 32));
      o.tileColor = a.tileColor || '#ff8844'; o.tileset = String(a.tileset || ''); o.tileIndex = num(a.tileIndex, 0);
      o.tiles = Array(o.cols * o.rows).fill(null);
      o.tileRot = Array(o.cols * o.rows).fill(0);
      o.tileFlipX = Array(o.cols * o.rows).fill(0);
      o.tileFlipY = Array(o.cols * o.rows).fill(0);
      o.brushRot = 0; o.brushFlipX = 0; o.brushFlipY = 0;
    }
    if (a.solid != null) o.solid = !!a.solid;
    if (Array.isArray(a.tags)) o.tags = a.tags.map(String);
    S().scene.push(o);
    H().selectObject(o.id);
    H().renderObjList(); H().renderProps(); H().renderScenePreview();
    touch('(scene)');
    return { ok: true, object: { id: o.id, name: o.name, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, r: o.r } };
  };

  function findObject(a) {
    const id = a && (a.id || a.name);
    const obj = S().scene.find((o) => (a.id && o.id === a.id) || (a.name && o.name === a.name));
    if (!obj) throw new Error('Объект не найден: ' + (a && (a.name || a.id)));
    return obj;
  }

  B.updateObject = function (args) {
    const a = args || {};
    const obj = findObject(a);
    const props = a.props && typeof a.props === 'object' ? a.props : a;
    const applied = {};
    for (const k of Object.keys(props)) {
      if (PROP_WHITELIST.indexOf(k) < 0) continue;
      if (k === 'name') {
        const next = String(props.name);
        if (!next) continue;
        if (S().scene.some((o) => o !== obj && o.name === next)) throw new Error('Имя уже занято: ' + next);
        obj.name = next; applied.name = next; continue;
      }
      if (k === 'tags') { obj.tags = Array.isArray(props.tags) ? props.tags.map(String) : []; applied.tags = obj.tags; continue; }
      if (k === 'tiles') { obj.tiles = Array.isArray(props.tiles) ? props.tiles.slice() : obj.tiles; continue; }
      if (['x', 'y', 'w', 'h', 'r', 'size', 'rotation', 'alpha', 'cols', 'rows', 'tile', 'tileIndex'].indexOf(k) >= 0) {
        obj[k] = num(props[k], obj[k]); applied[k] = obj[k]; continue;
      }
      if (k === 'visible' || k === 'solid' || k === 'collider' || k === 'isSolid') { obj[k] = !!props[k]; applied[k] = obj[k]; continue; }
      obj[k] = props[k]; applied[k] = props[k];
    }
    if (obj.type === 'tilemap' && applied.cols || applied.rows) {
      const need = Math.max(1, num(obj.cols, 1)) * Math.max(1, num(obj.rows, 1));
      if (!Array.isArray(obj.tiles) || obj.tiles.length !== need) obj.tiles = Array(need).fill(null);
    }
    H().renderObjList(); H().renderProps(); H().renderScenePreview();
    touch('(scene)');
    return { ok: true, name: obj.name, applied };
  };

  B.moveObject = function (args) {
    const a = args || {};
    return B.updateObject({ name: a.name, id: a.id, x: a.x, y: a.y });
  };

  B.resizeObject = function (args) {
    const a = args || {};
    return B.updateObject({ name: a.name, id: a.id, w: a.w, h: a.h, r: a.r });
  };

  B.setCollision = function (args) {
    const a = args || {};
    const obj = findObject(a);
    if (a.solid != null) { obj.solid = !!a.solid; obj.collider = !!a.solid; }
    if (Array.isArray(a.tags)) obj.tags = a.tags.map(String);
    H().renderProps(); H().renderScenePreview();
    touch('(scene)');
    return { ok: true, name: obj.name, solid: !!obj.solid, tags: obj.tags || [] };
  };

  B.deleteObject = function (args) {
    const obj = findObject(args || {});
    const idx = S().scene.indexOf(obj);
    S().scene.splice(idx, 1);
    if (S().selectedId === obj.id) S().selectedId = null;
    H().renderObjList(); H().renderProps(); H().renderScenePreview();
    touch('(scene)');
    return { ok: true, deleted: obj.name, remaining: S().scene.length };
  };

  B.duplicateObject = function (args) {
    const obj = findObject(args || {});
    const copy = Object.assign({}, obj, { id: H().uid() });
    let n = 2;
    const base = obj.name || obj.type;
    while (S().scene.some((o) => o.name === base + '_' + n)) n++;
    copy.name = base + '_' + n;
    copy.x = num(obj.x) + 24; copy.y = num(obj.y) + 24;
    if (Array.isArray(obj.tiles)) copy.tiles = obj.tiles.slice();
    S().scene.push(copy);
    H().selectObject(copy.id);
    touch('(scene)');
    return { ok: true, source: obj.name, created: copy.name, id: copy.id };
  };

  B.addLayer = function (args) {
    const a = args || {};
    let n = (S().layers || []).length + 1;
    let name = String(a.name || ('Слой ' + n));
    while (S().layers.some((l) => l.name === name)) { n++; name = String(a.name || 'Слой') + ' ' + n; }
    const layer = { id: 'layer' + Date.now().toString(36), name, visible: true };
    S().layers.push(layer);
    S().activeLayer = layer.id;
    try { H().renderLayerSelect(); } catch (_) {}
    H().renderScenePreview();
    touch('(scene)');
    return { ok: true, layer };
  };

  B.setLayer = function (args) {
    const a = args || {};
    const layer = (S().layers || []).find((l) => l.id === a.id || l.name === a.name);
    if (!layer) throw new Error('Слой не найден');
    if (a.visible != null) layer.visible = !!a.visible;
    if (a.active) S().activeLayer = layer.id;
    try { H().renderLayerSelect(); } catch (_) {}
    H().renderScenePreview();
    return { ok: true, layer };
  };

  /* ---------------- ресурсы ---------------- */

  B.listSprites = function () { return { sprites: M.SpriteGen.list() }; };

  B.generateCharacter = function (args) {
    const res = M.SpriteGen.createCharacter(args || {});
    return Object.assign({ ok: true }, res);
  };
  B.generateAnimation = function (args) {
    const res = M.SpriteGen.createAnimation(args || {});
    return Object.assign({ ok: true }, res);
  };
  B.generateTiles = function (args) { return Object.assign({ ok: true, asset: M.SpriteGen.createTiles(args || {}) }); };
  B.generateBackground = function (args) { return Object.assign({ ok: true, asset: M.SpriteGen.createBackground(args || {}) }); };
  B.generateIcon = function (args) { return Object.assign({ ok: true, asset: M.SpriteGen.generateIcon(args || {}) }); };

  B.deleteSprite = function (args) {
    const name = String((args || {}).name || '');
    if (!name) throw new Error('delete_sprite: пустое имя');
    const ok = M.SpriteGen.remove(name);
    if (!ok) throw new Error('Спрайт не найден: ' + name);
    return { ok: true, deleted: name };
  };

  B.setSpriteGrid = function (args) {
    const a = args || {};
    const sp = H().spriteByName(a.name);
    if (!sp) throw new Error('Спрайт не найден: ' + a.name);
    const cols = Math.max(1, Math.min(64, num(a.cols, 1)));
    const rows = Math.max(1, Math.min(64, num(a.rows, 1)));
    sp.frames = { cols, rows };
    H().renderFiles();
    return { ok: true, name: sp.name, frames: sp.frames };
  };

  B.openSpriteEditor = function (args) {
    const sp = H().spriteByName((args || {}).name);
    if (!sp) throw new Error('Спрайт не найден');
    H().openPixelEditor(sp);
    return { ok: true, opened: sp.name };
  };

  B.importImageDataUrl = function (args) {
    const a = args || {};
    const dataUrl = String(a.dataUrl || '');
    if (!/^data:image\//.test(dataUrl)) throw new Error('import_image: нужен data:image/... URL');
    const name = String(a.name || 'image').replace(/[^\wА-Яа-яЁё-]/g, '_');
    const s = S();
    const img = new Image();
    img.src = dataUrl;
    const entry = { name, dataUrl, img, frames: null, sizeKb: Math.max(1, Math.round(dataUrl.length * 0.75 / 1024)) };
    const idx = s.sprites.findIndex((x) => x.name === name);
    if (idx >= 0) s.sprites[idx] = entry; else s.sprites.push(entry);
    H().renderFiles();
    return { ok: true, name, sizeKb: entry.sizeKb };
  };

  /* ---------------- проект ---------------- */

  B.listProjects = function () {
    try { return { projects: H().listProjects(), current: H().currentProject() }; } catch (e) { return { projects: [], current: null, error: e.message }; }
  };

  B.openProject = function (args) {
    const name = String((args || {}).name || '');
    if (!name) throw new Error('open_project: пустое имя');
    H().switchProject(name);
    const current = H().currentProject();
    if (current !== name) throw new Error('Проект не найден: ' + name);
    return { ok: true, project: name, files: Object.keys(S().files).length };
  };

  B.saveProject = function () {
    const ok = H().saveProjectNamed(true);
    return { ok: !!ok, project: H().currentProject(), files: Object.keys(S().files).length };
  };

  /* ---------------- рантайм ---------------- */

  B.runGame = async function () {
    M.RuntimeIntel.clearErrors();
    H().startGame();
    await M.RuntimeIntel.wait(150);
    return { running: M.RuntimeIntel.running(), frames: M.RuntimeIntel.frames(), errors: M.RuntimeIntel.errors({ limit: 5 }) };
  };

  B.stopGame = function () {
    H().stopGame();
    return { running: M.RuntimeIntel.running() };
  };

  B.restartGame = async function () {
    M.RuntimeIntel.clearErrors();
    const running = await M.RuntimeIntel.restart();
    return { running, frames: M.RuntimeIntel.frames() };
  };

  B.runtimeState = function () {
    const list = M.RuntimeIntel.runtimeScene();
    return {
      running: M.RuntimeIntel.running(),
      paused: M.RuntimeIntel.paused(),
      frames: M.RuntimeIntel.frames(),
      fps: M.RuntimeIntel.fps(),
      handlers: M.RuntimeIntel.handlers(),
      activeTab: H().activeTab(),
      errors: M.RuntimeIntel.errors({ limit: 10 }),
      scene: list.slice(0, 80),
      sceneTruncated: list.length > 80
    };
  };

  B.getRuntimeObject = function (args) {
    const name = String((args || {}).name || '');
    const list = M.RuntimeIntel.runtimeScene();
    const obj = list.find((o) => o.name === name);
    if (!obj) throw new Error('В runtime-сцене нет объекта «' + name + '». Запущена ли игра?');
    return { object: obj, collisions: M.RuntimeIntel.inspectCollisions(name) };
  };

  B.getRuntimeVars = function (args) {
    return { vars: M.RuntimeIntel.vars((args || {}).names) };
  };

  B.getErrors = function (args) {
    return { errors: M.RuntimeIntel.errors({ limit: (args || {}).limit || 30 }), gameError: M.RuntimeIntel.gameError() };
  };

  B.screenshot = function () {
    const res = M.RuntimeIntel.screenshot();
    if (!res.ok) return res;
    return Object.assign({ ok: true }, res, { note: 'Снимок сохранён в AI Studio. Используйте analyze_screenshot для визуального разбора.' });
  };

  B.analyzeScreenshot = async function (args) {
    const a = args || {};
    if (!M.RuntimeIntel.running()) await M.RuntimeIntel.start();
    const shot = M.RuntimeIntel.screenshot();
    if (!shot.ok) return shot;
    const dataUrl = M.RuntimeIntel.getScreenshot(shot.id);
    const question = String(a.question || 'Что не так на экране? Опиши ошибки вёрстки, читаемость, расположение объектов и конкретные правки.');
    const resp = await M.Gateway.chat({
      messages: [
        { role: 'system', content: 'Ты анализируешь скриншот игры MrrCode. Отвечай кратко и конкретно, на русском.' },
        { role: 'user', content: [
          { type: 'text', text: question + '\nСцена: ' + JSON.stringify(M.RuntimeIntel.runtimeScene().slice(0, 12)) },
          { type: 'image_url', image_url: { url: dataUrl } }
        ] }
      ],
      max_tokens: 900
    });
    return { ok: true, answer: resp.message.content, screenshotId: shot.id };
  };

  B.getProjectSummary = function () { return { summary: PB().summary() }; };

  M.Bridge = B;
})();
