/* MrrCode AI Studio — Model Gateway.
   Два режима:
   - backend: ключ хранится только на локальном сервере (рекомендуется);
   - direct: ключ хранится только в памяти вкладки, в LocalStorage не попадает. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Gateway) return;

  const G = {};
  const MODE_KEY = 'mrrai-conn-mode';
  const BASE_KEY = 'pf_ai_base';
  const MODEL_KEY = 'pf_ai_model';

  let statusCache = null;
  let toolsSupported = true;

  const direct = {
    baseUrl: readLS(BASE_KEY) || '',
    model: readLS(MODEL_KEY) || '',
    apiKey: '' // только память вкладки
  };

  function readLS(key) { try { return localStorage.getItem(key) || ''; } catch (_) { return ''; } }
  function writeLS(key, value) { try { localStorage.setItem(key, value); } catch (_) {} }

  function normalizeBase(url) { return String(url || '').trim().replace(/\/+$/, ''); }
  function isLocalHost(baseUrl) {
    try {
      const h = new URL(baseUrl).hostname;
      return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
    } catch (_) { return false; }
  }

  function directStatus() {
    const needsKey = !isLocalHost(direct.baseUrl);
    const configured = !!(direct.baseUrl && direct.model && (!needsKey || direct.apiKey));
    let error = '';
    if (!direct.baseUrl || !direct.model) error = 'Укажите Base URL и Model ID.';
    else if (needsKey && !direct.apiKey) error = 'Введите ключ — он будет храниться только в памяти этой вкладки.';
    return {
      mode: 'direct',
      configured,
      hasKey: !!direct.apiKey,
      needsKey,
      baseUrl: direct.baseUrl,
      model: direct.model,
      secureStorage: false,
      error
    };
  }

  function api(path, opts) {
    return fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts || {}));
  }

  G.mode = function () {
    const mode = readLS(MODE_KEY);
    return mode === 'backend' ? 'backend' : 'direct';
  };

  G.setMode = function (mode) {
    writeLS(MODE_KEY, mode === 'direct' ? 'direct' : 'backend');
    statusCache = null;
    toolsSupported = true;
    return G.mode();
  };

  G.status = async function (force) {
    if (G.mode() === 'direct') return directStatus();
    if (statusCache && !force) return statusCache;
    try {
      const r = await api('/api/ai/status');
      if (!r.ok) return { mode: 'backend', configured: false, error: 'Backend недоступен (' + r.status + ')' };
      const data = await r.json();
      statusCache = Object.assign({ mode: 'backend' }, data);
      return statusCache;
    } catch (_) {
      return { mode: 'backend', configured: false, error: 'Backend недоступен. Включите режим «Без backend» или запустите node server.mjs.' };
    }
  };

  G.configure = async function (patch) {
    const p = patch || {};
    toolsSupported = true;
    const mode = p.mode === 'direct' ? 'direct' : (p.mode === 'backend' ? 'backend' : G.mode());
    G.setMode(mode);
    if (mode === 'direct') {
      direct.baseUrl = normalizeBase(p.baseUrl != null ? p.baseUrl : direct.baseUrl);
      direct.model = String(p.model != null ? p.model : direct.model).trim();
      if (p.apiKey) direct.apiKey = String(p.apiKey).trim(); // пустая строка не стирает ключ
      writeLS(BASE_KEY, direct.baseUrl);
      writeLS(MODEL_KEY, direct.model);
      statusCache = null;
      return directStatus();
    }
    const r = await api('/api/ai/config', {
      method: 'POST',
      body: JSON.stringify({ baseUrl: p.baseUrl, model: p.model, apiKey: p.apiKey })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Не удалось сохранить настройки');
    statusCache = Object.assign({ mode: 'backend' }, data);
    return statusCache;
  };

  G.clearKey = async function () {
    if (G.mode() === 'direct') {
      direct.apiKey = '';
      statusCache = null;
      return { ok: true, mode: 'direct', apiKeyCleared: true };
    }
    const r = await api('/api/ai/config', { method: 'DELETE' });
    const data = await r.json().catch(() => ({}));
    statusCache = null;
    return data;
  };

  G.keyInMemory = function () { return !!direct.apiKey; };

  G.models = async function () {
    if (G.mode() === 'direct') {
      if (!direct.baseUrl) throw new Error('Base URL не задан');
      const headers = {};
      if (direct.apiKey) headers.Authorization = 'Bearer ' + direct.apiKey;
      let r;
      try { r = await fetch(direct.baseUrl + '/models', { headers }); }
      catch (e) { throw new Error('CORS/сеть: провайдер не разрешает запросы из браузера. Используйте backend.'); }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error && (data.error.message || data.error) || 'Не удалось получить список моделей');
      return data;
    }
    const r = await api('/api/ai/models');
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Не удалось получить список моделей');
    return data;
  };

  function friendly(status, text, mode) {
    let msg = '';
    try {
      const j = JSON.parse(text);
      msg = (j.error && (j.error.message || j.error)) || j.message || '';
    } catch (_) { msg = String(text || '').slice(0, 500); }
    if (status === 401) {
      return mode === 'direct'
        ? '401: ключ неверен или не задан. В режиме без backend ключ хранится только в памяти вкладки — введите его заново после перезагрузки.'
        : '401 Unauthorized: ключ модели неверен или не задан на backend.';
    }
    if (status === 403) return '403 Forbidden: провайдер отклонил запрос.';
    if (status === 429) return '429: лимит запросов исчерпан. Подождите или смените модель.';
    if (status === 404) return '404: endpoint /chat/completions не найден. Проверьте Base URL (обычно …/v1).';
    return 'Ошибка API ' + status + (msg ? ': ' + msg : '');
  }

  function buildBody(o, st) {
    const body = {
      messages: o.messages || [],
      temperature: o.temperature != null ? o.temperature : 0.2,
      max_tokens: o.max_tokens != null ? o.max_tokens : 4096
    };
    if (st.mode === 'direct') body.model = st.model;
    if (o.tools && o.tools.length && toolsSupported) {
      body.tools = o.tools;
      body.tool_choice = o.tool_choice || 'auto';
    }
    if (o.stream) body.stream = true;
    return body;
  }

  G.chat = async function (opts) {
    const o = opts || {};
    if (!o.messages || !o.messages.length) throw new Error('Пустой запрос к модели');
    const st = await G.status(true);
    if (!st.configured) throw new Error(st.error || 'Модель не настроена. AI Studio → Настройки: Base URL, Model ID, ключ.');

    const body = buildBody(o, st);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), o.timeoutMs || 180000);
    let resp;
    try {
      if (st.mode === 'direct') {
        const headers = { 'Content-Type': 'application/json' };
        if (direct.apiKey) headers.Authorization = 'Bearer ' + direct.apiKey;
        resp = await fetch(st.baseUrl + '/chat/completions', {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal
        });
      } else {
        resp = await api('/api/ai/chat', { method: 'POST', body: JSON.stringify(body), signal: controller.signal });
      }
    } catch (e) {
      clearTimeout(timer);
      if (e.name === 'AbortError') throw new Error('Таймаут запроса к модели');
      if (st.mode === 'direct') {
        throw new Error('Сеть/CORS: браузер не смог напрямую обратиться к ' + st.baseUrl + '. Провайдер должен разрешать CORS. Если нет — включите режим «Локальный backend».');
      }
      throw new Error('Сеть: ' + e.message + '. Проверьте, что backend запущен (node server.mjs).');
    }
    clearTimeout(timer);

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      if (body.tools && (resp.status === 400 || resp.status === 422) && /tool|function|unsupported|invalid/i.test(text)) {
        toolsSupported = false;
        return G.chat(Object.assign({}, o, { tools: null }));
      }
      throw new Error(friendly(resp.status, text, st.mode));
    }

    const ctype = (resp.headers.get('content-type') || '').toLowerCase();
    if (body.stream && ctype.indexOf('text/event-stream') >= 0 && resp.body && resp.body.getReader) {
      return G._readStream(resp, o.onDelta);
    }
    const data = await resp.json();
    return G._normalize(data);
  };

  G._normalize = function (data) {
    const choice = data && data.choices && data.choices[0];
    const msg = (choice && choice.message) || {};
    return {
      message: {
        role: 'assistant',
        content: typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((x) => (x && (x.text || '')) || '').join('') : '',
        tool_calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : []
      },
      finish: (choice && choice.finish_reason) || '',
      usage: (data && data.usage) || null,
      raw: data
    };
  };

  G._readStream = async function (resp, onDelta) {
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = '', content = '';
    const toolCalls = [];
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line || line[0] === ':' || line.indexOf('data:') !== 0) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const j = JSON.parse(payload);
          const d = j.choices && j.choices[0] && j.choices[0].delta;
          if (d && typeof d.content === 'string') { content += d.content; if (onDelta) onDelta(content); }
          if (d && Array.isArray(d.tool_calls)) {
            for (const tc of d.tool_calls) {
              const i = tc.index || 0;
              if (!toolCalls[i]) toolCalls[i] = { id: tc.id || 'call_' + i, type: 'function', function: { name: '', arguments: '' } };
              if (tc.id) toolCalls[i].id = tc.id;
              if (tc.function && tc.function.name) toolCalls[i].function.name += tc.function.name;
              if (tc.function && tc.function.arguments) toolCalls[i].function.arguments += tc.function.arguments;
            }
          }
        } catch (_) {}
      }
    }
    return { message: { role: 'assistant', content, tool_calls: toolCalls.filter(Boolean) }, finish: 'stop', usage: null };
  };

  G.toolsSupported = function () { return toolsSupported; };
  G.setToolsSupported = function (v) { toolsSupported = !!v; };
  G.invalidate = function () { statusCache = null; };

  M.Gateway = G;
})();
