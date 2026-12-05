/* Node-тесты ядра AI Studio (без DOM). Запуск: node ai/tests/ai-core.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const regStart = html.indexOf('window.MRRCODE_API_REGISTRY = ');
const regEnd = html.indexOf(';\n', regStart);
if (regStart < 0 || regEnd < 0) throw new Error('Реестр API не найден в index.html');
const registrySource = html.slice(regStart, regEnd + 1);

let pass = 0, fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; failures.push(name + ': ' + e.message); console.log('FAIL ' + name + ' — ' + e.message); }
}

function makeWindow() {
  const w = {
    localStorage: {
      _d: {},
      getItem(k) { return this._d[k] == null ? null : this._d[k]; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; }
    },
    console,
    performance: { now: () => Date.now() }
  };
  w.window = w;
  return w;
}

const win = makeWindow();
win.MrrCodeValidate = function (code) {
  if (/\bclass\s+/.test(code)) throw new Error('class не поддерживается');
};
win.lintMrrCode = function (code) {
  const out = [];
  if (/\bMath\./.test(code)) out.push({ line: 1, message: 'Math.* не поддерживается' });
  return out;
};

const sandbox = {
  window: win, console, performance: win.performance,
  localStorage: win.localStorage,
  setTimeout, clearTimeout, setInterval, clearInterval
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(registrySource, sandbox);

test('registry loaded', () => {
  assert(win.MRRCODE_API_REGISTRY);
  assert.strictEqual(win.MRRCODE_API_REGISTRY.counts.builtins, 226);
  assert.strictEqual(win.MRRCODE_API_REGISTRY.version, '1.14.0');
});

const hostState = {
  files: {
    'main.mrr': 'from "player" import movePlayer;\nfunction start() { movePlayer(1); }\nfunction update(dt) { clear("#101827"); }\n',
    'player.mrr': 'function movePlayer(dt) { let x = 10; x += dt; return x; }\n'
  },
  scene: [{ id: 'o1', type: 'rect', name: 'hero', x: 10, y: 20, w: 32, h: 32, layer: 'layer1', solid: true }],
  layers: [{ id: 'layer1', name: 'Слой 1', visible: true }],
  activeLayer: 'layer1', activeFile: 'main.mrr', selectedId: null,
  sprites: [{ name: 'hero', dataUrl: 'data:image/png;base64,AA', img: { naturalWidth: 64, naturalHeight: 64 }, frames: { cols: 4, rows: 1 } }],
  sounds: []
};
class FakeImage { constructor() { this.src = ''; this.naturalWidth = 0; this.naturalHeight = 0; } }
sandbox.Image = FakeImage;
win.MrrHost = {
  state: hostState, Engine: { running: false, frames: 0, curDt: 0.016 }, entryFile: 'main.mrr',
  get gameCanvas() { return null; },
  setActiveFile() {}, setEntryFile() {}, refreshEditor() {}, renderFiles() {}, renderFileTabs() {},
  renderObjList() {}, renderProps() {}, renderScenePreview() {}, renderSoundList() {}, selectObject() {},
  saveProjectNamed() { return true; }, saveProjectVersion() { return true; }, syncCodeToFile() {},
  startGame() {}, stopGame() {}, logConsole() {}, setNote() {}, switchTab() {}, openPixelEditor() {},
  insertIntoEditor() {}, activeTab() { return 'ai'; }, listProjects() { return ['Проект 1']; }, currentProject() { return 'Проект 1'; }, switchProject() {},
  uid() { return 'x' + Math.random().toString(36).slice(2); }
};
win.document = { getElementById() { return null; }, createElement() { return { getContext() { return { createLinearGradient() { return { addColorStop() {} }; }, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {}, fill() {}, stroke() {}, ellipse() {}, arc() {}, fillRect() {}, drawImage() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, set fillStyle(v) {}, set strokeStyle(v) {} }; }, width: 0, height: 0, toDataURL() { return 'data:image/png;base64,AA'; } }; } };
sandbox.document = win.document;
sandbox.PointerEvent = function () {};
sandbox.MutationObserver = function () { this.observe = function () {}; };
sandbox.requestAnimationFrame = function () { return 0; };

function load(file) {
  const code = fs.readFileSync(path.join(ROOT, 'ai', 'core', file), 'utf8');
  vm.runInContext(code, sandbox, { filename: file });
}

load('engine-knowledge.js');
load('project-brain.js');
load('transactions.js');
load('tool-registry.js');

const K = win.MrrAI.EngineKnowledge;
const PB = win.MrrAI.ProjectBrain;
const TX = win.MrrAI.Transactions;
const Tools = win.MrrAI.Tools;

test('EngineKnowledge: count and lookup', () => {
  assert.strictEqual(K.count(), 226);
  assert(K.exists('rect'));
  assert(!K.exists('drawSprite'));
  assert.strictEqual(K.get('rect').name, 'rect');
});

test('EngineKnowledge: signature params and optionals', () => {
  const rect = K.get('rect');
  assert(rect.params.length >= 5);
  const sprite = K.get('sprite');
  assert(sprite.params.some((p) => p.optional), 'sprite must have optional args');
});

test('EngineKnowledge: search relevant functions', () => {
  const names = K.search('пересечение прямоугольников', 12).map((x) => x.name);
  assert(names.length > 0);
  assert(names.includes('overlapRect'));
  const audio = K.search('звук', 10).map((x) => x.name);
  assert(audio.includes('playSound'));
});

test('EngineKnowledge: forTask respects limit and core', () => {
  const list = K.forTask('сделай платформер с прыжком и врагами', { mode: 'economy' });
  assert(list.length <= 40);
  const names = list.map((x) => x.name);
  assert(names.includes('rect'));
  assert(names.includes('pointerDownNow'));
});

test('EngineKnowledge: unknown function detected', () => {
  const res = K.validateCode('function update(dt) { drawSprite("x", 1, 2); }', { file: 'main.mrr', projectFiles: {} });
  assert.strictEqual(res.ok, false);
  assert(res.issues.some((i) => i.code === 'UNKNOWN_FUNCTION' && /drawSprite/.test(i.message)));
});

test('EngineKnowledge: wrong arg count detected', () => {
  const res = K.validateCode('function update(dt) { circle(1); }', { file: 'main.mrr', projectFiles: {} });
  assert(res.issues.some((i) => i.code === 'ARGS'));
});

test('EngineKnowledge: valid code passes', () => {
  const code = 'function update(dt) { clear("#101827"); rect(0, 0, 32, 32, "#fff"); text("ok", 10, 10, "#fff", 16); }';
  const res = K.validateCode(code, { file: 'main.mrr', projectFiles: {} });
  assert.strictEqual(res.ok, true, JSON.stringify(res.issues));
});

test('ProjectBrain: index files, symbols, deps', () => {
  const ix = PB.build(true);
  assert.strictEqual(ix.files.length, 2);
  const fn = ix.files.find((f) => f.name === 'player.mrr').functions.map((x) => x.name);
  assert(fn.includes('movePlayer'));
  const dep = PB.dependencies('player.mrr');
  assert(dep.importedBy.includes('main.mrr'));
});

test('ProjectBrain: compact context does not include whole project blindly', () => {
  const ctx = PB.contextFor('исправь движение игрока', { mode: 'economy' });
  assert(ctx.chars <= ctx.budget + 1200, 'context over budget: ' + ctx.chars);
  assert(ctx.text.includes('main.mrr'));
  assert(ctx.api.length > 5);
});

test('ProjectBrain: search finds lines', () => {
  const res = PB.search('movePlayer', { limit: 10 });
  assert(res.some((r) => r.file === 'player.mrr'));
});

test('Transactions: snapshot, commit, preview, rollback', () => {
  const tx = TX.begin('тест');
  hostState.files['main.mrr'] = hostState.files['main.mrr'] + '\n// changed\n';
  TX.mark('main.mrr');
  const committed = TX.commit(tx);
  assert(committed.changed.includes('main.mrr'));
  const list = TX.list();
  assert(list.length >= 1);
  const preview = TX.preview(committed.id);
  assert(preview.files.length === 1);
  assert(preview.files[0].added >= 1);
  assert.strictEqual(TX.rollback(committed.id), true);
  assert(!hostState.files['main.mrr'].includes('// changed'));
});

test('Tools: unique names and valid schemas', () => {
  const names = Tools.DEFS.map((d) => d.name);
  assert.strictEqual(new Set(names).size, names.length, 'duplicate tool names');
  for (const s of Tools.schemas('game')) {
    assert.strictEqual(s.type, 'function');
    assert(s.function.name);
    assert(s.function.parameters.type === 'object');
  }
});

test('Tools: every mode has tools and propose_plan', () => {
  for (const m of Tools.ALL) {
    const list = Tools.forMode(m);
    assert(list.length > 0, 'no tools for ' + m);
    assert(list.some((d) => d.name === 'propose_plan'), 'no propose_plan for ' + m);
  }
});

test('Tools: mode restriction enforced', () => {
  assert.strictEqual(Tools.allowed('generate_character', 'art'), true);
  assert.strictEqual(Tools.allowed('generate_character', 'qa'), false);
  assert.strictEqual(Tools.allowed('run_gameplay_tests', 'qa'), true);
});

test('Tools: run() exists', () => {
  assert.strictEqual(typeof Tools.run, 'function');
  assert.strictEqual(Tools.get('nope'), null);
});

(async () => {
  try {
    const res = await Tools.run('nope', {}, { mode: 'code' });
    assert.strictEqual(res.ok, false);
  } catch (e) { fail++; failures.push('async tool test: ' + e.message); }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) {
    console.log(failures.join('\n'));
    process.exit(1);
  }
})();
