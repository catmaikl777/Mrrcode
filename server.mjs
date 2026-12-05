#!/usr/bin/env node
/*
  MrrCode Studio — локальный доверенный backend для AI Studio.

  Зачем нужен сервер:
  - API-ключ модели НЕ хранится в localStorage и НЕ попадает в клиентский код.
  - Ключ лежит только здесь, в .mrrai/config.json (права 0600), либо в переменных окружения.
  - Браузер общается только с этим сервером; сервер подставляет ключ и проксирует запрос.

  Запуск:  node server.mjs
  Открыть: http://localhost:8787/
*/

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const CONF_DIR = path.join(ROOT, '.mrrai');
const CONF_FILE = path.join(CONF_DIR, 'config.json');
const MAX_BODY = 30 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mrr': 'text/plain; charset=utf-8'
};

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(data);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Тело запроса слишком большое'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('Некорректный JSON: ' + e.message));
      }
    });
    req.on('error', reject);
  });
}

function envConfig() {
  return {
    baseUrl: process.env.MRRAI_BASE_URL || '',
    model: process.env.MRRAI_MODEL || '',
    apiKey: process.env.MRRAI_API_KEY || ''
  };
}

async function readConfig() {
  let file = {};
  try {
    file = JSON.parse(await fsp.readFile(CONF_FILE, 'utf8'));
  } catch (_) { /* первый запуск */ }
  const env = envConfig();
  return {
    baseUrl: String(env.baseUrl || file.baseUrl || '').trim(),
    model: String(env.model || file.model || '').trim(),
    apiKey: String(env.apiKey || file.apiKey || '').trim()
  };
}

async function writeConfig(patch) {
  const current = await readConfig();
  const hasKey = Object.prototype.hasOwnProperty.call(patch, 'apiKey');
  const next = {
    baseUrl: String(patch.baseUrl != null ? patch.baseUrl : current.baseUrl).trim().replace(/\/+$/, ''),
    model: String(patch.model != null ? patch.model : current.model).trim(),
    apiKey: hasKey
      ? (patch.apiKey === null ? '' : (String(patch.apiKey).trim() || current.apiKey))
      : current.apiKey
  };
  await fsp.mkdir(CONF_DIR, { recursive: true });
  const tmp = CONF_FILE + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  await fsp.rename(tmp, CONF_FILE);
  try { await fsp.chmod(CONF_FILE, 0o600); } catch (_) {}
  return next;
}

function publicStatus(cfg) {
  return {
    configured: !!(cfg.baseUrl && cfg.model),
    hasKey: !!cfg.apiKey,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    secureStorage: true
  };
}

function assertHttpUrl(value) {
  let u;
  try { u = new URL(value); } catch (_) { throw new Error('Некорректный Base URL'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Разрешены только http/https');
  return u;
}

async function proxyChat(req, res) {
  const cfg = await readConfig();
  if (!cfg.baseUrl || !cfg.model) {
    return send(res, 400, {
      error: 'Модель не настроена. Укажите Base URL и Model ID в AI Studio → Настройки.',
      code: 'NOT_CONFIGURED'
    });
  }
  const body = await readJsonBody(req);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return send(res, 400, { error: 'messages пуст', code: 'BAD_REQUEST' });

  const payload = {
    model: cfg.model,
    messages,
    temperature: body.temperature != null ? body.temperature : 0.2,
    max_tokens: body.max_tokens != null ? body.max_tokens : 4096
  };
  if (Array.isArray(body.tools) && body.tools.length) {
    payload.tools = body.tools;
    payload.tool_choice = body.tool_choice || 'auto';
  }
  if (body.stream) payload.stream = true;

  const target = assertHttpUrl(cfg.baseUrl).toString().replace(/\/+$/, '') + '/chat/completions';
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.MRRAI_TIMEOUT_MS || 180000));
  let upstream;
  try {
    upstream = await fetch(target, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
  } catch (e) {
    clearTimeout(timer);
    return send(res, 502, {
      error: 'Не удалось связаться с провайдером: ' + (e.name === 'AbortError' ? 'таймаут' : e.message),
      code: 'UPSTREAM_UNREACHABLE'
    });
  }

  if (payload.stream && upstream.ok && upstream.body) {
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no'
    });
    try {
      await new Promise((resolve, reject) => {
        const stream = Readable.fromWeb(upstream.body);
        stream.on('error', reject);
        res.on('close', resolve);
        res.on('finish', resolve);
        stream.pipe(res);
      });
    } catch (_) {
      try { res.end(); } catch (__) {}
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  const text = await upstream.text();
  clearTimeout(timer);
  res.writeHead(upstream.status, {
    'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(text);
}

async function proxyModels(res) {
  const cfg = await readConfig();
  if (!cfg.baseUrl) return send(res, 400, { error: 'Base URL не задан', code: 'NOT_CONFIGURED' });
  const target = assertHttpUrl(cfg.baseUrl).toString().replace(/\/+$/, '') + '/models';
  const headers = {};
  if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
  try {
    const r = await fetch(target, { headers });
    const text = await r.text();
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(text);
  } catch (e) {
    send(res, 502, { error: e.message });
  }
}

async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const norm = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(ROOT, norm);
  const relToRoot = path.relative(ROOT, full);
  if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) return send(res, 403, 'Forbidden');
  if (relToRoot.split(path.sep).some((seg) => seg.startsWith('.') && seg !== '.' && seg !== '..')) {
    return send(res, 404, 'Not found');
  }
  let stat;
  try { stat = await fsp.stat(full); } catch (_) { return send(res, 404, 'Not found'); }
  if (stat.isDirectory()) return serveStatic(req, res, path.posix.join(rel, 'index.html'));
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': (ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css' || ext === '.webmanifest') ? 'no-cache' : 'public, max-age=300'
  });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const p = url.pathname;

  try {
    if (p === '/api/health') {
      return send(res, 200, { ok: true, app: 'MrrCode AI backend', version: '1.0.0' });
    }
    if (p === '/api/ai/status') {
      return send(res, 200, publicStatus(await readConfig()));
    }
    if (p === '/api/ai/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.baseUrl) assertHttpUrl(String(body.baseUrl));
      const cfg = await writeConfig(body);
      return send(res, 200, publicStatus(cfg));
    }
    if (p === '/api/ai/config' && req.method === 'DELETE') {
      await writeConfig({ apiKey: null });
      return send(res, 200, { ok: true, apiKeyCleared: true });
    }
    if (p === '/api/ai/models' && req.method === 'GET') {
      return proxyModels(res);
    }
    if (p === '/api/ai/chat' && req.method === 'POST') {
      return proxyChat(req, res);
    }
    if (p.startsWith('/api/')) return send(res, 404, { error: 'Неизвестный API-метод' });
    return serveStatic(req, res, p);
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log('MrrCode Studio: http://' + HOST + ':' + PORT + '/');
  console.log('AI backend: ключ хранится только на сервере в .mrrai/config.json (0600).');
});
