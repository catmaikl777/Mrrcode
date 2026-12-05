/* Оболочка в духе VS Code. Скрипт ничего не пересоздаёт: он переносит существующие
   узлы (вкладки, статусы), поэтому все id, обработчики и состояние движка сохраняются.
   Раскладки разделов остаются прежними — меняется только каркас окна. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var wide = window.matchMedia('(min-width:1180px)');
  var NAMES = { game: 'Игра', code: 'Код', scene: 'Сцена', files: 'Файлы', ai: 'Агент', help: 'Справка' };

  function storage(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (_) { /* приватный режим — просто без сохранения */ }
    return null;
  }

  /* ---------- актив-бар ---------- */
  function ensureRail() {
    var rail = $('mrrActivityBar');
    if (!rail) {
      rail = document.createElement('div');
      rail.id = 'mrrActivityBar';
      rail.setAttribute('role', 'navigation');
      rail.setAttribute('aria-label', 'Разделы студии');
      document.body.appendChild(rail);
    }
    return rail;
  }

  function placeTabs() {
    var tabs = document.querySelector('.tabs');
    var rail = ensureRail();
    var header = document.querySelector('header');
    if (!tabs) return;
    if (wide.matches) {
      if (tabs.parentElement !== rail) rail.appendChild(tabs);
      tabs.setAttribute('aria-orientation', 'vertical');
    } else if (header) {
      if (tabs.parentElement !== header) header.insertBefore(tabs, header.querySelector('.run-controls') || null);
      tabs.setAttribute('aria-orientation', 'horizontal');
    }
  }

  function labelTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
      var label = btn.querySelector('.tab-label');
      var text = (label ? label.textContent : btn.getAttribute('aria-label') || '').trim();
      if (!text) text = NAMES[btn.dataset.tab] || '';
      if (text) btn.title = text;
    });
  }

  /* ---------- статус-строка ---------- */
  function ensureStatusBar() {
    var bar = $('mrrStatusBar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'mrrStatusBar';
    bar.className = 'mrr-status';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-label', 'Строка состояния');
    bar.innerHTML =
      '<div class="sb-group" id="sbLeft"></div>' +
      '<span class="sb-spacer"></span>' +
      '<div class="sb-group">' +
        '<button type="button" class="sb-item sb-btn" id="sbPalette" title="Палитра команд (Ctrl+K)">⌘ Палитра</button>' +
        '<span class="sb-item" id="sbSection" title="Текущий раздел">Код</span>' +
        '<span class="sb-item" id="sbApp" title="MrrCode Studio 0.2.0">MrrCode Studio</span>' +
      '</div>';
    document.body.appendChild(bar);

    var palette = $('sbPalette');
    if (palette) {
      palette.addEventListener('click', function () {
        if (typeof window.openCommandPalette === 'function') window.openCommandPalette();
        else if (typeof window.openCmd === 'function') window.openCmd();
      });
    }

    /* Кнопка палитры в заголовке окна, рядом с запуском. */
    var controls = document.querySelector('.run-controls');
    if (controls && !$('btnShellPalette')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnShellPalette';
      btn.className = 'btn ghost';
      btn.title = 'Палитра команд (Ctrl+K)';
      btn.setAttribute('aria-label', 'Палитра команд');
      btn.textContent = '⌘';
      btn.addEventListener('click', function () {
        if (typeof window.openCommandPalette === 'function') window.openCommandPalette();
      });
      controls.insertBefore(btn, controls.querySelector('#btnRun') || controls.firstChild);
    }
    return bar;
  }

  function moveStatusNodes() {
    var bar = ensureStatusBar();
    var left = $('sbLeft');
    var controls = document.querySelector('.run-controls');
    var save = $('saveStatus');
    var run = $('runStatus');
    if (!left || !controls) return;
    if (wide.matches) {
      if (save && save.parentElement !== left) left.appendChild(save);
      if (run && run.parentElement !== left) left.appendChild(run);
    } else {
      if (save && save.parentElement !== controls) controls.insertBefore(save, controls.firstChild);
      if (run && run.parentElement !== controls) controls.appendChild(run);
    }
    return bar;
  }

  function syncSection() {
    var el = $('sbSection');
    if (!el) return;
    var active = document.querySelector('.tab-btn.active');
    var key = active ? active.dataset.tab : (document.body.dataset.page || 'code');
    el.textContent = NAMES[key] || 'Код';
  }

  /* ---------- сворачивание панели проекта ---------- */
  function applySideCollapsed(collapsed) {
    var code = $('tab-code');
    if (!code) return;
    code.classList.toggle('mrr-side-collapsed', !!collapsed);
    var toggle = $('btnShellSide');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(!!collapsed));
      toggle.title = collapsed ? 'Показать панель проекта (Ctrl+B)' : 'Скрыть панель проекта (Ctrl+B)';
    }
  }

  function ensureSideToggle() {
    var toolbar = document.querySelector('#tab-code .code-toolbar');
    if (!toolbar || $('btnShellSide')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btnShellSide';
    btn.className = 'btn ghost';
    btn.title = 'Скрыть панель проекта (Ctrl+B)';
    btn.setAttribute('aria-label', 'Панель проекта');
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = '▤';
    btn.addEventListener('click', function () {
      var code = $('tab-code');
      var next = !(code && code.classList.contains('mrr-side-collapsed'));
      applySideCollapsed(next);
      storage('mrrcode-side-collapsed', next ? '1' : '0');
    });
    toolbar.appendChild(btn);
  }

  /* ---------- инициализация ---------- */
  function refresh() {
    placeTabs();
    labelTabs();
    moveStatusNodes();
    syncSection();
    ensureSideToggle();
  }

  refresh();
  if (wide.addEventListener) wide.addEventListener('change', refresh);
  else if (wide.addListener) wide.addListener(refresh);

  document.addEventListener('click', function (event) {
    var tab = event.target.closest && event.target.closest('.tab-btn');
    if (tab) setTimeout(syncSection, 0);
  });

  if (window.MutationObserver && document.body) {
    new MutationObserver(syncSection).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
  }

  applySideCollapsed(storage('mrrcode-side-collapsed') === '1');

  document.addEventListener('keydown', function (event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    var key = (event.key || '').toLowerCase();
    if (key === 'b' && wide.matches) {
      event.preventDefault();
      var code = $('tab-code');
      var next = !(code && code.classList.contains('mrr-side-collapsed'));
      applySideCollapsed(next);
      storage('mrrcode-side-collapsed', next ? '1' : '0');
    }
  });

  window.addEventListener('resize', function () { setTimeout(refresh, 60); });
  setTimeout(refresh, 300);
})();
