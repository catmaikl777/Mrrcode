#!/usr/bin/env node
/*
  Мини-провайдер для интеграционных тестов AI Studio.
  Имитирует OpenAI-совместимый /v1/chat/completions с function calling.
  Запуск: node ai/tests/mock-provider.mjs [port]
*/
import http from 'node:http';

const PORT = Number(process.argv[2] || process.env.MOCK_PORT || 8899);

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function toolCall(id, name, args) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET' && req.url.endsWith('/models')) {
    return json(res, 200, { data: [{ id: 'mock-tool-model' }] });
  }
  if (req.method !== 'POST' || !req.url.includes('/chat/completions')) {
    return json(res, 404, { error: 'not found' });
  }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let payload = {};
    try { payload = JSON.parse(body); } catch (_) {}
    const messages = payload.messages || [];
    const hasTools = Array.isArray(payload.tools) && payload.tools.length;
    const toolMsgs = messages.filter((m) => m.role === 'tool');
    const actionResults = messages.filter((m) => m.role === 'user' && String(m.content || '').indexOf('РЕЗУЛЬТАТЫ ИНСТРУМЕНТОВ') === 0).length;
    const text = JSON.stringify(toolMsgs);
    const planApproved = /approved":true|approved: true/.test(text);
    let call = null;
    const n = toolMsgs.length + actionResults;
    if (n === 0) {
      call = toolCall('c1', 'propose_plan', { steps: ['Создать файл модуля', 'Проверить код', 'Отчитаться'] });
    } else if (n === 1) {
      call = toolCall('c2', 'create_file', {
        name: 'ai_demo.mrr',
        code: 'function aiDemo(x) { return x + 1; }\n'
      });
    } else if (n === 2) {
      call = toolCall('c3', 'validate_code', { file: 'ai_demo.mrr' });
    }
    if (call) {
      const message = { role: 'assistant', content: '', tool_calls: [call] };
      if (!hasTools) {
        message.content = JSON.stringify({ message: 'Выполняю', actions: [{ tool: call.function.name, args: JSON.parse(call.function.arguments) }] });
        message.tool_calls = [];
      }
      return json(res, 200, { choices: [{ message, finish_reason: 'tool_calls' }], usage: { total_tokens: 10 } });
    }
    return json(res, 200, {
      choices: [{ message: { role: 'assistant', content: 'Готово: создан ai_demo.mrr, проверка пройдена.' }, finish_reason: 'stop' }],
      usage: { total_tokens: 10 }
    });
  });
});

server.listen(PORT, '127.0.0.1', () => console.log('mock provider on ' + PORT));
