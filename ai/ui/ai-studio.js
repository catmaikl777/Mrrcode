/* MrrCode AI Studio — UI.
   Встраивается в существующую вкладку «ИИ», сохраняя все прежние id и обработчики. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.UI) return;

  const $ = (id) => document.getElementById(id);
  const MODES = [
    ['code', 'Code'], ['game', 'Game Builder'], ['art', 'Art'], ['scene', 'Scene'],
    ['design', 'Design'], ['qa', 'QA'], ['optimization', 'Optimization']
  ];

  let mode = 'code';
  let attachments = [];
  let planSteps = [];
  let planToolCount = 0;
  let lastTest = null;
  let busy = false;
  let liveEl = null;
  let assetTimer = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function now() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
  }

  function addMsg(cls, text) {
    const chat = $('aiChat');
    if (!chat) return null;
    const d = document.createElement('div');
    d.className = 'ai-msg ' + cls;
    d.textContent = text;
    chat.appendChild(d);
    chat.scrollTop = chat.scrollHeight;
    return d;
  }

  function moveNode(node, parent) {
    if (node && parent && node.parentElement !== parent) parent.appendChild(node);
  }

  function buildShell() {
    const panel = document.querySelector('#tab-ai .ai-tab-panel');
    if (!panel || panel.dataset.aisReady === '1') return;
    panel.dataset.aisReady = '1';

    const wrap = document.createElement('div');
    wrap.className = 'ais-wrap';
    wrap.innerHTML = [
      '<div class="ais-top">',
      '  <div class="ais-modes" id="aisModes"></div>',
      '  <div class="ais-actions">',
      '    <span class="ais-conn" id="aisConn" title="Состояние локального AI backend">backend…</span>',
      '    <select class="ais-economy" id="aisEconomy" aria-label="Режим экономии">',
      '      <option value="economy">Экономный</option>',
      '      <option value="balanced">Сбалансированный</option>',
      '      <option value="max">Максимум качества</option>',
      '    </select>',
      '    <button class="ais-mini" id="aisOpenSettings" type="button">⚙ Настройки</button>',
      '    <button class="ais-mini danger" id="aisStop" type="button" hidden>■ Стоп</button>',
      '  </div>',
      '</div>',
      '<div class="ais-grid">',
      '  <aside class="ais-rail">',
      '    <section class="ais-card plan"><header>План задачи <span class="hint" id="aisPlanHint">ожидание</span></header><div class="body"><div class="ais-plan" id="aisPlan"></div></div></section>',
      '    <section class="ais-card tx"><header>Изменения <button class="ais-mini" id="aisTxRefresh" type="button" title="Обновить">↻</button></header><div class="body"><div class="ais-tx" id="aisTx"></div></div></section>',
      '  </aside>',
      '  <div class="ais-chatcol" id="aisChatCol">',
      '    <div class="ais-attach-row" id="aisAttachRow"></div>',
      '  </div>',
      '  <aside class="ais-side">',
      '    <div class="ais-side-tabs" id="aisSideTabs">',
      '      <button class="ais-side-tab on" data-panel="log" type="button">Журнал</button>',
      '      <button class="ais-side-tab" data-panel="tests" type="button">Тесты</button>',
      '      <button class="ais-side-tab" data-panel="art" type="button">Ресурсы</button>',
      '      <button class="ais-side-tab" data-panel="settings" type="button">Настройки</button>',
      '    </div>',
      '    <div class="ais-side-panel on" data-panel="log"><div class="ais-card" style="flex:1"><header>Журнал выполнения <button class="ais-mini" id="aisLogClear" type="button">Очистить</button></header><div class="body"><div class="ais-log" id="aisLog"></div></div></div></div>',
      '    <div class="ais-side-panel" data-panel="tests"><div class="ais-card" style="flex:1"><header>AI Testing <span class="hint">реальный движок</span></header><div class="body"><div class="ais-test-buttons">',
      '      <button class="ais-mini" data-test="static" type="button">Статика</button>',
      '      <button class="ais-mini" data-test="runtime" type="button">Рантайм</button>',
      '      <button class="ais-mini" data-test="gameplay" type="button">Gameplay</button>',
      '      <button class="ais-mini primary" data-test="all" type="button">Всё</button>',
      '    </div><div class="ais-test-result" id="aisTestResult">Тесты ещё не запускались.</div></div></div></div>',
      '    <div class="ais-side-panel" data-panel="art"><div class="ais-card" style="flex:1"><header>Процедурные ресурсы <button class="ais-mini" id="aisArtRefresh" type="button">↻</button></header><div class="body"><div class="ais-assets" id="aisAssets"></div></div></div></div>',
      '    <div class="ais-side-panel" data-panel="settings"><div class="ais-card" style="flex:1"><header>Настройки AI</header><div class="body"><div class="ais-settings" id="aisSettingsExtra"></div><div id="aisLegacySettings"></div></div></div></div>',
      '  </aside>',
      '</div>',
      '<div class="ais-modal" id="aisApproval" role="dialog" aria-modal="true" aria-label="Подтверждение плана">',
      '  <div class="ais-modal-box"><header>Подтверждение плана</header><div class="content"><div class="ais-plan" id="aisApprovalPlan"></div></div>',
      '  <footer><button class="ais-mini danger" id="aisPlanReject" type="button">Отклонить</button><button class="ais-mini primary" id="aisPlanApprove" type="button">Подтвердить и выполнить</button></footer></div>',
      '</div>'
    ].join('');
    panel.appendChild(wrap);

    const head = panel.querySelector('.sheet-head');
    if (head) wrap.insertBefore(head, wrap.firstChild);
    const title = head && head.querySelector('b');
    if (title) title.textContent = 'AI Studio';
    const tabBtn = document.querySelector('[data-tab="ai"]');
    if (tabBtn) { tabBtn.title = 'AI Studio'; tabBtn.setAttribute('aria-label', 'AI Studio'); }

    // Переносим существующие узлы, сохраняя обработчики.
    const chat = $('aiChat');
    const chatCol = $('aisChatCol');
    if (chat && chatCol) chatCol.insertBefore(chat, chatCol.querySelector('#aisAttachRow'));

    const input = panel.querySelector('.ai-input');
    if (input && chatCol) { input.classList.add('ais-input'); chatCol.appendChild(input); }

    const composerTools = document.createElement('div');
    composerTools.className = 'ais-composer-tools';
    composerTools.id = 'aisComposerTools';
    chatCol.appendChild(composerTools);

    const attachBtn = document.createElement('button');
    attachBtn.type = 'button'; attachBtn.className = 'ais-mini'; attachBtn.textContent = '📎 Файл';
    attachBtn.title = 'Прикрепить текстовый файл или изображение';
    const shotBtn = document.createElement('button');
    shotBtn.type = 'button'; shotBtn.className = 'ais-mini'; shotBtn.textContent = '🖼 Скриншот';
    shotBtn.title = 'Снять скриншот игры и приложить к задаче';
    const fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.multiple = true; fileInput.accept = 'image/*,.mrr,.txt,.js,.json,.md,.css,.html'; fileInput.hidden = true; fileInput.id = 'aisFileInput';
    composerTools.appendChild(attachBtn);
    composerTools.appendChild(shotBtn);
    composerTools.appendChild(fileInput);
    composerTools.appendChild($('aiTemplates') || document.createElement('span'));
    composerTools.appendChild($('aiContext') || document.createElement('span'));

    const settingsPanel = $('aiSettingsPanel');
    if (settingsPanel) {
      settingsPanel.classList.remove('hidden');
      const legacy = $('aisLegacySettings');
      if (legacy) legacy.appendChild(settingsPanel);
    }

    attachBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      Array.from(fileInput.files || []).forEach(readAttachment);
      fileInput.value = '';
    });
    shotBtn.addEventListener('click', takeScreenshotAttachment);
    $('aisOpenSettings').addEventListener('click', () => selectSide('settings'));
    $('aisStop').addEventListener('click', () => {
      M.Orchestrator.cancel();
      addMsg('sys', 'Останавливаю задачу… Текущая операция завершится, затем задача будет отменена.');
    });
    $('aisLogClear').addEventListener('click', () => { const l = $('aisLog'); if (l) l.innerHTML = ''; });
    $('aisTxRefresh').addEventListener('click', renderTx);
    $('aisArtRefresh').addEventListener('click', renderAssets);
    $('aisModes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      selectMode(b.dataset.mode);
    });
    $('aisSideTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-panel]');
      if (b) selectSide(b.dataset.panel);
    });
    $('aisEconomy').addEventListener('change', (e) => {
      M.Orchestrator.saveConfig({ economy: e.target.value });
      updateEstimate();
      if (M.ProjectBrain) M.ProjectBrain.invalidate();
    });
    document.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => runTests(b.dataset.test)));
    $('aisPlanApprove').addEventListener('click', () => closeApproval(true));
    $('aisPlanReject').addEventListener('click', () => closeApproval(false));
    $('aisApproval').addEventListener('click', (e) => { if (e.target === $('aisApproval')) closeApproval(false); });
    if ($('aisAssets')) $('aisAssets').addEventListener('click', onAssetAction);

    renderModes();
    buildExtraSettings();
    const c = M.Orchestrator.config();
    const eco = $('aisEconomy'); if (eco) eco.value = c.economy;
    updateConn();
    renderPlan([], 'ожидание');
    renderTx();
    renderAssets();
    estimateTokens();
  }

  function renderModes() {
    const host = $('aisModes');
    if (!host) return;
    host.innerHTML = MODES.map(([id, label]) => '<button type="button" class="ais-mode' + (id === mode ? ' on' : '') + '" data-mode="' + id + '">' + label + '</button>').join('');
  }

  function selectMode(id) {
    if (!M.Tools.MODES[id]) return;
    mode = id;
    renderModes();
    const hint = $('aisModeHint');
    if (hint) hint.textContent = M.Tools.MODES[id];
  }

  function selectSide(name) {
    document.querySelectorAll('.ais-side-tab').forEach((b) => b.classList.toggle('on', b.dataset.panel === name));
    document.querySelectorAll('.ais-side-panel').forEach((p) => p.classList.toggle('on', p.dataset.panel === name));
    if (name === 'art') renderAssets();
  }

  function buildExtraSettings() {
    const host = $('aisSettingsExtra');
    if (!host) return;
    host.innerHTML = [
      '<div class="ais-warn" id="aisBackendWarn" hidden>AI backend не запущен. Выполните <code>node server.mjs</code> и откройте <code>http://localhost:8787/</code>, либо переключитесь на режим «Без backend».</div>',
      '<label>Подключение<select id="aisConnMode"><option value="backend">Локальный backend (ключ на сервере)</option><option value="direct">Без backend (ключ в памяти вкладки)</option></select></label>',
      '<label>Режим экономии<select id="aisSetEconomy"><option value="economy">Экономный (по умолчанию)</option><option value="balanced">Сбалансированный</option><option value="max">Максимум качества</option></select></label>',
      '<label>Максимум шагов агента<input id="aisSetSteps" type="number" min="1" max="30" step="1"/></label>',
      '<label>Temperature<input id="aisSetTemp" type="number" min="0" max="2" step="0.1"/></label>',
      '<label>Max output tokens<input id="aisSetMaxTokens" type="number" min="256" max="32768" step="256"/></label>',
      '<label>Бюджет контекста, символов<input id="aisSetBudget" type="number" min="0" max="120000" step="1000"/></label>',
      '<label>Подтверждение<select id="aisSetApproval"><option value="plan">План перед изменениями</option><option value="none">Без подтверждения</option></select></label>',
      '<label style="flex-direction:row;align-items:center;gap:8px"><input id="aisSetVerify" type="checkbox"/><span>Автопроверка кода после изменений</span></label>',
      '<div class="row"><button class="ais-mini" id="aisTestConn" type="button">Проверить подключение</button><button class="ais-mini danger" id="aisClearKey" type="button">Удалить ключ</button></div>',
      '<div class="ais-note" id="aisCtxInfo">Контекст: рассчитывается перед запросом.</div>',
      '<div class="ais-note" id="aisKeyNote">Ключ хранится только на локальном backend в <code>.mrrai/config.json</code>. В localStorage и клиентском коде ключа нет.</div>'
    ].join('');
    const c = M.Orchestrator.config();
    const connMode = $('aisConnMode');
    if (connMode) {
      connMode.value = M.Gateway.mode();
      connMode.addEventListener('change', () => {
        M.Gateway.setMode(connMode.value);
        syncModeNote();
        updateConn(true);
        addMsg('sys', connMode.value === 'direct'
          ? 'Режим без backend: запросы пойдут напрямую провайдеру. Ключ будет храниться только в памяти вкладки.'
          : 'Режим backend: запросы идут через локальный сервер, ключ хранится на нём.');
      });
    }
    const eco = $('aisSetEconomy'); if (eco) eco.value = c.economy;
    const steps = $('aisSetSteps'); if (steps) steps.value = c.maxSteps;
    const temp = $('aisSetTemp'); if (temp) temp.value = c.temperature;
    const maxTok = $('aisSetMaxTokens'); if (maxTok) maxTok.value = c.maxTokens;
    const budget = $('aisSetBudget'); if (budget) budget.value = c.contextBudget;
    const appr = $('aisSetApproval'); if (appr) appr.value = c.approval;
    const ver = $('aisSetVerify'); if (ver) ver.checked = !!c.autoVerify;
    eco && eco.addEventListener('change', () => { M.Orchestrator.saveConfig({ economy: eco.value }); const top = $('aisEconomy'); if (top) top.value = eco.value; updateEstimate(); });
    steps && steps.addEventListener('change', () => M.Orchestrator.saveConfig({ maxSteps: Number(steps.value) || 8 }));
    temp && temp.addEventListener('change', () => M.Orchestrator.saveConfig({ temperature: Number(temp.value) || 0 }));
    maxTok && maxTok.addEventListener('change', () => M.Orchestrator.saveConfig({ maxTokens: Number(maxTok.value) || 4096 }));
    budget && budget.addEventListener('change', () => { M.Orchestrator.saveConfig({ contextBudget: Number(budget.value) || 0 }); updateEstimate(); });
    appr && appr.addEventListener('change', () => M.Orchestrator.saveConfig({ approval: appr.value }));
    ver && ver.addEventListener('change', () => M.Orchestrator.saveConfig({ autoVerify: ver.checked }));
    $('aisTestConn') && $('aisTestConn').addEventListener('click', async () => {
      const st = await M.Gateway.status(true);
      const direct = (st.mode || M.Gateway.mode()) === 'direct';
      if (st.configured) {
        addMsg('sys', 'Подключение настроено: ' + st.baseUrl + ' · модель ' + st.model +
          (direct ? (st.hasKey ? ' · ключ в памяти вкладки' : ' · без ключа') : (st.hasKey ? ' · ключ на сервере' : ' · без ключа')));
      } else addMsg('err', 'Модель не настроена: ' + (st.error || 'укажите Base URL и Model ID.'));
      updateConn(st);
      syncModeNote();
    });
    $('aisClearKey') && $('aisClearKey').addEventListener('click', async () => {
      const direct = M.Gateway.mode() === 'direct';
      const msg = direct
        ? 'Удалить ключ из памяти вкладки? После этого модель перестанет отвечать, пока ключ не будет введён снова.'
        : 'Удалить API-ключ из хранилища backend? Модель перестанет отвечать, пока ключ не будет введён снова.';
      if (!confirm(msg)) return;
      await M.Gateway.clearKey();
      if ($('aiApiKey')) $('aiApiKey').value = '';
      addMsg('sys', direct ? 'Ключ удалён из памяти вкладки.' : 'Ключ удалён из хранилища backend.');
      updateConn();
    });
    syncModeNote();
  }

  function syncModeNote() {
    const direct = M.Gateway.mode() === 'direct';
    const note = $('aisKeyNote');
    const clear = $('aisClearKey');
    const keyInput = $('aiApiKey');
    if (note) {
      note.innerHTML = direct
        ? 'Режим без backend: ключ хранится <b>только в памяти этой вкладки</b>, в LocalStorage не попадает и исчезает после перезагрузки. Провайдер должен разрешать запросы из браузера (CORS).'
        : 'Ключ хранится только на локальном backend в <code>.mrrai/config.json</code>. В localStorage и клиентском коде ключа нет.';
    }
    if (clear) clear.textContent = direct ? 'Удалить ключ из памяти' : 'Удалить ключ на сервере';
    if (keyInput) keyInput.placeholder = direct ? 'ключ только в памяти вкладки' : 'для локальных моделей не нужен';
  }

  async function updateConn(known) {
    const el = $('aisConn');
    if (!el) return;
    const st = known || await M.Gateway.status();
    const direct = (st.mode || M.Gateway.mode()) === 'direct';
    el.classList.remove('ok', 'err');
    const warn = $('aisBackendWarn');
    if (st.error) {
      el.classList.add('err');
      el.textContent = direct ? 'нужен ключ / настройка' : 'backend offline';
      el.title = st.error;
      if (warn) warn.hidden = direct;
      return;
    }
    if (warn) warn.hidden = true;
    if (st.configured) {
      el.classList.add('ok');
      el.textContent = (st.model || 'model') + ' · ' + (direct ? (st.hasKey ? 'ключ в памяти' : 'без ключа') : (st.hasKey ? 'ключ на сервере' : 'без ключа'));
      el.title = (st.baseUrl || '') + (direct ? ' · прямое подключение' : ' · через backend');
      if ($('aiBaseUrl') && !$('aiBaseUrl').value) $('aiBaseUrl').value = st.baseUrl || '';
      if ($('aiModel') && !$('aiModel').value) $('aiModel').value = st.model || '';
    } else {
      el.textContent = direct ? 'нужен ключ / настройка' : 'модель не настроена';
      el.title = st.error || 'AI Studio → Настройки';
    }
    syncModeNote();
  }

  /* ---------------- настройки: сохранение только на backend ---------------- */
  function installSettingsOverrides() {
    try { localStorage.removeItem('pf_ai_key'); } catch (_) {}
    window.loadAiCfg = function () {
      try {
        return {
          baseUrl: (localStorage.getItem('pf_ai_base') || '').trim(),
          apiKey: '',
          model: (localStorage.getItem('pf_ai_model') || '').trim()
        };
      } catch (_) { return { baseUrl: '', apiKey: '', model: '' }; }
    };
    window.saveAiCfg = async function () {
      const base = ($('aiBaseUrl') && $('aiBaseUrl').value || '').trim();
      const model = ($('aiModel') && $('aiModel').value || '').trim();
      const key = ($('aiApiKey') && $('aiApiKey').value || '').trim();
      const connMode = ($('aisConnMode') && $('aisConnMode').value) || M.Gateway.mode();
      const st = $('aiStatus');
      try {
        const res = await M.Gateway.configure({ mode: connMode, baseUrl: base, model, apiKey: key });
        const direct = connMode === 'direct';
        try {
          localStorage.setItem('pf_ai_base', base);
          localStorage.setItem('pf_ai_model', model);
        } catch (_) {}
        if ($('aiApiKey')) $('aiApiKey').value = '';
        if ($('aiApiKey')) $('aiApiKey').placeholder = direct ? 'ключ только в памяти вкладки' : 'ключ сохранён на сервере';
        if (st) st.textContent = direct ? 'Сохранено (ключ в памяти)' : 'Сохранено на сервере';
        addMsg('sys', direct
          ? 'Подключение сохранено без backend. Ключ находится только в памяти вкладки и исчезнет после перезагрузки. Модель: ' + (res.model || model || 'не указана') + '.'
          : 'Подключение сохранено на локальном backend. Модель: ' + (res.model || model || 'не указана') + '.');
        syncModeNote();
        updateConn(res);
      } catch (e) {
        if (st) st.textContent = 'Ошибка сохранения';
        addMsg('err', 'Не удалось сохранить подключение: ' + e.message);
      }
    };
  }

  /* ---------------- вложения ---------------- */
  function renderAttachments() {
    const row = $('aisAttachRow');
    if (!row) return;
    row.innerHTML = attachments.map((a, i) => {
      const thumb = a.type === 'image' ? '<img src="' + esc(a.dataUrl) + '" alt=""/>' : '📄';
      return '<span class="ais-chip">' + thumb + '<span>' + esc(a.name) + '</span><button type="button" data-att="' + i + '" aria-label="Убрать">✕</button></span>';
    }).join('');
  }
  function bindAttachRemove() {
    const row = $('aisAttachRow');
    if (!row || row.dataset.bound) return;
    row.dataset.bound = '1';
    row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-att]');
      if (!b) return;
      attachments.splice(Number(b.dataset.att), 1);
      renderAttachments();
    });
  }
  function readAttachment(file) {
    if (!file) return;
    const isImg = /^image\//.test(file.type);
    if (file.size > 4 * 1024 * 1024) { addMsg('err', 'Файл больше 4 МБ: ' + file.name); return; }
    const reader = new FileReader();
    reader.onload = () => {
      attachments.push({ type: isImg ? 'image' : 'text', name: file.name, dataUrl: String(reader.result), text: isImg ? '' : String(reader.result).slice(0, 12000) });
      renderAttachments();
    };
    if (isImg) reader.readAsDataURL(file); else reader.readAsText(file);
  }
  async function takeScreenshotAttachment() {
    if (!M.RuntimeIntel.running()) {
      addMsg('sys', 'Запускаю игру для скриншота…');
      window.MrrHost.startGame();
      await M.RuntimeIntel.wait(500);
    }
    const res = M.Bridge.screenshot();
    if (!res.ok) { addMsg('err', res.error || 'Скриншот не удался'); return; }
    const dataUrl = M.RuntimeIntel.getScreenshot(res.id);
    attachments.push({ type: 'image', name: 'screenshot-' + new Date().toISOString().slice(11, 19) + '.png', dataUrl, text: '' });
    renderAttachments();
  }

  /* ---------------- отправка ---------------- */
  function buildTask(text) {
    const parts = [text];
    const images = attachments.filter((a) => a.type === 'image');
    const texts = attachments.filter((a) => a.type === 'text');
    for (const t of texts) parts.push('\nПРИКРЕПЛЁННЫЙ ФАЙЛ ' + t.name + ':\n```\n' + t.text + '\n```');
    if (images.length) parts.push('\nК задаче приложено изображений: ' + images.length + '. Используй analyze_screenshot для визуального разбора, если он нужен.');
    return parts.join('\n');
  }

  async function describeImages(task) {
    const images = attachments.filter((a) => a.type === 'image');
    if (!images.length) return task;
    const notes = [];
    for (const img of images.slice(0, 2)) {
      try {
        const resp = await M.Gateway.chat({
          messages: [
            { role: 'system', content: 'Кратко опиши изображение для задачи разработки игры: что видно, какие проблемы, координаты и элементы. 5–10 строк.' },
            { role: 'user', content: [ { type: 'text', text: 'Задача: ' + task.slice(0, 600) }, { type: 'image_url', image_url: { url: img.dataUrl } } ] }
          ],
          max_tokens: 500
        });
        notes.push(img.name + ':\n' + resp.message.content);
      } catch (e) {
        notes.push(img.name + ': не удалось разобрать (' + e.message + ')');
      }
    }
    return task + '\n\nРАЗБОР ПРИКРЕПЛЁННЫХ ИЗОБРАЖЕНИЙ:\n' + notes.join('\n\n');
  }

  async function send(override) {
    if (busy) return;
    const ta = $('aiPrompt');
    const text = String(override != null ? override : (ta && ta.value) || '').trim();
    if (!text) return;
    if (ta && override == null) ta.value = '';
    addMsg('user', text + (attachments.length ? '\n\n[' + attachments.length + ' вложение(й)]' : ''));
    const task = buildTask(text);
    busy = true;
    const stopBtn = $('aisStop');
    if (stopBtn) stopBtn.hidden = false;
    if (typeof setAiSendState === 'function') setAiSendState(true);
    const statusEl = addMsg('sys', 'AI Studio: подготовка контекста…');
    planSteps = [];
    planToolCount = 0;
    renderPlan([], 'выполняется');
    clearPlanStatuses();
    let finalText = '';
    try {
      const enriched = await describeImages(task);
      const summary = await M.Orchestrator.run(enriched, {
        mode,
        onStatus: (s) => { if (statusEl && statusEl.isConnected) statusEl.textContent = s; },
        onPlan: (steps) => renderPlan(steps, 'ожидание подтверждения'),
        onApproval: (steps) => requestApproval(steps),
        onMessage: (msg) => {
          finalText = msg;
          if (!msg) return;
          if (liveEl) liveEl.textContent = msg;
          else addMsg('bot', msg);
        },
        onDelta: (partial) => {
          if (!liveEl) liveEl = addMsg('bot', '');
          liveEl.textContent = partial;
          const chat = $('aiChat'); if (chat) chat.scrollTop = chat.scrollHeight;
        },
        onTool: (info) => { addToolLog(info); logTool(info); if (info.name === 'propose_plan') renderPlan(info.args && info.args.steps || planSteps, 'выполняется'); else { planToolCount++; markPlanProgress(planToolCount - 1); } }
      });
      if (statusEl && statusEl.isConnected) statusEl.remove();
      if (liveEl) { if (!liveEl.textContent.trim()) liveEl.remove(); liveEl = null; }
      if (!finalText) addMsg('bot', summary.text || 'Готово.');
      markPlanDone(!!summary.ok);
      if (summary.changed && summary.changed.length) addMsg('sys', 'Изменено: ' + summary.changed.join(', '));
      renderTx();
      renderAssets();
    } catch (e) {
      if (statusEl && statusEl.isConnected) statusEl.remove();
      if (liveEl) liveEl = null;
      addMsg('err', 'Ошибка выполнения: ' + (e && e.message ? e.message : String(e)));
      markPlanDone(false);
    } finally {
      busy = false;
      if (stopBtn) stopBtn.hidden = true;
      attachments = [];
      renderAttachments();
      if (typeof setAiSendState === 'function') setAiSendState(false);
      updateConn();
      updateEstimate();
    }
  }

  function addToolLog(info) {
    const msg = document.createElement('div');
    msg.className = 'ais-tool-msg' + (info.result && info.result.ok ? '' : ' fail');
    const summary = info.result && info.result.ok ? 'ok' : ('ошибка: ' + ((info.result && info.result.error) || 'неизвестно'));
    msg.innerHTML = '<b>' + esc(info.name) + '</b> — ' + esc(summary).slice(0, 300);
    const chat = $('aiChat');
    if (chat && (info.name === 'propose_plan' || !/^(read_|list_|search_|get_|scene_info|project_info|runtime_state)/.test(info.name))) {
      chat.appendChild(msg);
      chat.scrollTop = chat.scrollHeight;
    }
  }

  /* ---------------- план ---------------- */
  function renderPlan(steps, hint) {
    planSteps = steps || [];
    const host = $('aisPlan');
    const planHint = $('aisPlanHint');
    if (planHint) planHint.textContent = hint || '';
    if (!host) return;
    host.innerHTML = planSteps.length
      ? planSteps.map((s, i) => '<div class="ais-step" data-step="' + i + '"><span class="idx">' + (i + 1) + '</span><span>' + esc(s) + '</span></div>').join('')
      : '<div class="ais-note">План появится здесь. Для задач с изменениями агент сначала запросит подтверждение.</div>';
  }
  function clearPlanStatuses() {
    document.querySelectorAll('#aisPlan .ais-step').forEach((el) => el.classList.remove('done', 'active', 'cancelled'));
  }
  function markPlanProgress(toolIndex) {
    const steps = document.querySelectorAll('#aisPlan .ais-step');
    if (!steps.length) return;
    const active = Math.min(steps.length - 1, Math.max(0, toolIndex));
    steps.forEach((el, i) => {
      el.classList.toggle('done', i < active);
      el.classList.toggle('active', i === active);
    });
  }
  function markPlanDone(ok) {
    const steps = document.querySelectorAll('#aisPlan .ais-step');
    steps.forEach((el) => {
      el.classList.remove('active');
      el.classList.add(ok ? 'done' : 'cancelled');
    });
    const hint = $('aisPlanHint');
    if (hint) hint.textContent = ok ? 'выполнено' : 'прервано';
  }

  let approvalResolve = null;
  function requestApproval(steps) {
    renderPlan(steps, 'нужно подтверждение');
    const box = $('aisApprovalPlan');
    if (box) box.innerHTML = steps.map((s, i) => '<div class="ais-step"><span class="idx">' + (i + 1) + '</span><span>' + esc(s) + '</span></div>').join('');
    const modal = $('aisApproval');
    if (modal) modal.classList.add('open');
    return new Promise((resolve) => { approvalResolve = resolve; });
  }
  function closeApproval(ok) {
    const modal = $('aisApproval');
    if (modal) modal.classList.remove('open');
    if (approvalResolve) { approvalResolve(ok); approvalResolve = null; }
    if (!ok) renderPlan(planSteps, 'отклонено');
  }

  /* ---------------- журнал ---------------- */
  function logTool(info) {
    const log = $('aisLog');
    if (!log) return;
    const ok = info.result && info.result.ok;
    const row = document.createElement('div');
    row.className = 'ais-log-row ' + (ok ? 'ok' : 'fail');
    let out;
    try { out = JSON.stringify(info.result); } catch (_) { out = String(info.result); }
    if (out.length > 5000) out = out.slice(0, 5000) + '…';
    row.innerHTML = '<div><span class="t">' + now() + '</span> · <span class="n">' + esc(info.name) + '</span> · ' + (ok ? 'ok' : 'fail') + '</div><div class="res">' + esc(out) + '</div>';
    row.addEventListener('click', () => row.classList.toggle('open'));
    log.prepend(row);
    while (log.children.length > 150) log.removeChild(log.lastChild);
  }

  /* ---------------- транзакции ---------------- */
  function renderTx() {
    const host = $('aisTx');
    if (!host) return;
    const list = M.Transactions.list();
    if (!list.length) {
      host.innerHTML = '<div class="ais-note">Изменений ИИ пока нет. После первой задачи здесь появятся контрольные точки и откат.</div>';
      return;
    }
    host.innerHTML = list.map((t) => {
      const files = t.files.length ? t.files.join(', ') : (t.sceneChanged ? 'сцена' : '');
      return '<div class="ais-tx-row" data-tx="' + t.id + '"><b>' + esc(t.label || 'Изменения') + '</b><br><span>' + esc(t.at.slice(11, 19)) + ' · ' + esc(files || '—') + '</span><div class="acts"><button class="ais-mini" data-tx-view="' + t.id + '" type="button">Diff</button><button class="ais-mini danger" data-tx-rollback="' + t.id + '" type="button">Откат</button></div></div>';
    }).join('');
    host.querySelectorAll('[data-tx-view]').forEach((b) => b.addEventListener('click', () => viewTx(b.dataset.txView)));
    host.querySelectorAll('[data-tx-rollback]').forEach((b) => b.addEventListener('click', () => rollbackTx(b.dataset.txRollback)));
  }

  function viewTx(id) {
    const p = M.Transactions.preview(id);
    if (!p) { addMsg('err', 'Транзакция не найдена'); return; }
    let html = p.files.map((f) => {
      const rows = f.diff.slice(0, 300).map((r) => '<div class="diff-l ' + (r.t === '+' ? 'add' : r.t === '-' ? 'del' : '') + '">' + esc(r.t + ' ' + r.text) + '</div>').join('');
      return '<details class="diff-file" open><summary>' + esc(f.name) + ' · +' + f.added + ' −' + f.removed + '</summary><div class="diff-lines">' + rows + '</div></details>';
    }).join('');
    if (p.scene) html += '<div class="diff-l">Сцена: ' + p.scene.before + ' → ' + p.scene.after + ' объектов</div>';
    if (typeof window.showDiffModal === 'function') {
      window.showDiffModal(html || '<div class="pf-empty">Изменений нет.</div>', '', () => {});
    } else {
      addMsg('sys', 'Изменения: ' + p.files.map((f) => f.name + ' +' + f.added + '/−' + f.removed).join(', '));
    }
  }

  function rollbackTx(id) {
    if (!confirm('Откатить эту задачу ИИ? Текущее состояние будет сохранено в истории версий.')) return;
    if (M.Transactions.rollback(id)) {
      addMsg('sys', 'Задача откачена. Файлы и сцена восстановлены.');
      renderTx();
      renderAssets();
      if (M.ProjectBrain) M.ProjectBrain.invalidate();
    } else addMsg('err', 'Не удалось откатить транзакцию');
  }

  /* ---------------- тесты ---------------- */
  async function runTests(kind) {
    const box = $('aisTestResult');
    if (!box) return;
    box.innerHTML = 'Выполняется: ' + esc(kind) + '…';
    try {
      let res;
      if (kind === 'static') res = M.Testing.staticAnalysis({});
      else if (kind === 'runtime') res = await M.Testing.runtimeTest({});
      else if (kind === 'gameplay') res = await M.Testing.gameplayTest({});
      else res = await M.Testing.runAll({});
      lastTest = { kind, res, at: new Date() };
      box.innerHTML = renderTestResult(kind, res);
    } catch (e) {
      box.innerHTML = '<span class="bad">Ошибка теста:</span> ' + esc(e.message);
    }
  }

  function renderTestResult(kind, res) {
    let html = '<div><b>' + esc(kind) + '</b> · ' + new Date().toLocaleTimeString('ru-RU') + ' · ' + (res.ok ? '<span class="ok">PASS</span>' : '<span class="bad">FAIL</span>') + '</div>';
    if (kind === 'all') {
      html += '<ul>' +
        '<li>Статика: ' + (res.static.ok ? 'OK' : 'ошибок ' + res.static.errors) + ', предупреждений ' + res.static.warnings + '</li>' +
        '<li>Рантайм: ' + (res.runtime.ok ? 'OK' : 'ошибки') + ', FPS ' + (res.runtime.fps || 0) + ', кадров ' + (res.runtime.frames || 0) + '</li>' +
        '<li>Gameplay: ' + (res.gameplay.ok ? 'OK' : (res.gameplay.error || 'проблемы')) + '</li>' +
        '</ul>';
    } else if (kind === 'static') {
      html += '<div>Файлов: ' + res.files.length + ', ошибок: ' + res.errors + ', предупреждений: ' + res.warnings + '</div>';
      const bad = res.files.filter((f) => f.issues.length).slice(0, 8);
      html += '<ul>' + bad.map((f) => '<li><b>' + esc(f.name) + '</b>: ' + f.issues.slice(0, 3).map((i) => esc(i.message)).join('; ') + '</li>').join('') + '</ul>';
      if (res.importIssues.length) html += '<div>Импорты: ' + res.importIssues.map((x) => esc(x.message)).join('; ') + '</div>';
    } else if (kind === 'runtime') {
      html += '<ul><li>running: ' + res.running + '</li><li>FPS: ' + res.fps + '</li><li>frames: ' + res.frames + '</li><li>объектов: ' + res.sceneObjects + '</li></ul>';
      if (res.errors.length) html += '<ul>' + res.errors.map((e) => '<li>' + esc(e.text) + '</li>').join('') + '</ul>';
      if (res.gameError) html += '<div>' + esc(res.gameError) + '</div>';
    } else if (kind === 'gameplay') {
      html += '<div>Объект: ' + esc(res.player || res.error || '—') + '</div>';
      if (res.checks) html += '<ul>' + res.checks.map((c) => '<li>' + (c.severity === 'pass' ? '✓' : c.severity === 'warn' ? '⚠' : '✗') + ' ' + esc(c.name) + ': ' + esc(c.detail) + '</li>').join('') + '</ul>';
    }
    return html;
  }

  /* ---------------- ресурсы ---------------- */
  function renderAssets() {
    const host = $('aisAssets');
    if (!host) return;
    const list = (window.MrrHost.state.sprites || []).filter((s) => s.mrrai);
    if (!list.length) {
      host.innerHTML = '<div class="ais-note">Процедурных ресурсов пока нет. В режиме Art попросите: «нарисуй кота-воина с анимациями walk, attack, jump».</div>';
      return;
    }
    host.innerHTML = list.map((s, i) => {
      const w = s.img && s.img.naturalWidth || 0;
      const h = s.img && s.img.naturalHeight || 0;
      return '<div class="ais-asset" data-name="' + esc(s.name) + '">' +
        '<div class="prev"><canvas width="104" height="70" data-asset="' + i + '"></canvas></div>' +
        '<div class="meta">' + esc(s.name) + '<br>' + w + '×' + h + (s.frames ? ' · ' + s.frames.cols + '×' + s.frames.rows : '') + '</div>' +
        '<div class="acts"><button type="button" data-act="edit">✎</button><button type="button" data-act="code">→</button><button type="button" data-act="del">✕</button></div>' +
        '</div>';
    }).join('');
    drawAssetPreviews(list);
    if (assetTimer) clearInterval(assetTimer);
    assetTimer = setInterval(() => {
      if (!$('aisAssets') || !document.body.contains($('aisAssets'))) return;
      const panel = $('aisAssets').closest('.ais-side-panel');
      if (panel && !panel.classList.contains('on')) return;
      drawAssetPreviews(list);
    }, 160);
  }

  function drawAssetPreviews(list) {
    document.querySelectorAll('#aisAssets canvas[data-asset]').forEach((cv) => {
      const sp = list[Number(cv.dataset.asset)];
      if (!sp || !sp.img || !sp.img.complete || !sp.img.naturalWidth) return;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, cv.width, cv.height);
      const cols = sp.frames ? Math.max(1, sp.frames.cols) : 1;
      const rows = sp.frames ? Math.max(1, sp.frames.rows) : 1;
      const fw = sp.img.naturalWidth / cols, fh = sp.img.naturalHeight / rows;
      const frame = sp.frames ? Math.floor(performance.now() / 140) % (cols * rows) : 0;
      const sx = (frame % cols) * fw, sy = Math.floor(frame / cols) * fh;
      const scale = Math.min(cv.width / fw, cv.height / fh, 2);
      const w = fw * scale, h = fh * scale;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sp.img, sx, sy, fw, fh, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
    });
  }

  function onAssetAction(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const card = b.closest('.ais-asset');
    const name = card && card.dataset.name;
    const sp = (window.MrrHost.state.sprites || []).find((x) => x.name === name);
    if (!sp) return;
    if (b.dataset.act === 'edit') {
      if (typeof window.openPixelEditor === 'function') window.openPixelEditor(sp);
    } else if (b.dataset.act === 'del') {
      if (confirm('Удалить ресурс «' + name + '»?')) { M.SpriteGen.remove(name); renderAssets(); }
    } else if (b.dataset.act === 'code') {
      const w = sp.img && sp.img.naturalWidth || 64, h = sp.img && sp.img.naturalHeight || 64;
      let code;
      if (sp.frames) {
        const fw = Math.round(w / sp.frames.cols), fh = Math.round(h / sp.frames.rows);
        code = 'spriteAnim("' + name + '", 100, 100, ' + fw + ', ' + fh + ', ' + fw + ', ' + fh + ', ' + ((sp.mrrai && sp.mrrai.fps) || 8) + ');';
      } else code = 'sprite("' + name + '", 100, 100, ' + w + ', ' + h + ');';
      window.MrrHost.insertIntoEditor(code);
      addMsg('sys', 'Код вставлен в редактор: ' + code);
    }
  }

  /* ---------------- оценка токенов ---------------- */
  function estimateTokens() {
    const el = $('aiTokens');
    const prompt = ($('aiPrompt') && $('aiPrompt').value) || '';
    const c = M.Orchestrator.config();
    let chars = 1200 + prompt.length;
    try {
      chars += M.ProjectBrain.summary().length;
      const budget = Number(c.contextBudget) || (c.economy === 'economy' ? 8000 : c.economy === 'max' ? 30000 : 16000);
      const files = M.ProjectBrain.relevantFiles(prompt || 'обзор проекта', c.economy === 'economy' ? 2 : 4);
      let used = 0;
      for (const f of files) {
        const take = Math.min(f.size, Math.max(0, budget - used), 5000);
        used += take;
      }
      chars += used;
    } catch (_) {}
    const tokens = Math.ceil(chars / 4);
    if (el) {
      el.textContent = '~' + tokens.toLocaleString('ru-RU') + ' токенов';
      el.title = 'Оценка контекста в режиме ' + c.economy + ' (без истории и ответа).';
      el.style.color = tokens > 30000 ? '#ff8f97' : '';
    }
  }
  function updateEstimate() { try { estimateTokens(); } catch (_) {} }

  /* ---------------- запуск ---------------- */
  function boot() {
    buildShell();
    installSettingsOverrides();
    bindAttachRemove();
    if (!$('aiChat') || !$('aiChat').children.length) {
      addMsg('sys', 'AI Studio готов. Одна подключённая модель выполняет код, сцены, процедурную графику, QA и сборку игр.');
    }
    const sendBtn = $('btnAiSend');
    if (sendBtn) {
      const clone = sendBtn.cloneNode(true);
      sendBtn.replaceWith(clone);
      clone.addEventListener('click', () => send());
    }
    const undoBtn = $('btnAiUndo');
    if (undoBtn) {
      const clone = undoBtn.cloneNode(true);
      undoBtn.replaceWith(clone);
      clone.addEventListener('click', () => {
        const list = M.Transactions.list();
        if (!list.length) { addMsg('sys', 'Отменять нечего: ИИ ещё не менял проект в этой сессии.'); return; }
        rollbackTx(list[0].id);
      });
    }
    const settingsBtn = $('btnAiSettings');
    if (settingsBtn) {
      const clone = settingsBtn.cloneNode(true);
      settingsBtn.replaceWith(clone);
      clone.addEventListener('click', () => {
        const panel = $('aiSettingsPanel');
        if (panel) panel.classList.remove('hidden');
        selectSide('settings');
      });
    }
    const prompt = $('aiPrompt');
    if (prompt && !prompt.dataset.aisBound) {
      prompt.dataset.aisBound = '1';
      prompt.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); }
      });
      let t = 0;
      prompt.addEventListener('input', () => { clearTimeout(t); t = setTimeout(estimateTokens, 350); });
    }
    window.sendAiStreaming = function (override) { return send(override); };
    window.mrrSendAiStreaming = window.sendAiStreaming;
    window.estimateTokens = estimateTokens;
    if (M.Gateway) M.Gateway.invalidate();
    updateConn();
    setTimeout(() => { renderAssets(); estimateTokens(); }, 600);
  }

  M.UI = {
    boot, send, renderPlan, renderTx, renderAssets, runTests, mode: () => mode,
    addMsg
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
