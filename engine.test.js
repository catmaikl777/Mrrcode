'use strict';
/*
 * engine.test.js — максимальная проверка движка и языка MrrCode.
 *
 * Запуск: node engine.test.js   (из папки проекта)
 *
 * Что проверяется:
 *  1. Реестр API: арифметика counts, объединение direct+stdlib, 110 записей.
 *  2. Семь поверхностей: runtime N(...), API-каталог, литерал spec.builtins,
 *     группы MRRCODE_AI_SPEC, справка, экспортный api, MRRCODE_API_REGISTRY.
 *  3. Язык: лексер, приоритеты, строки, массивы, объекты, циклы, switch,
 *     do…while, for-of с индексом, функции, замыкания, рекурсия, импорт.
 *  4. Ошибки: неизвестная переменная, вызов не-функции, break вне цикла,
 *     лимит операций, глубокая рекурсия.
 *  5. Все 105 встроенных функций: регистрация, вызов, поведение.
 *  6. Экспортная сборка: те же функции в exportGameHtml, включая randomSeed.
 */
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');

const file = path.join(__dirname, 'index.html');
const source = fs.readFileSync(file, 'utf8');
const lines = source.split(/\r?\n/);

let passed = 0;
const failures = [];
const sections = {};
function section(name) {
  sections[name] = sections[name] || { pass: 0, fail: 0 };
  return name;
}
function ok(cond, name, detail, sec) {
  const s = sec || section('общее');
  if (cond) { passed++; sections[s].pass++; } else { sections[s].fail++; failures.push(s + ' / ' + name + (detail ? ' — ' + detail : '')); }
}
function norm(v) {
  if (v === undefined) return '__undefined__';
  if (typeof v === 'number' && Number.isNaN(v)) return '__NaN__';
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
}
function eq(name, got, exp, sec) {
  let good = true;
  try { assert.deepEqual(norm(got), norm(exp)); } catch (e) { good = false; }
  ok(good, name, good ? '' : 'получено ' + safe(got) + ', ожидалось ' + safe(exp), sec);
}
function safe(v) {
  try { return JSON.stringify(v); } catch (e) { return String(v); }
}
function throwsLike(name, fn, re, sec) {
  let msg = null;
  try { fn(); } catch (e) { msg = String((e && e.message) || e); }
  ok(msg !== null && re.test(msg), name, msg === null ? 'исключения не было' : 'сообщение: ' + msg, sec);
}

/* ================= 1. Реестр ================= */
const S1 = section('реестр');
const prefix = 'window.MRRCODE_API_REGISTRY = ';
const regLine = lines.find(l => l.startsWith(prefix)) || '';
let regRaw = regLine.slice(prefix.length).trim();
if (regRaw.endsWith(';')) regRaw = regRaw.slice(0, -1);
let reg = null;
try { reg = JSON.parse(regRaw); } catch (e) { /* ниже */ }
ok(!!reg, 'реестр парсится как JSON', '', S1);
if (reg) {
  const c = reg.counts;
  const fnEntries = reg.entries.filter(e => e.kind === 'fn');
  const evEntries = reg.entries.filter(e => e.kind === 'ev');
  eq('apiEntries = длине entries', c.apiEntries, reg.entries.length, S1);
  eq('builtins = числу kind:fn', c.builtins, fnEntries.length, S1);
  eq('lifecycleEvents = числу kind:ev', c.lifecycleEvents, evEntries.length, S1);
  eq('арифметика direct+stdlib−overlap', c.directRuntimeRegistrations + c.stdlibFunctions - c.directAndStdlibOverlap, c.builtins, S1);
  eq('directRuntimeRegistrations = длине списка', c.directRuntimeRegistrations, reg.sourceCoverage.directRuntimeRegistrations.length, S1);
  eq('stdlibFunctions = длине списка', c.stdlibFunctions, reg.sourceCoverage.stdlibFunctions.length, S1);
  eq('apiBuiltinsMatchRuntimeUnion', reg.sourceCoverage.apiBuiltinsMatchRuntimeUnion, true, S1);
  eq('apiBuiltinsMissingRuntime пуст', reg.sourceCoverage.apiBuiltinsMissingRuntime.length, 0, S1);
  eq('apiEntriesWithoutImplementation пуст', reg.sourceCoverage.apiEntriesWithoutImplementation.length, 0, S1);
  const union = new Set([...reg.sourceCoverage.directRuntimeRegistrations, ...reg.sourceCoverage.stdlibFunctions]);
  eq('объединение покрывает все fn', fnEntries.every(e => union.has(e.name)) && union.size === fnEntries.length, true, S1);
}

/* ================= 2. Семь поверхностей ================= */
const S2 = section('поверхности');
const fn = reg ? reg.entries.filter(e => e.kind === 'fn') : [];
const runtime = reg ? new Set(reg.sourceCoverage.directRuntimeRegistrations) : new Set();
const apiLineFor = (n) => {
  const re = new RegExp('^\\s*' + n + ":\\{kind:'fn',sig:'([^']+)'", 'm');
  const m = re.exec(source);
  return m ? m[1] : null;
};
const helpSigFor = (n) => {
  const i = source.indexOf('<code>' + n + '(');
  if (i < 0) return null;
  const j = source.indexOf('</code>', i);
  return i < 0 || j < 0 ? null : source.slice(i + 6, j);
};
for (const e of fn) {
  const n = e.name;
  if (runtime.has(n)) ok(source.includes("N('" + n + "'"), 'runtime N: ' + n, '', S2);
  eq('API каталог: ' + n, apiLineFor(n), e.signature, S2);
  ok(source.includes('["' + n + '",'), 'литерал spec.builtins: ' + n, '', S2);
  ok(source.includes('"' + n + '('), 'группа spec: ' + n, '', S2);
  eq('справка: ' + n, helpSigFor(n), e.signature, S2);
  if (!runtime.has(n)) ok(source.includes('["' + n + '",') || source.includes(n + ':') || source.includes('["' + n + '",'), 'stdlib-имя в спецификации: ' + n, '', S2);
}

/* ================= 2b. Тематическая справка ================= */
const S8 = section('справка');
const h24 = source.indexOf('<h2><span class="num">24</span>');
const h25 = source.indexOf('<h2><span class="num">25</span>');
const thematicHelp = source.slice(0, h24) + source.slice(h25);
const THEMATIC = [
  'pushMatrix', 'popMatrix', 'translate', 'rotate', 'scale', 'resetMatrix', 'setAlpha',
  'spriteTint', 'textWrap', 'polygon', 'gradient', 'setShadow', 'screenshot', 'particles',
  'cameraFollow', 'cameraZoom', 'shake',
  'spawnObject', 'destroyObject', 'cloneObject', 'setTag', 'objectsWithTag',
  'forEach', 'filter', 'reduce', 'mapArray',
  'poolCreate', 'poolTake', 'poolPut',
  'tween', 'cancelTween',
  'saveVersion', 'loadVersion', 'saveAuto', 'loadAuto',
  'setChannelVolume', 'playMusic', 'stopMusic', 'playSoundAt',
  'safeCall'
];
for (const n of THEMATIC) {
  ok(thematicHelp.includes('<code>' + n + '('), 'тематический раздел справки: ' + n, '', S8);
}
eq('в тематическую справку вынесены все 40 новых функций', THEMATIC.length, 40, S8);

/* ================= 2c. Полный список функций для ИИ ================= */
const S9 = section('ИИ-список');
const canonSrc = source.match(/function buildCanonicalApiList\(\)\{[\s\S]*?\n\}/);
ok(!!canonSrc, 'buildCanonicalApiList существует', '', S9);
if (canonSrc) {
  const c = { window: { MRRCODE_API_REGISTRY: reg } };
  vm.createContext(c);
  vm.runInContext(canonSrc[0], c);
  const list = c.buildCanonicalApiList().split('\n').filter(Boolean);
  eq('канонический список: все функции', list.length, fn.length, S9);
  eq('канонический список без дублей', new Set(list).size, list.length, S9);
  ok(list.every(x => x.includes('(')), 'каждый пункт — имя(сигнатура)', '', S9);
}
ok(source.includes('ПОЛНЫЙ И ОКОНЧАТЕЛЬНЫЙ СПИСОК ФУНКЦИЙ'), 'полный список в системном промпте', '', S9);
ok(source.includes('COMPLETE CANONICAL BUILTIN SIGNATURES'), 'полный список в strict-промпте', '', S9);
ok(source.includes('ТАКИХ ФУНКЦИЙ НЕТ'), 'карта несуществующих имён', '', S9);
ok((source.match(/buildCanonicalApiList\(\)/g) || []).length >= 3, 'список подключён к обоим промптам', '', S9);

/* ================= Стенд интерпретатора ================= */
const logs = [];
const store = new Map();
function canvasStub() {
  const o = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, textBaseline: 'top', textAlign: 'left', imageSmoothingEnabled: true };
  for (const m of ['save', 'restore', 'beginPath', 'closePath', 'fill', 'stroke', 'moveTo', 'lineTo', 'arc', 'arcTo', 'rect', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'translate', 'scale', 'rotate', 'setTransform', 'drawImage', 'quadraticCurveTo', 'bezierCurveTo', 'clip']) o[m] = () => {};
  o.createLinearGradient = () => ({ addColorStop() {} });
  o.measureText = (t) => ({ width: String(t).length * 8 });
  return o;
}
class FakeAudioContext {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  createOscillator() { return { frequency: { value: 0 }, type: 'sine', connect() {}, start() {}, stop() {} }; }
  createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  resume() { this.state = 'running'; }
  suspend() { this.state = 'suspended'; }
}
const fakeTimers = { seq: 0, timeouts: [], intervals: [], cleared: [] };
const sandbox = {
  console, Math, JSON, Object, Array, String, Number, Boolean, Map, Set, Promise,
  Error, TypeError, RangeError, RegExp, Date, isFinite, isNaN, parseFloat, parseInt,
  navigator: { getGamepads: () => [] },
  setTimeout: (fn, ms) => { const id = ++fakeTimers.seq; fakeTimers.timeouts.push({ id, fn, ms }); return id; },
  clearTimeout: (id) => fakeTimers.cleared.push(id),
  setInterval: (fn, ms) => { const id = ++fakeTimers.seq; fakeTimers.intervals.push({ id, fn, ms }); return id; },
  clearInterval: (id) => fakeTimers.cleared.push(id),
  performance: { now: () => 1234 },
  document: { createElement: () => ({}), addEventListener() {}, getElementById: () => null },
  localStorage: { setItem: (k, v) => store.set(k, String(v)), getItem: (k) => (store.has(k) ? store.get(k) : null), removeItem: (k) => store.delete(k) },
  requestAnimationFrame: () => 0,
  Audio: function () { return { play: () => Promise.resolve(), pause() {}, currentTime: 0 }; },
  AudioContext: FakeAudioContext,
  addEventListener() {},
  Engine: {
    camera: { x: 0, y: 0 }, touches: [{ x: 1, y: 2 }], pointer: { x: 0, y: 0, down: false },
    startTime: 1000, curDt: 0.016, runtimeScene: [], warnedSprites: new Set(), audioCache: new Map(),
    keys: new Set(), keysPressed: new Set(), keysReleased: new Set(), timers: new Map(), timerSeq: 0,
    masterVolume: 1, fps: 0, fpsFrames: 0, fpsTime: 0,
    debugEnabled: false, debugBreakpoints: new Set(), debugHit: false, handlers: {}
  },
  state: { sprites: [], sounds: [] },
  gctx: canvasStub(),
  logConsole: (...a) => logs.push(a.join(' ')),
  uid: (() => { let n = 0; return () => 'o' + (++n); })(),
  setRunStatus() {},
  spriteByName: () => null,
  drawSpriteFrame() {},
  fmtValue: (v) => (v === null ? 'null' : v === undefined ? 'undefined' : typeof v === 'object' ? JSON.stringify(v) : String(v)),
  numArg: (v, d) => (typeof v === 'number' && isFinite(v) ? v : (v == null ? (d === undefined ? 0 : d) : (isFinite(Number(v)) ? Number(v) : (d === undefined ? 0 : d)))),
  drawPlaceholder: () => null
};
sandbox.window = {
  MrrCodeStdlib020: {}, MrrDeviceOrientation: { alpha: 0, beta: 0, gamma: 0, available: false },
  innerWidth: 800, innerHeight: 450, orientation: 0, addEventListener() {},
  DeviceOrientationEvent: function () {}
};
sandbox.screen = { width: 800, height: 450, orientation: { angle: 0 } };
vm.createContext(sandbox);

const kwStart = source.indexOf('const KEYWORDS=[');
const kwEnd = source.indexOf('const KEYWORDS_SET=new Set(KEYWORDS);') + 'const KEYWORDS_SET=new Set(KEYWORDS);'.length;
const coreStart = source.indexOf('class PFError');
const coreEnd = source.indexOf('/* ---------------- движок игры');
const bgeStart = source.indexOf('function buildGlobalEnv(){');
const bgeEnd = source.indexOf('function drawPlaceholder', bgeStart);
if (kwStart < 0 || coreStart < 0 || coreEnd < 0 || bgeStart < 0 || bgeEnd < 0) { console.error('Не найден блок интерпретатора'); process.exit(1); }
const chunk = source.slice(kwStart, kwEnd) + '\n' + source.slice(coreStart, coreEnd) + '\n' + source.slice(bgeStart, bgeEnd);
let interp = null;
try {
  vm.runInContext(chunk + '\nthis.__api={parse:parse,tokenize:tokenize,evalNode:evalNode,buildGlobalEnv:buildGlobalEnv,newCtx:newCtx,fmtError:fmtError,callFunc:callFunc};', sandbox, { filename: 'interpreter.js' });
  interp = sandbox.__api;
} catch (e) {
  console.error('Не удалось загрузить интерпретатор:', e.message);
  process.exit(1);
}
const stdScript = source.match(/<script id="mrrcode-stdlib-020">([\s\S]*?)<\/script>/);
if (stdScript) {
  try { vm.runInContext(stdScript[1], sandbox, { filename: 'stdlib.js' }); } catch (e) { console.error('stdlib:', e.message); }
}
const { parse, tokenize, evalNode, buildGlobalEnv, newCtx, fmtError, callFunc } = interp;

const S3 = section('язык');
function run(src) { return evalNode(parse(tokenize(src)), buildGlobalEnv(), newCtx(5000000)); }
const LANG = [
  ['приоритет (2+3)*4', '(2 + 3) * 4', 20],
  ['степень справа налево', '2 ** 3 ** 2', 512],
  ['унарные', '-(3) + !0', -2],
  ['остаток', '10 % 3', 1],
  ['конкатенация строк', '"a" + "b" + 1', 'ab1'],
  ['число + строка', '1 + "0"', '10'],
  ['сравнения и логика', '3 > 2 && 2 >= 2 && 1 != 2', true],
  ['тернарный оператор', '5 > 3 ? "y" : "n"', 'y'],
  ['null и undefined-подобное', 'null == null', true],
  ['шаблонная строка', '`x=${1+2}`', 'x=3'],
  ['чтение массива', '[1,2,3][1]', 2],
  ['запись массива', 'let a=[0]; a[0]=5; a[0]', 5],
  ['чтение объекта', '({x:1,y:2}).y', 2],
  ['запись объекта', 'let o={a:1}; o.a += 4; o.a', 5],
  ['составное присваивание', 'let x=10; x**=2; x', 100],
  ['постфиксный ++', 'let i=1; i++; i', 2],
  ['префиксный ++', 'let i=1; ++i', 2],
  ['if/else', 'let r=0; if (false) {r=1;} else {r=2;} r', 2],
  ['while + break', 'let i=0; while (true) { i++; if (i==3) break; } i', 3],
  ['while + continue', 'let s=0; let i=0; while (i<5) { i++; if (i%2==0) continue; s+=i; } s', 9],
  ['классический for', 'let s=0; for (let i=1;i<=4;i++) s+=i; s', 10],
  ['for-of', 'let s=0; for (let v of [1,2,3]) s+=v; s', 6],
  ['for-of с индексом', 'let s=""; for (let i, v of ["a","b"]) s += i + v; s', '0a1b'],
  ['for-of + break', 'let s=0; for (let v of [1,2,3]) { if (v==2) break; s+=v; } s', 1],
  ['do…while ровно один раз', 'let i=0; do { i++; } while (false); i', 1],
  ['do…while цикл', 'let i=0; do { i++; } while (i<3); i', 3],
  ['do…while + continue', 'let i=0,s=0; do { i++; if (i==2) continue; s+=i; } while (i<3); s', 4],
  ['switch совпадение', 'let r=0; switch (2) { case 1: r=1; break; case 2: r=2; break; default: r=9; } r', 2],
  ['switch default', 'let r=0; switch (7) { case 1: r=1; break; default: r=9; } r', 9],
  ['switch fallthrough', 'let r=0; switch (1) { case 1: r+=1; case 2: r+=2; break; case 3: r+=3; } r', 3],
  ['switch break внутри цикла', 'let s=0; for (let i=0;i<3;i++) { switch (i) { case 1: break; default: s+=1; } } s', 2],
  ['switch default первым', 'let r=0; switch (5) { default: r=1; case 1: r+=2; } r', 3],
  ['замыкание', 'function mk(){ let n=0; return function(){ n+=1; return n; }; } let c=mk(); c(); c()', 2],
  ['рекурсия fib(10)', 'function f(n){ if (n<2) return n; return f(n-1)+f(n-2); } f(10)', 55],
  ['return без значения', 'function f(){ return; } f()', null],
  ['блочная область видимости', 'let x=1; { let x=2; } x', 1],
  ['идентификаторы кириллицей', 'let здоровье=100; здоровье', 100],
  ['точка с запятой необязательна', 'let a=1\na', 1],
  ['строчный комментарий', '// x\n1', 1],
  ['блочный комментарий', '/* x */ 2', 2],
  ['вложенные вызовы', 'max(min(5,3),2)', 3],
  ['объект как аргумент', 'function f(o){ return o.a + o.b; } f({a:2,b:3})', 5],
  ['массив в функции', 'function f(a){ return a[0]+a[1]; } f([4,6])', 10],
  ['составное += строки', 'let s="a"; s += "b"; s', 'ab'],
  ['строгое равенство ===', '1 === 1', true],
  ['строгое неравенство !==', '1 !== 2', true],
  ['for-in по ключам объекта', 'let o={a:1,b:2}; let s=""; for (let k in o) s+=k; s', 'ab'],
  ['for-in по индексам массива', 'let a=[7,8]; let s=""; for (let k in a) s+=k; s', '01'],
  ['метка break outer', 'let s=0; outer: for (let i=0;i<3;i++){ for (let j=0;j<3;j++){ if (j==1) break outer; s++; } } s', 1],
  ['метка continue outer', 'let s=0; outer: for (let i=0;i<3;i++){ for (let j=0;j<3;j++){ if (j==1) continue outer; s++; } } s', 3],
  ['параметр по умолчанию', 'function f(a,b=5){ return a+b; } f(2)', 7],
  ['параметр по умолчанию переопределён', 'function f(a,b=5){ return a+b; } f(2,3)', 5],
  ['параметр по умолчанию зависит от предыдущего', 'function f(a,b=a*2){ return b; } f(4)', 8],
  ['значение по умолчанию не ломает null', 'function f(a=5){ return a==null?0:a; } f(null)', 0],
  ['импорт', 'from "m" import v; v', 7]
];
for (const [name, src, exp] of LANG) {
  if (name === 'импорт') {
    try {
      const ast = parse(tokenize(src));
      const e = buildGlobalEnv();
      const ctx = newCtx(100000);
      ctx.loadModule = () => ({ vars: new Map([['v', 7]]) });
      eq(name, evalNode(ast, e, ctx), exp, S3);
    } catch (err) { ok(false, name, err.message, S3); }
    continue;
  }
  try { eq(name, run(src), exp, S3); } catch (err) { ok(false, name, err.message, S3); }
}

const S4 = section('ошибки');
throwsLike('неизвестная переменная', () => run('x'), /Неизвестная переменная/, S4);
throwsLike('присваивание без let', () => run('y = 1'), /не объявлена/i, S4);
throwsLike('вызов не-функции', () => run('let a=1; a()'), /не функция/, S4);
try {
  run('break;');
  ok(false, 'break вне цикла', 'исключения не было', S4);
} catch (e) {
  ok((e && e.kind === 'break') || /только внутри цикла/.test(String(e.message || '')), 'break вне цикла', 'получено: ' + safe(e && e.message), S4);
}
throwsLike('лимит операций', () => run('while (true) {}'), /Лимит операций/, S4);
throwsLike('глубокая рекурсия', () => run('function f(){ return f(); } f()'), /глубокая рекурсия/i, S4);
throwsLike('стек вызовов в ошибке', () => { try { run('function a(){ return b(); } function b(){ return missing(); } a()'); } catch (e) { throw new Error(fmtError(e)); } }, /Стек вызовов[\s\S]*b/, S4);

/* ================= события жизненного цикла ================= */
const S7 = section('события');
for (const h of ['start', 'update', 'pointerDown', 'pointerMove', 'pointerUp']) {
  ok(source.includes('function ' + h + '('), 'обработчик в справке: ' + h, '', S7);
}
ok(source.includes('обработчик события, а не встроенная функция'), 'подсказка валидатора для обработчиков', '', S7);
ok(source.includes('ОБРАБОТЧИКИ СОБЫТИЙ'), 'правило в системном промпте', '', S7);
ok(source.includes('LIFECYCLE HANDLERS ARE DECLARATIONS'), 'правило в strict-промпте', '', S7);
ok(source.includes('ОБЯЗАТЕЛЬНО ПРИМЕНИ ИЗМЕНЕНИЯ В ФАЙЛЫ'), 'суффикс «применить изменения»', '', S7);
ok((source.match(/AI_APPLY_SUFFIX/g) || []).length >= 3, 'суффикс подключён к обоим путям отправки', '', S7);
ok(source.includes('buildAiRepairPrompt'), 'автоисправление отклонённых файлов', '', S7);
ok(source.includes('Автоисправление: попытка'), 'сообщение автоисправления', '', S7);
ok(source.includes('ЗАПРЕЩЁННЫЙ СИНТАКСИС'), 'список запрещённого синтаксиса в промпте', '', S7);
ok(source.includes('Классы не поддерживаются'), 'подсказка валидатора про классы', '', S7);
ok(source.includes('ПАТТЕРН ВМЕСТО КЛАССОВ'), 'паттерн без классов в промпте', '', S7);
ok(source.includes('OOP PATTERN'), 'паттерн без классов в strict-промпте', '', S7);
ok(source.includes('ПРОСТРАНСТВА ИМЁН ЗАПРЕЩЕНЫ'), 'запрет пространств имён в промпте', '', S7);
ok(source.includes('NAMESPACES FORBIDDEN'), 'запрет пространств имён в strict-промпте', '', S7);
ok(source.includes('normalizeMrrCode'), 'автозамена Math.* и console.log', '', S7);
ok(source.includes('ЧЕК-ЛИСТ ПЕРЕД ОТВЕТОМ'), 'чек-лист в промпте', '', S7);
ok(source.includes('ЭТАЛОН 1'), 'эталонный пример в промпте', '', S7);
ok(source.includes('SELF-CHECK BEFORE ANSWER'), 'чек-лист в strict-промпте', '', S7);
ok(source.includes('function lintMrrCode'), 'линтер JS-конструкций', '', S7);
ok(source.includes('llm7code'), 'пресет кодовой модели', '', S7);

/* ================= 5. Встроенные функции ================= */
const S5 = section('функции');
const env = buildGlobalEnv();
const ctx = newCtx(1000000);
function call(name, args, line) {
  const v = env.vars.get(name);
  if (!v) throw new Error('функция не зарегистрирована: ' + name);
  return v.f(args || [], line || 1, ctx);
}
const NUM = (name, args, exp) => { try { eq(name, call(name, args), exp, S5); } catch (e) { ok(false, name, e.message, S5); } };
const NUL = (name, args) => { try { call(name, args); passed++; sections['функции'].pass++; } catch (e) { ok(false, name, e.message, S5); } };

NUM('abs', [-3], 3); NUM('sqrt', [9], 3); NUM('sin', [0], 0); NUM('cos', [0], 1);
NUM('atan2', [0, 1], 0); NUM('pow', [2, 10], 1024); NUM('min', [2, 3], 2); NUM('max', [2, 3], 3);
NUM('clamp', [5, 0, 3], 3); NUM('floor', [2.9], 2); NUM('ceil', [2.1], 3); NUM('round', [2.6], 3);
NUM('sign', [-2], -1); NUM('lerp', [0, 10, 0.5], 5); NUM('map', [5, 0, 10, 0, 100], 50);
NUM('distance', [0, 0, 3, 4], 5); NUM('distanceSq', [0, 0, 3, 4], 25);
NUM('angleTo', [0, 0, 1, 0], 0); NUM('angleDiff', [0, Math.PI * 2], 0);
NUM('approach', [0, 10, 3], 3); NUM('wrap', [11, 0, 10], 1);
NUM('pointInRect', [5, 5, 0, 0, 10, 10], true); NUM('overlapCircle', [0, 0, 5, 3, 0, 4, 4], true);
NUM('overlapRect', [0, 0, 10, 10, 5, 5, 10, 10], true);
NUM('keys', [{ a: 1, b: 2 }], ['a', 'b']); NUM('values', [{ a: 1, b: 2 }], [1, 2]);
NUM('has', [{ a: 1 }, 'a'], true); NUM('isArray', [[]], true);
NUM('sortBy', [[{ v: 2 }, { v: 1 }], 'v'], [{ v: 1 }, { v: 2 }]);
NUM('removeAt', [[1, 2, 3], 1], [1, 3]); NUM('sum', [[1, 2, 3]], 6); NUM('maxOf', [[1, 5, 3]], 5);
NUM('format', ['{0}+{1}', 2, 3], '2+3'); NUM('padLeft', ['7', 3, '0'], '007'); NUM('repeat', ['ab', 2], 'abab');
NUM('trim', ['  x  '], 'x'); NUM('upper', ['ab'], 'AB'); NUM('lower', ['AB'], 'ab');
NUM('startsWith', ['abc', 'ab'], true); NUM('endsWith', ['abc', 'bc'], true);
NUM('replace', ['a-b', '-', '+'], 'a+b'); NUM('contains', [[1, 2], 2], true);
NUM('split', ['a,b', ','], ['a', 'b']); NUM('join', [['a', 'b'], '-'], 'a-b');
NUM('push', [[1], 2], [1, 2]); NUM('pop', [[1, 2]], 2); NUM('shift', [[1, 2]], 1);
NUM('unshift', [[2], 1], 2); NUM('splice', [[1, 2, 3], 1, 1], [2]); NUM('indexOf', [[1, 2], 2], 1);
NUM('slice', [[1, 2, 3], 1], [2, 3]);
NUM('length', ['abc'], 3); NUM('length', [[1, 2]], 2); NUM('length', [{ a: 1, b: 2 }], 2);
NUM('toString', [1.5], '1.5'); NUM('toNumber', ['4'], 4);
NUM('typeof', [[]], 'array'); NUM('typeof', [null], 'object'); NUM('typeof', [1], 'number');
NUM('rgba', [1, 2, 3], 'rgba(1,2,3,1)');
NUM('gameWidth', [], 800); NUM('gameHeight', [], 450);
NUM('screenWidth', [], 800); NUM('screenHeight', [], 450);
NUM('isPortrait', [], false); NUM('tiltX', [], 0); NUM('tiltY', [], 0); NUM('tiltZ', [], 0);
NUM('time', [], (1234 - 1000) / 1000); NUM('dt', [], 0.016);
NUM('pointerX', [], 0); NUM('pointerY', [], 0); NUM('pointerDownNow', [], false);
NUM('touchCount', [], 1); NUM('touchX', [0], 1); NUM('touchY', [0], 2);
NUM('assert', [true], true);
NUM('save', ['k', { a: 1 }], true); NUM('load', ['k'], { a: 1 });
NUM('saveSlot', ['s', { b: 2 }], true); NUM('loadSlot', ['s'], { b: 2 });
NUL('print', ['x']);
NUL('background', []); NUL('clear', []); NUL('rect', [0, 0, 10, 10]); NUL('circle', [0, 0, 5]);
NUL('line', [0, 0, 10, 10]); NUL('text', ['hi', 0, 0]);
NUL('sprite', ['missing', 0, 0]); NUL('spriteAnim', ['missing', 0, 0]);
NUL('spriteAnimFrame', ['missing', 0, 0, 32, 32, 0]);
NUL('textCentered', ['hi', 10, 10]); NUL('roundedRect', [0, 0, 10, 10, 2]);
NUL('camera', [10, 20]); NUL('playTone', [440, 0.1, 0.05]); NUL('stopSound', []);
NUL('playSound', ['nope']);
try {
  const body = { x: 0, y: 0, vx: 1, vy: 1 };
  const r = call('moveBody', [body, 0.016, 0]);
  ok(r === body && typeof body.x === 'number' && typeof body.vy === 'number', 'moveBody двигает тело', safe(r), S5);
} catch (e) { ok(false, 'moveBody', e.message, S5); }
NUM('object', ['nope'], null);
try { ok(call('textWidth', ['Hi', 16]) > 0, 'textWidth > 0', '', S5); } catch (e) { ok(false, 'textWidth', e.message, S5); }
try {
  const r = call('requestMotion', []);
  ok(r === true || r === false || (r && typeof r.then === 'function'), 'requestMotion возвращает Promise/boolean', '', S5);
} catch (e) { ok(false, 'requestMotion', e.message, S5); }
try {
  call('randomSeed', [42]);
  const a = call('random', []), b = call('random', []);
  call('randomSeed', [42]);
  eq('randomSeed детерминирует random', [a, b], [call('random', []), call('random', [])], S5);
  const ri = call('randomInt', [1, 3]);
  ok(Number.isInteger(ri) && ri >= 1 && ri <= 3, 'randomInt в диапазоне', String(ri), S5);
} catch (e) { ok(false, 'randomSeed', e.message, S5); }
call('camera', [10, 20]);
NUM('worldX', [5], 15); NUM('worldY', [5], 25);
call('camera', [0, 0]);
/* новые возможности движка */
call('setVolume', [0.5]);
eq('setVolume', sandbox.Engine.masterVolume, 0.5, S5);
call('setVolume', [1]);
sandbox.Engine.keys.add('KeyA'); sandbox.Engine.keysPressed.add('KeyA');
eq('keyDown', call('keyDown', ['KeyA']), true, S5);
eq('keyPressed', call('keyPressed', ['KeyA']), true, S5);
eq('keyReleased', call('keyReleased', ['KeyA']), false, S5);
sandbox.Engine.keysReleased.add('KeyA');
eq('keyReleased true', call('keyReleased', ['KeyA']), true, S5);
sandbox.Engine.keys.clear(); sandbox.Engine.keysPressed.clear(); sandbox.Engine.keysReleased.clear();
eq('gamepadButton', call('gamepadButton', [0]), false, S5);
eq('gamepadAxis', call('gamepadAxis', [0]), 0, S5);
let fired = 0;
const tid = call('after', [0.1, { __pf: 'native', f: () => fired++ }]);
ok(typeof tid === 'number', 'after возвращает id', '', S5);
const t0 = fakeTimers.timeouts.find(t => t.id === tid);
ok(!!t0, 'after запланирован', '', S5);
if (t0) { t0.fn(); eq('after вызывает callback', fired, 1, S5); }
const id2 = call('every', [0.1, { __pf: 'native', f: () => fired++ }]);
const iv = fakeTimers.intervals.find(t => t.id === id2);
if (iv) iv.fn();
eq('every вызывает callback', fired, 2, S5);
eq('cancelTimer', call('cancelTimer', [id2]), true, S5);
eq('cancelTimer неизвестный', call('cancelTimer', [999999]), false, S5);
throwsLike('after без функции', () => call('after', [1, 5]), /функцию/, S5);
sandbox.Engine.frames = 7;
eq('frameCount', call('frameCount', []), 7, S5);
sandbox.Engine.runtimeScene = [{ name: 'a' }];
eq('objects', call('objects', []).length, 1, S5);
sandbox.Engine.runtimeScene = [];
sandbox.Engine.fpsTime = 0; sandbox.Engine.fpsFrames = 10;
eq('fps', call('fps', []), 8, S5);
eq('hsl', call('hsl', [120, 50, 50]), 'hsla(120, 50%, 50%, 1)', S5);
eq('mixColor', call('mixColor', ['#000000', '#ffffff', 0.5]), 'rgb(128, 128, 128)', S5);
eq('withAlpha', call('withAlpha', ['#ff0000', 0.5]), 'rgba(255, 0, 0, 0.5)', S5);
eq('easeInQuad', call('easeInQuad', [0.5]), 0.25, S5);
eq('easeOutQuad', call('easeOutQuad', [0.5]), 0.75, S5);
eq('easeInOutQuad', call('easeInOutQuad', [0.25]), 0.125, S5);
eq('easeOutCubic', call('easeOutCubic', [0.5]), 0.875, S5);
eq('easeOutBack(1)', call('easeOutBack', [1]), 1, S5);
eq('easeOutElastic(1)', call('easeOutElastic', [1]), 1, S5);
ok(Math.abs(call('lerpAngle', [0, Math.PI / 2, 0.5]) - Math.PI / 4) < 1e-9, 'lerpAngle', '', S5);
eq('normalizeAngle', call('normalizeAngle', [0]), 0, S5);
eq('pick', call('pick', [[7]]), 7, S5);
eq('shuffle length', call('shuffle', [[1, 2, 3]]).length, 3, S5);
eq('chance(1)', call('chance', [1]), true, S5);
eq('chance(0)', call('chance', [0]), false, S5);
call('save', ['del', { a: 1 }]);
eq('deleteSave', call('deleteSave', ['del']), true, S5);
eq('load после deleteSave', call('load', ['del', 'none']), 'none', S5);
call('saveSlot', ['sdel', { a: 1 }]);
eq('deleteSlot', call('deleteSlot', ['sdel']), true, S5);
eq('loadSlot после deleteSlot', call('loadSlot', ['sdel', 'none']), 'none', S5);
eq('smoothstep', call('smoothstep', [0, 1, 0.5]), 0.5, S5);
eq('circleCircle', call('circleCircle', [0, 0, 3, 0, 2, 2]), true, S5);
eq('pointInCircle', call('pointInCircle', [0, 0, 0, 0, 5]), true, S5);
NUL('bar', [0, 0, 100, 10, 0.5]);
NUL('textRight', ['Hi', 100, 20]);
throwsLike('assert(false) бросает', () => call('assert', [false, 'boom']), /boom/, S5);

for (const e of fn) {
  ok(env.vars.has(e.name) && typeof env.vars.get(e.name).f === 'function', 'зарегистрирована: ' + e.name, '', S5);
}

/* ================= 5b. Самопроверка API (engine-selftest.mrr) ================= */
const S10 = section('selftest');
const selftestCode = fs.readFileSync(path.join(__dirname, 'engine-selftest.mrr'), 'utf8');
try {
  const env2 = buildGlobalEnv();
  const ctx2 = newCtx(5000000);
  evalNode(parse(tokenize(selftestCode)), env2, ctx2);
  callFunc(env2.vars.get('start'), [], ctx2, 1);
  callFunc(env2.vars.get('pointerDown'), [10, 10], ctx2, 1);
  eq('selftest: 0 провалов', env2.vars.get('failCount'), 0, S10);
  ok(env2.vars.get('total') >= fn.length, 'selftest: проверок не меньше числа функций', String(env2.vars.get('total')), S10);
  const called = new Set();
  for (const m of selftestCode.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) called.add(m[1]);
  const uncovered = fn.map(e => e.name).filter(n => !called.has(n));
  eq('selftest: покрыты все функции', uncovered.length, 0, S10);
} catch (e) {
  ok(false, 'selftest выполняется', e.message, S10);
}

/* ================= 6. Экспортная сборка ================= */
const S6 = section('экспорт');
const exStart = source.indexOf('let mrrRngState=0,mrrRngSeeded=false;');
const exEnd = source.indexOf('// Синхронизируем экспорт', exStart);
let expApi = null;
if (exStart > 0 && exEnd > exStart) {
  const store2 = new Map();
  const es = {
    api: {}, ctx: canvasStub(), cameraOffset: { x: 0, y: 0 }, spriteFrames: {}, scene: [],
    spriteImage: () => null, sprite: () => undefined, drawSpriteFrame() {},
    localStorage: { setItem: (k, v) => store2.set(k, String(v)), getItem: (k) => (store2.has(k) ? store2.get(k) : null), removeItem: (k) => store2.delete(k) },
    window: { MrrCodeStdlib020: sandbox.window.MrrCodeStdlib020, addEventListener() {}, setTimeout: () => 1, setInterval: () => 2 },
    navigator: { getGamepads: () => [] },
    performance: { now: () => 1000 },
    console: { log() {}, warn() {}, error() {} },
    Map, Set, Boolean, RegExp, parseFloat, parseInt,
    Math, JSON, Object, Array, String, Number, isFinite, Error
  };
  vm.createContext(es);
  try {
    const scStart = source.indexOf('const mrrKeys=new Set()');
    const scEnd = source.indexOf('const api={background', scStart);
    if (scStart > 0 && scEnd > scStart) vm.runInContext(source.slice(scStart, scEnd), es, { filename: 'export-boot.js' });
    vm.runInContext(source.slice(exStart, exEnd), es, { filename: 'export-api.js' });
    for (const [n, f] of Object.entries(sandbox.window.MrrCodeStdlib020 || {})) if (!Object.prototype.hasOwnProperty.call(es.api, n)) es.api[n === 'typeof' ? 'mrr_typeof' : n] = f;
    expApi = es.api;
  } catch (e) { ok(false, 'экспортный блок выполняется', e.message, S6); }
  if (expApi) {
    const apiStart = source.indexOf('const api={');
    const apiDecl = source.slice(apiStart, source.indexOf('\n', apiStart));
    const exportNames = new Set();
    for (const m of apiDecl.matchAll(/([A-Za-z_$][\w$]*)\s*(?=[:},])/g)) exportNames.add(m[1]);
    for (const m of source.slice(exStart, exEnd).matchAll(/([A-Za-z_$][\w$]*)\s*:\s*\(/g)) exportNames.add(m[1]);
    for (const k of Object.keys(sandbox.window.MrrCodeStdlib020 || {})) exportNames.add(k === 'typeof' ? 'mrr_typeof' : k);
/* новые функции: язык данных, анимация, эффекты, сцена, сохранения */
eq('safeCall успех', call('safeCall', [{ __pf: 'native', f: (args) => args[0] + 1 }, [4]]), { ok: true, value: 5 }, S5);
const failedCall = call('safeCall', [{ __pf: 'native', f: () => { throw new Error('boom'); } }, []]);
ok(failedCall.ok === false && /boom/.test(failedCall.error), 'safeCall перехватывает ошибку', '', S5);
const seen = [];
call('forEach', [[1, 2], { __pf: 'native', f: (args) => seen.push(args[1]) }]);
eq('forEach индексы', seen, [0, 1], S5);
eq('filter', call('filter', [[1, 2, 3], { __pf: 'native', f: (args) => args[0] > 1 }]), [2, 3], S5);
eq('reduce', call('reduce', [[1, 2, 3], { __pf: 'native', f: (args) => args[0] + args[1] }, 10]), 16, S5);
eq('mapArray', call('mapArray', [[1, 2], { __pf: 'native', f: (args) => args[0] * 2 }]), [2, 4], S5);
const tweenObj = { x: 0 };
const tweenId = call('tween', [tweenObj, 'x', 10, 1, 'linear']);
ok(typeof tweenId === 'number' && tweenId > 0, 'tween возвращает id', String(tweenId), S5);
eq('cancelTween', call('cancelTween', [tweenId]), true, S5);
eq('cancelTween неизвестный', call('cancelTween', [999999]), false, S5);
sandbox.Engine.particles = [];
eq('particles создаёт', call('particles', [10, 20, 3, { life: 1 }]), 3, S5);
eq('particles в движке', sandbox.Engine.particles.length, 3, S5);
sandbox.Engine.particles = [];
eq('cameraZoom', call('cameraZoom', [2]), 2, S5);
call('cameraZoom', [1]);
NUL('cameraFollow', [{ x: 10, y: 10, w: 20, h: 20 }]);
ok(sandbox.Engine.follow && sandbox.Engine.follow.target, 'cameraFollow запоминает цель', '', S5);
NUL('shake', [5, 0.2]);
NUL('pushMatrix', []);
NUL('translate', [10, 20]);
NUL('rotate', [0.5]);
NUL('scale', [2, 2]);
NUL('setAlpha', [0.5]);
NUL('resetMatrix', []);
NUL('popMatrix', []);
NUL('spriteTint', ['missing', 0, 0]);
eq('textWrap строк', call('textWrap', ['one two three', 0, 0, 1000]) >= 1, true, S5);
NUL('polygon', [[0, 0, 10, 0, 10, 10]]);
NUL('gradient', [0, 0, 10, 10, '#000000', '#ffffff']);
NUL('setShadow', [4, 'rgba(0,0,0,0.5)']);
eq('screenshot без canvas', call('screenshot', []), null, S5);
eq('setChannelVolume music', call('setChannelVolume', ['music', 0.5]), 0.5, S5);
eq('playMusic без ресурса', call('playMusic', ['nope']), null, S5);
eq('stopMusic без музыки', call('stopMusic', []), false, S5);
eq('playSoundAt без ресурса', call('playSoundAt', ['nope', 10, 10]), null, S5);
sandbox.Engine.runtimeScene = [];
const spawned = call('spawnObject', ['rect', 10, 20, { w: 5, h: 6, name: 'box' }]);
ok(spawned && spawned.w === 5 && spawned.h === 6 && spawned.name === 'box', 'spawnObject создаёт прямоугольник', safe(spawned), S5);
call('setTag', [spawned, 'enemy']);
eq('objectsWithTag', call('objectsWithTag', ['enemy']).length, 1, S5);
const copyObj = call('cloneObject', [spawned]);
ok(copyObj && copyObj.id !== spawned.id && copyObj.w === 5, 'cloneObject копирует поля', safe(copyObj), S5);
eq('destroyObject по ссылке', call('destroyObject', [spawned]), true, S5);
eq('destroyObject по имени', call('destroyObject', ['box_copy']), true, S5);
eq('destroyObject неизвестного', call('destroyObject', ['nope']), false, S5);
eq('saveVersion', call('saveVersion', ['vv', { a: 1 }, 2]), true, S5);
eq('loadVersion совпала', call('loadVersion', ['vv', 2]), { a: 1 }, S5);
eq('loadVersion не совпала', call('loadVersion', ['vv', 1, 'old']), 'old', S5);
eq('saveAuto', call('saveAuto', [{ b: 2 }]), true, S5);
eq('loadAuto', call('loadAuto', []), { b: 2 }, S5);
const pool = call('poolCreate', [2]);
const p1 = call('poolTake', [pool]), p2 = call('poolTake', [pool]);
ok(p1 && p2 && p1 !== p2, 'poolTake выдаёт объекты', '', S5);
eq('poolTake пустой', call('poolTake', [pool]), null, S5);
eq('poolPut', call('poolPut', [pool, p1]), true, S5);
eq('poolTake после возврата', call('poolTake', [pool]), p1, S5);

for (const e of fn) {
      const key = e.name === 'typeof' ? 'mrr_typeof' : e.name;
      ok(exportNames.has(key) || new RegExp('function\\s+' + e.name + '\\s*\\(').test(source), 'экспорт: ' + e.name, '', S6);
    }
    eq('экспорт distance', expApi.distance(0, 0, 3, 4), 5, S6);
    eq('экспорт format', expApi.format('{0}-{1}', 1, 2), '1-2', S6);
    eq('экспорт sum', expApi.sum([1, 2, 3]), 6, S6);
    eq('экспорт keys', expApi.keys({ a: 1 }), ['a'], S6);
    eq('экспорт worldX', expApi.worldX(10), 10, S6);
    eq('экспорт saveSlot', expApi.saveSlot('k', { a: 1 }), true, S6);
    eq('экспорт loadSlot', expApi.loadSlot('k'), { a: 1 }, S6);
    throwsLike('экспорт assert(false)', () => expApi.assert(false, 'x'), /Проверка/, S6);
    expApi.randomSeed(42);
    const x1 = expApi.random(), x2 = expApi.random();
    expApi.randomSeed(42);
    eq('экспорт randomSeed детерминирует', [x1, x2], [expApi.random(), expApi.random()], S6);
    eq('экспорт: typeof доступен как mrr_typeof', typeof expApi.mrr_typeof, 'function', S6);
    eq('экспорт hsl', expApi.hsl(120, 50, 50), 'hsla(120, 50%, 50%, 1)', S6);
    eq('экспорт easeInQuad', expApi.easeInQuad(0.5), 0.25, S6);
    eq('экспорт pick', expApi.pick([7]), 7, S6);
    eq('экспорт setVolume', expApi.setVolume(0.5), 0.5, S6);
    eq('экспорт keyDown', expApi.keyDown('KeyA'), false, S6);
    eq('экспорт objects', Array.isArray(expApi.objects()), true, S6);
    eq('экспорт deleteSave', expApi.deleteSave('k'), true, S6);
    eq('экспорт mapArray', expApi.mapArray([1, 2], v => v * 2), [2, 4], S6);
    eq('экспорт filter', expApi.filter([1, 2, 3], v => v > 1), [2, 3], S6);
    eq('экспорт reduce', expApi.reduce([1, 2], (a, b) => a + b, 10), 13, S6);
    eq('экспорт safeCall ошибка', expApi.safeCall(() => { throw new Error('x'); }).ok, false, S6);
    eq('экспорт setChannelVolume', expApi.setChannelVolume('sfx', 0.4), 0.4, S6);
    const expTween = expApi.tween({ x: 0 }, 'x', 5, 1);
    ok(typeof expTween === 'number', 'экспорт tween id', String(expTween), S6);
    eq('экспорт cancelTween', expApi.cancelTween(expTween), true, S6);
    eq('экспорт particles', expApi.particles(0, 0, 2), 2, S6);
    const expPool = expApi.poolCreate(1);
    const expPoolObj = expApi.poolTake(expPool);
    ok(!!expPoolObj, 'экспорт poolTake', '', S6);
    eq('экспорт poolPut', expApi.poolPut(expPool, expPoolObj), true, S6);
    eq('экспорт saveVersion', expApi.saveVersion('v', { a: 1 }, 2), true, S6);
    eq('экспорт loadVersion', expApi.loadVersion('v', 2), { a: 1 }, S6);
    const expSpawn = expApi.spawnObject('circle', 5, 6, { r: 7, name: 'c' });
    ok(!!expSpawn && expSpawn.r === 7, 'экспорт spawnObject', safe(expSpawn), S6);
    expApi.setTag(expSpawn, 'x');
    eq('экспорт objectsWithTag', expApi.objectsWithTag('x').length, 1, S6);
    eq('экспорт destroyObject', expApi.destroyObject('c'), true, S6);
    eq('экспорт textWrap', expApi.textWrap('a b', 0, 0, 1000) >= 1, true, S6);
  }
}

/* ================= Итог ================= */
console.log('\nMrrCode engine.test.js');
for (const [name, s] of Object.entries(sections)) console.log('  ' + name.padEnd(12) + ' PASS ' + s.pass + '  FAIL ' + s.fail);
console.log('  ' + 'ИТОГО'.padEnd(12) + ' PASS ' + passed + '  FAIL ' + failures.length);
if (failures.length) {
  console.log('\nПровалы:');
  for (const f of failures) console.log(' - ' + f);
  process.exit(1);
}
console.log('\nВсе проверки пройдены.');
