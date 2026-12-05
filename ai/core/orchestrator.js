/* MrrCode AI Studio — Orchestrator.
   Одна модель, специализированные режимы, цикл инструментов, проверки и отчёт. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Orchestrator) return;

  const DEFAULT_CONFIG = { economy: 'economy', maxSteps: 8, approval: 'plan', autoVerify: true, temperature: 0.2, maxTokens: 4096, contextBudget: 0 };

  function cfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('mrrai-config') || '{}'); } catch (_) {}
    return Object.assign({}, DEFAULT_CONFIG, saved);
  }

  const O = { running: false, mode: 'code', lastRun: null, plan: [], history: [], cancelled: false };
  O.cancel = function () { O.cancelled = true; };

  O.config = cfg;
  O.saveConfig = function (patch) {
    const next = Object.assign(cfg(), patch || {});
    try { localStorage.setItem('mrrai-config', JSON.stringify(next)); } catch (_) {}
    return next;
  };

  const MODE_PROMPT = {
    code: 'РЕЖИМ CODE. Меняй код минимально и точно. Сначала читай только нужные файлы. Используй patch_file для точечных правок. Не ломай существующие функции, API и формат проекта.',
    art: 'РЕЖИМ ART. Вся графика создаётся процедурно инструментами generate_character / generate_animation / generate_tiles / generate_background / generate_icon. Внешних моделей изображений нет. Персонаж должен быть детализированным: формы, тени, блики, контур, палитра, несколько слоёв. После генерации укажи реальные имена спрайтов и как их рисовать.',
    scene: 'РЕЖИМ SCENE. Работай только с реальными типами объектов MrrCode: rect, circle, text, tilemap. Слои реальны. Не выдумывай компоненты, которых нет в движке. После изменений вызови scene_info.',
    design: 'РЕЖИМ DESIGN. Анализируй и планируй. Не меняй файлы без прямой просьбы. Отвечай структурно и кратко, опираясь на реальный проект.',
    qa: 'РЕЖИМ QA. Сначала собери факты инструментами: run_static_tests, run_gameplay_tests, runtime_state, get_runtime_object, get_errors, screenshot. Не предлагай случайных исправлений. Исправляй только подтверждённые причины.',
    optimization: 'РЕЖИМ OPTIMIZATION. Измеряй до и после: runtime_state (FPS, кадры), статические тесты. Оптимизируй без изменения поведения и API.',
    game: [
      'РЕЖИМ GAME BUILDER. Создай полноценную игру по описанию пользователя.',
      'Обязательные шаги: 1) project_info; 2) propose_plan; 3) структура файлов (main.mrr + модули: player, enemies, level, ui, save — по необходимости); 4) код; 5) объекты сцены; 6) процедурная графика через generate_character/generate_tiles/generate_background; 7) run_static_tests; 8) run_gameplay_tests; 9) исправление реальных ошибок; 10) короткий отчёт.',
      'Не пиши всю игру в одном файле. Не используй внешние изображения. Не оставляй заглушек и TODO.'
    ].join(' ')
  };

  function systemPrompt(mode, extra) {
    const K = M.EngineKnowledge;
    const budgetMode = cfg().economy;
    return [
      'Ты — AI Game Development IDE MrrCode Studio. Одна модель выполняет все задачи: код, сцены, процедурную графику, анимации, дизайн, QA и оптимизацию.',
      'Ты управляешь настоящим редактором только через инструменты. Никогда не утверждай, что изменение применено, пока инструмент не вернул ok:true. Не выдумывай результаты.',
      'ЯЗЫК MrrCode (не JavaScript!): только function, let/const, if/else, while, for, switch. Запрещены class, new, this, =>, try/catch, var, obj.method(), Math.*, console.*, JSON.*, document, window, localStorage, .length, .push(), .map(), .toFixed(), ?., ??, spread.',
      'Разрешены только функции из MRRCODE_API_REGISTRY (версия ' + K.version() + ', функций ' + K.count() + ') и функции, объявленные в проекте. Если нужной функции нет — вызови search_api и используй найденную. Не придумывай API.',
      'ЭКОНОМИЯ КОНТЕКСТА: полный проект уже не отправляется. В сообщении пользователя — карта проекта и только релевантные файлы. Не перечитывай файл, который уже есть в контексте. Не повторяй уже известные данные. Предпочитай patch_file вместо write_file. Объединяй независимые правки. Не вызывай инструмент ради того, что уже известно.',
      'ПЛАН: для любой задачи, меняющей проект, СНАЧАЛА вызови propose_plan с 2–8 этапами. После подтверждения выполняй этапы. Если пользователь отклонил план — остановись и объясни.',
      'ПРОВЕРКА: после изменений кода вызови validate_code или run_static_tests. Для игровых механик — run_gameplay_tests. Исправляй только реальные ошибки из отчётов.',
      'ИНСТРУМЕНТЫ: используй их для файлов, сцены, объектов, графики, запуска, ошибок, скриншотов и тестов. Не описывай действие — выполни его.',
      'ОТВЕТ: последний ответ пользователю — краткий отчёт на русском: что сделано, какие файлы/ресурсы созданы, результаты проверок, что осталось. Без JSON и без выдуманных фактов.',
      MODE_PROMPT[mode] || MODE_PROMPT.code,
      extra || '',
      'Текущий режим экономии: ' + budgetMode + '.'
    ].filter(Boolean).join('\n\n');
  }

  function contextMessage(task, mode) {
    const PB = M.ProjectBrain;
    const budgetMode = cfg().economy;
    const explicitBudget = Number(cfg().contextBudget) || 0;
    const ctx = PB.contextFor(task, { mode: budgetMode, budget: explicitBudget > 0 ? explicitBudget : undefined });
    const prev = O.history.slice(-2).map((h) => '— ' + h).join('\n');
    return [
      ctx.text,
      prev ? 'ПРЕДЫДУЩИЕ ШАГИ В ЭТОЙ СЕССИИ:\n' + prev : '',
      'ЗАДАЧА ПОЛЬЗОВАТЕЛЯ:\n' + task,
      'Ограничения: не удаляй существующие функции и API без необходимости; формат проекта MrrCode сохраняется; все изменения — через инструменты.'
    ].filter(Boolean).join('\n\n');
  }

  function compactResult(res) {
    let text;
    try { text = JSON.stringify(res); } catch (_) { text = String(res); }
    if (text.length > 7000) {
      text = text.slice(0, 6800) + '…[результат обрезан]';
    }
    return text;
  }

  function parseArgs(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (_) {}
    try { return JSON.parse(String(raw).replace(/[\u0000-\u001f]/g, ' ')); } catch (_) {}
    throw new Error('Не удалось разобрать JSON аргументов: ' + String(raw).slice(0, 300));
  }

  function parseActions(text) {
    const src = String(text || '');
    const start = src.indexOf('{');
    if (start < 0) return null;
    let depth = 0, str = null, esc = false;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (str) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === str) str = null;
        continue;
      }
      if (ch === '"' || ch === "'") { str = ch; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            const obj = JSON.parse(src.slice(start, i + 1));
            if (obj && (Array.isArray(obj.actions) || typeof obj.tool === 'string')) return obj;
          } catch (_) {}
          return null;
          }
        }
        const afterStat = M.Testing.staticAnalysis({});
        if (!afterStat.ok) {
          const bad = afterStat.files.filter((f) => f.issues.some((i) => i.severity === 'error')).slice(0, 3);
          finalText += '\n\n⚠ Статическая проверка всё ещё находит ошибки (' + afterStat.errors + '): ' +
            bad.map((f) => f.name + ' — ' + (f.issues.find((i) => i.severity === 'error') || {}).message).join('; ') +
            '. Проверьте журнал и запустите тесты.';
        }
      }
    return null;
  }

  O.detectMode = function (task) {
    const t = String(task || '').toLowerCase();
    if (/создай\s+(игру|платформер|шутер|rpg)|сделай\s+игру|game builder|полноценн.*игр/.test(t)) return 'game';
    if (/спрайт|нарисуй|арт|анимац|палитр|текстур|тайлсет|фон|иконк/.test(t)) return 'art';
    if (/сцен|объект|слой|коллайдер|столкновен|уровень/.test(t)) return 'scene';
    if (/тест|баг|ошиб|падает|не работает|почему|отлад/.test(t)) return 'qa';
    if (/оптимиз|fps|тормоз|производительн|лага/.test(t)) return 'optimization';
    if (/план|архитектур|проанализ|спроект|документац/.test(t)) return 'design';
    return 'code';
  };

  O.run = async function (task, opts) {
    if (O.running) throw new Error('Уже выполняется другая задача');
    const o = opts || {};
    const mode = o.mode || O.detectMode(task);
    if (!M.Tools.MODES[mode]) throw new Error('Неизвестный режим: ' + mode);
    const settings = cfg();
    const maxSteps = Math.max(1, Math.min(30, o.maxSteps || settings.maxSteps));
    const onTool = o.onTool || (() => {});
    const onPlan = o.onPlan || (() => {});
    const onStatus = o.onStatus || (() => {});
    const onApproval = o.onApproval || (async () => true);
    const onMessage = o.onMessage || (() => {});
    const onDelta = o.onDelta || null;

    O.running = true;
    O.cancelled = false;
    O.mode = mode;
    O.plan = [];
    const started = Date.now();
    const toolsUsed = [];
    const filesChanged = new Set();
    let tx = null;
    let finalText = '';
    let planApproved = false;
    let verifyRound = 0;
    const toolSchemas = M.Tools.schemas(mode);

    const messages = [
      { role: 'system', content: systemPrompt(mode, o.extraPrompt) },
      { role: 'user', content: contextMessage(task, mode) }
    ];
    if (!M.Gateway.toolsSupported()) {
      messages[0].content += '\n\nПРОВАЙДЕР НЕ ПОДДЕРЖИВАЕТ FUNCTION CALLING. Отвечай СТРОГО JSON: {"message":"…","actions":[{"tool":"имя","args":{}}]}. Если действий не нужно — {"message":"…","actions":[]}.';
    }

    onStatus('Модель анализирует задачу…');

    try {
      for (let step = 0; step < maxSteps; step++) {
        if (O.cancelled) throw new Error('CANCELLED');
        const resp = await M.Gateway.chat({
          messages,
          tools: toolSchemas,
          temperature: Math.max(0, Math.min(2, Number(settings.temperature != null ? settings.temperature : 0.2))),
          max_tokens: Math.max(256, Math.min(32768, Number(settings.maxTokens) || 4096)),
          onDelta: onDelta
        });
        const msg = resp.message;
        const calls = msg.tool_calls || [];
        const content = String(msg.content || '').trim();

        if (calls.length) {
          messages.push({ role: 'assistant', content: content || null, tool_calls: calls });
          for (const call of calls) {
            if (O.cancelled) throw new Error('CANCELLED');
            const name = call.function && call.function.name;
            let args;
            try { args = parseArgs(call.function && call.function.arguments); }
            catch (e) {
              messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ ok: false, error: e.message }) });
              onTool({ name, args: null, result: { ok: false, error: e.message }, step });
              continue;
            }

            if (name === 'propose_plan') {
              O.plan = (args.steps || []).map(String);
              onPlan(O.plan);
              onStatus('Ожидание подтверждения плана…');
              let approved = true;
              if (settings.approval !== 'none') {
                try { approved = await onApproval(O.plan); } catch (_) { approved = false; }
              }
              planApproved = !!approved;
              messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(approved ? { ok: true, approved: true, note: 'План подтверждён. Выполняй этапы.' } : { ok: false, approved: false, note: 'Пользователь отклонил план. Остановись.' }) });
              onTool({ name, args, result: { ok: approved, approved }, step });
              if (!approved) throw new Error('PLAN_REJECTED');
              continue;
            }

            const def = M.Tools.get(name);
            if (def && def.mutating && !planApproved && settings.approval !== 'none') {
              const fallbackPlan = ['Выполнить: ' + name, 'Проверить результат'];
              O.plan = fallbackPlan;
              onPlan(fallbackPlan);
              let okPlan = false;
              try { okPlan = await onApproval(fallbackPlan); } catch (_) { okPlan = false; }
              if (!okPlan) throw new Error('PLAN_REJECTED');
              planApproved = true;
            }
            if (def && def.mutating && !tx) {
              tx = M.Transactions.begin(task.slice(0, 80));
            }
            onStatus('Инструмент: ' + name);
            const result = await M.Tools.run(name, args, { mode });
            toolsUsed.push(name);
            if (result && result.ok && def && def.mutating) {
              if (args && (args.name || args.file)) filesChanged.add(String(args.name || args.file));
              if (name.indexOf('object') >= 0 || name.indexOf('scene') >= 0 || name.indexOf('layer') >= 0) filesChanged.add('(scene)');
            }
            onTool({ name, args, result, step });
            messages.push({ role: 'tool', tool_call_id: call.id, content: compactResult(result) });
            if (!result.ok && name === 'propose_plan') break;
          }
          continue;
        }

        // Без tool_calls: либо финальный текст, либо JSON-протокол провайдера без function calling.
        const proto = parseActions(content);
        if (proto && Array.isArray(proto.actions) && proto.actions.length) {
          if (proto.message) onMessage(String(proto.message));
          messages.push({ role: 'assistant', content: content });
          const results = [];
          for (const act of proto.actions) {
            const name = act.tool || act.name;
            const args = act.args || act.arguments || {};
            const def = M.Tools.get(name);
            if (def && def.mutating && !planApproved && settings.approval !== 'none') {
              const fallbackPlan = ['Выполнить: ' + name, 'Проверить результат'];
              O.plan = fallbackPlan;
              onPlan(fallbackPlan);
              let okPlan = false;
              try { okPlan = await onApproval(fallbackPlan); } catch (_) { okPlan = false; }
              if (!okPlan) throw new Error('PLAN_REJECTED');
              planApproved = true;
            }
            if (def && def.mutating && !tx) tx = M.Transactions.begin(task.slice(0, 80));
            const result = await M.Tools.run(name, args, { mode });
            toolsUsed.push(name);
            onTool({ name, args, result, step });
            results.push({ tool: name, result });
          }
          messages.push({ role: 'user', content: 'РЕЗУЛЬТАТЫ ИНСТРУМЕНТОВ (не повторяй запрос):\n' + compactResult(results) });
          continue;
        }

        finalText = content;
        break;
      }

      if (tx && cfg().autoVerify && (filesChanged.size || toolsUsed.some((t) => /file|object|scene/.test(t)))) {
        const stat = M.Testing.staticAnalysis({});
        if (!stat.ok && verifyRound < 1) {
          verifyRound++;
          onStatus('Статическая проверка нашла ошибки — отправляю модели…');
          messages.push({ role: 'assistant', content: finalText || 'Изменения внесены.' });
          messages.push({
            role: 'user',
            content: 'СТАТИЧЕСКАЯ ПРОВЕРКА НАШЛА ОШИБКИ. Исправь их инструментами и повтори проверку. Не переписывай весь проект.\n' +
              JSON.stringify(stat.files.filter((f) => f.issues.length).map((f) => ({ file: f.name, issues: f.issues.slice(0, 5) })))
          });
          for (let step = 0; step < 3; step++) {
            const resp = await M.Gateway.chat({ messages, tools: toolSchemas, temperature: settings.temperature, max_tokens: settings.maxTokens });
            const msg = resp.message;
            const calls = msg.tool_calls || [];
            if (!calls.length) { finalText = String(msg.content || finalText).trim(); break; }
            messages.push({ role: 'assistant', content: msg.content || null, tool_calls: calls });
            for (const call of calls) {
              const name = call.function && call.function.name;
              let args = {};
              try { args = parseArgs(call.function && call.function.arguments); } catch (_) {}
              const result = await M.Tools.run(name, args, { mode });
              onTool({ name, args, result, step });
              messages.push({ role: 'tool', tool_call_id: call.id, content: compactResult(result) });
            }
          }
        }
      }

      if (tx) {
        tx.afterScene = JSON.parse(JSON.stringify(window.MrrHost.state.scene));
        M.Transactions.commit(tx);
      }
      const summary = {
        text: finalText || (toolsUsed.length ? 'Достигнут лимит шагов. Изменения могли быть применены частично — проверьте журнал выполнения, тесты и при необходимости откатите задачу в панели «Изменения».' : 'Модель не вернула ответ.'),
        mode, steps: toolsUsed.length, tools: toolsUsed,
        changed: Array.from(filesChanged),
        plan: O.plan.slice(),
        planApproved,
        transaction: tx ? tx.id : null,
        ms: Date.now() - started,
        ok: true
      };
      O.lastRun = summary;
      O.history.push(task.slice(0, 120) + ' → ' + summary.changed.join(', '));
      if (O.history.length > 6) O.history.shift();
      onMessage(summary.text);
      return summary;
    } catch (e) {
      if (e && e.message === 'PLAN_REJECTED') {
        const s = { ok: false, rejected: true, text: 'План отклонён пользователем. Изменения не выполнялись.', plan: O.plan, tools: toolsUsed };
        O.lastRun = s;
        onMessage(s.text);
        return s;
      }
      if (e && e.message === 'CANCELLED') {
        if (tx) { try { M.Transactions.commit(tx); } catch (_) {} }
        const s = { ok: false, cancelled: true, text: 'Задача отменена пользователем. Частичные изменения сохранены в контрольной точке — их можно откатить в панели «Изменения».', tools: toolsUsed, transaction: tx ? tx.id : null };
        O.lastRun = s;
        onMessage(s.text);
        return s;
      }
      if (tx) M.Transactions.commit(tx);
      const s = { ok: false, error: e.message || String(e), tools: toolsUsed, plan: O.plan, transaction: tx ? tx.id : null };
      O.lastRun = s;
      throw e;
    } finally {
      O.running = false;
    }
  };

  M.Orchestrator = O;
})();
