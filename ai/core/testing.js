/* MrrCode AI Studio — AI Testing.
   Статический анализ, runtime-проверки и простые gameplay-пробы на реальном движке. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Testing) return;

  function H() { return window.MrrHost; }
  function S() { return H().state; }
  function K() { return M.EngineKnowledge; }
  function R() { return M.RuntimeIntel; }

  const T = {};

  T.staticAnalysis = function (opts) {
    const o = opts || {};
    const names = Array.isArray(o.files) && o.files.length ? o.files : Object.keys(S().files);
    const files = [];
    let errors = 0, warnings = 0;
    for (const name of names) {
      if (!Object.prototype.hasOwnProperty.call(S().files, name)) {
        files.push({ name, ok: false, issues: [{ severity: 'error', message: 'Файл не найден' }] });
        errors++;
        continue;
      }
      const code = String(S().files[name]);
      const res = K().validateCode(code, { file: name, projectFiles: S().files });
      const missing = [];
      const re = /\b(?:sprite|spriteAnim|spriteTint|spriteAnimFrame)\(\s*["']([^"']+)["']/g;
      let m;
      while ((m = re.exec(code))) if (!H().spriteByName(m[1])) missing.push('спрайт «' + m[1] + '»');
      const ore = /\bobject\(\s*["']([^"']+)["']/g;
      const objNames = new Set(S().scene.map((x) => x.name));
      while ((m = ore.exec(code))) if (!objNames.has(m[1])) missing.push('объект «' + m[1] + '»');
      for (const x of missing) res.issues.push({ severity: 'warning', code: 'RESOURCE', message: 'Ресурс не найден: ' + x });
      for (const i of res.issues) {
        if (i.severity === 'error') errors++;
        else warnings++;
      }
      files.push({ name, ok: res.ok, issues: res.issues, lines: code.split('\n').length });
    }
    const importIssues = [];
    for (const name of Object.keys(S().files)) {
      const code = String(S().files[name]);
      const re = /\bfrom\s+["']([^"']+)["']/g;
      let m;
      while ((m = re.exec(code))) {
        const target = m[1].replace(/\.mrr$/, '') + '.mrr';
        if (!Object.prototype.hasOwnProperty.call(S().files, target) && m[1] !== name.replace(/\.mrr$/, '')) {
          importIssues.push({ file: name, message: 'Импорт из несуществующего файла: ' + m[1] });
          errors++;
        }
      }
    }
    return {
      ok: errors === 0,
      errors, warnings,
      files,
      importIssues,
      apiVersion: K().version(),
      checkedAt: new Date().toISOString()
    };
  };

  T.runtimeTest = async function (opts) {
    const o = opts || {};
    const wasRunning = R().running();
    const t0 = Date.now();
    R().clearErrors();
    H().startGame();
    const ms = Math.max(400, Math.min(10000, o.ms || 1400));
    await R().wait(ms);
    if (document.hidden && R().frames() < 3 && typeof H().pumpFrames === 'function') H().pumpFrames(20, 16);
    const running = R().running();
    const frames = R().frames();
    const fps = R().fps();
    const allLogs = R().errors({ limit: 40 });
    const errors = allLogs.filter((e) => e.type === 'error');
    const warnings = allLogs.filter((e) => e.type !== 'error');
    const gameError = R().gameError();
    const result = {
      ok: running && errors.length === 0 && !gameError,
      running, frames, fps,
      durationMs: Date.now() - t0,
      errors,
      warnings,
      gameError,
      handlers: R().handlers(),
      sceneObjects: R().runtimeScene().length
    };
    if (!o.keepRunning) {
      H().stopGame(true);
      if (wasRunning) H().startGame();
    }
    return result;
  };

  function pickPlayer() {
    const list = R().runtimeScene();
    return list.find((o) => /player|hero|cat|игрок|кот|персонаж/i.test(String(o.name || ''))) ||
      list.find((o) => !o.solid) || list[0] || null;
  }

  T.gameplayTest = async function (opts) {
    const o = opts || {};
    R().clearErrors();
    if (!R().running()) H().startGame();
    await R().wait(500);
    if (!R().running()) {
      return { ok: false, error: 'Игра не запустилась', errors: R().errors({ limit: 10 }) };
    }
    const player = pickPlayer();
    if (!player) return { ok: false, error: 'В runtime-сцене нет объектов для проверки' };
    const before = { x: player.x, y: player.y };
    const target = String(o.object || player.name);
    const checks = [];

    // Движение вправо реальными pointer-событиями.
    const sx = Math.min(780, Math.max(20, before.x + 24));
    const sy = Math.min(430, Math.max(20, before.y + 24));
    R().pointer(sx, sy, 'pointerdown');
    for (let i = 1; i <= 6; i++) {
      R().wait(0);
      R().pointer(Math.min(790, sx + i * 24), sy, 'pointermove');
      await R().wait(90);
    }
    R().pointer(Math.min(790, sx + 160), sy, 'pointerup');
    await R().wait(250);
    if (document.hidden && typeof H().pumpFrames === 'function') H().pumpFrames(30, 16);

    const list = R().runtimeScene();
    const after = list.find((x) => x.name === target) || player;
    const moved = Math.round((Math.abs(after.x - before.x) + Math.abs(after.y - before.y)) * 10) / 10;
    checks.push({
      name: 'Движение объекта «' + target + '»',
      ok: moved > 0,
      detail: 'перемещение ' + moved + ' px (' + before.x + ',' + before.y + ' → ' + after.x + ',' + after.y + ')',
      severity: moved > 0 ? 'pass' : 'warn'
    });

    const col = R().inspectCollisions(target);
    checks.push({
      name: 'Коллайдеры и опора',
      ok: true,
      detail: col.ok ? ('пересечений: ' + col.collisions.length + (col.ground ? ', опора найдена' : '')) : col.error,
      severity: col.ok ? 'pass' : 'warn'
    });

    const allLogs = R().errors({ limit: 40 });
    const errors = allLogs.filter((e) => e.type === 'error');
    const warnings = allLogs.filter((e) => e.type !== 'error');
    checks.push({ name: 'Исключения во время пробы', ok: errors.length === 0, detail: errors.length ? errors[0].text : (warnings.length ? 'предупреждений: ' + warnings.length + ' (не ошибки)' : 'нет'), severity: errors.length ? 'fail' : 'pass' });

    const failed = checks.filter((c) => c.severity === 'fail').length;
    const warned = checks.filter((c) => c.severity === 'warn').length;
    const result = {
      ok: failed === 0,
      player: target,
      checks, errors, warnings,
      fps: R().fps(), frames: R().frames(),
      note: warned ? 'Есть предупреждения: проверьте движение и коллизии вручную.' : 'Базовые пробы пройдены.'
    };
    if (!o.keepRunning) H().stopGame(true);
    return result;
  };

  T.runScenario = async function (opts) {
    const o = opts || {};
    const steps = Array.isArray(o.steps) ? o.steps : [];
    const checks = Array.isArray(o.checks) ? o.checks : [];
    R().clearErrors();
    if (!R().running()) H().startGame();
    await R().wait(400);
    if (!R().running()) return { ok: false, error: 'Игра не запустилась', errors: R().errors({ limit: 10 }) };
    const before = {};
    for (const x of R().runtimeScene()) before[x.name] = { x: x.x, y: x.y };
    const results = [];
    for (const st of steps.slice(0, 40)) {
      if (!st || !st.type) continue;
      if (st.type === 'pointer') R().pointer(Number(st.x) || 0, Number(st.y) || 0, 'pointer' + (st.action || 'down'));
      else if (st.type === 'wait') await R().wait(Math.max(0, Math.min(5000, Number(st.ms) || 0)));
      else if (st.type === 'pump' && typeof H().pumpFrames === 'function') H().pumpFrames(Math.max(1, Math.min(300, Number(st.frames) || 10)), 16);
      else if (st.type === 'restart') await R().restart();
      else if (st.type === 'key') {
        try {
          const ev = new KeyboardEvent(st.action === 'up' ? 'keyup' : 'keydown', { key: String(st.key || ''), bubbles: true });
          window.dispatchEvent(ev);
        } catch (_) {}
      }
    }
    if (document.hidden && typeof H().pumpFrames === 'function') H().pumpFrames(20, 16);
    const scene = R().runtimeScene();
    const env = (H().Engine && H().Engine.env && H().Engine.env.vars) || null;
    function readVar(name) {
      if (!env) return undefined;
      try { return env.get(String(name)); } catch (_) { return undefined; }
    }
    for (const c of checks.slice(0, 40)) {
      if (!c || !c.type) continue;
      if (c.type === 'object_moved') {
        const now = scene.find((x) => x.name === c.name);
        const was = before[c.name];
        const moved = now && was ? Math.round((Math.abs(now.x - was.x) + Math.abs(now.y - was.y)) * 10) / 10 : 0;
        results.push({ name: 'object_moved ' + c.name, ok: moved >= (Number(c.min) || 1), detail: moved + ' px' });
      } else if (c.type === 'object_exists') {
        const found = scene.some((x) => x.name === c.name);
        const want = c.exists !== false;
        results.push({ name: 'object_exists ' + c.name, ok: found === want, detail: String(found) });
      } else if (c.type === 'var') {
        const v = readVar(c.name);
        const want = c.value;
        let ok = false;
        if (c.op === '==' || c.op == null) ok = String(v) === String(want) || Number(v) === Number(want);
        else if (c.op === '!=') ok = String(v) !== String(want);
        else if (c.op === '>') ok = Number(v) > Number(want);
        else if (c.op === '<') ok = Number(v) < Number(want);
        else if (c.op === '>=') ok = Number(v) >= Number(want);
        else if (c.op === '<=') ok = Number(v) <= Number(want);
        results.push({ name: 'var ' + c.name + ' ' + (c.op || '==') + ' ' + want, ok, detail: 'значение: ' + String(v) });
      } else if (c.type === 'no_errors') {
        const errs = R().errors({ limit: 20 }).filter((e) => e.type === 'error');
        results.push({ name: 'no_errors', ok: errs.length === 0, detail: errs.length ? errs[0].text : 'нет' });
      } else if (c.type === 'fps_min') {
        const f = R().fps();
        results.push({ name: 'fps_min ' + (c.value || 30), ok: f >= Number(c.value || 30), detail: String(f) });
      }
    }
    const errors = R().errors({ limit: 20 }).filter((e) => e.type === 'error');
    const failed = results.filter((x) => !x.ok).length;
    const out = { ok: failed === 0 && errors.length === 0, checks: results, errors, scene: scene.slice(0, 40) };
    if (!o.keepRunning) H().stopGame(true);
    return out;
  };
  T.runAll = async function (opts) {
    const stat = T.staticAnalysis(opts);
    const runtime = await T.runtimeTest({ ms: 1200 });
    const gameplay = await T.gameplayTest({});
    return {
      ok: stat.ok && runtime.ok && gameplay.ok,
      static: stat, runtime, gameplay,
      at: new Date().toISOString()
    };
  };

  M.Testing = T;
})();
