/* MrrCode AI Studio — Tool Registry.
   Схемы инструментов для одной модели. Каждый вызов идёт в реальный MrrAIEngineBridge. */
(function () {
  'use strict';
  const M = (window.MrrAI = window.MrrAI || {});
  if (M.Tools) return;

  function B() { return M.Bridge; }

  const P = {
    str: (desc) => ({ type: 'string', description: desc }),
    num: (desc) => ({ type: 'number', description: desc }),
    bool: (desc) => ({ type: 'boolean', description: desc }),
    arr: (desc) => ({ type: 'array', items: { type: 'string' }, description: desc })
  };

  const DEFS = [
    /* --- планирование --- */
    { name: 'propose_plan', modes: 'all', desc: 'Показать пользователю краткий план и получить подтверждение перед изменениями. Вызывай первым для задач, меняющих проект.',
      params: { steps: { type: 'array', items: { type: 'string' }, description: 'Этапы работ, 2–8 пунктов' } }, required: ['steps'],
      run: async () => ({ ok: true, note: 'План обработан оркестратором.' }), control: 'plan' },

    /* --- проект --- */
    { name: 'project_info', modes: 'all', desc: 'Краткая информация о проекте: файлы, объекты, спрайты, версия API.',
      params: {}, run: () => B().projectInfo() },
    { name: 'get_project_summary', modes: 'all', desc: 'Компактная карта проекта: файлы, функции, объекты, ресурсы.',
      params: {}, run: () => B().getProjectSummary() },
    { name: 'list_files', modes: 'all', desc: 'Список файлов проекта с функциями и числом строк.',
      params: {}, run: () => B().listFiles() },
    { name: 'read_file', modes: ['code', 'design', 'qa', 'optimization', 'game', 'scene'], desc: 'Прочитать файл или диапазон строк.',
      params: { name: P.str('Имя файла .mrr'), startLine: P.num('Первая строка'), endLine: P.num('Последняя строка'), maxChars: P.num('Лимит символов') }, required: ['name'],
      run: (a) => B().readFile(a) },
    { name: 'create_file', modes: ['code', 'game'], desc: 'Создать новый .mrr файл с проверкой синтаксиса.',
      params: { name: P.str('Имя файла'), code: P.str('Полный код (MrrCode)'), open: P.bool('Открыть в редакторе') }, required: ['name', 'code'],
      run: (a) => B().createFile(a), mutating: true },
    { name: 'write_file', modes: ['code', 'game', 'optimization'], desc: 'Заменить файл целиком. Код проверяется до применения.',
      params: { name: P.str('Имя файла'), code: P.str('Полный новый код') }, required: ['name', 'code'],
      run: (a) => B().writeFile(a), mutating: true },
    { name: 'patch_file', modes: ['code', 'game', 'optimization'], desc: 'Точечно заменить уникальный фрагмент файла.',
      params: { name: P.str('Имя файла'), search: P.str('Точный фрагмент'), replace: P.str('Замена'), replaceAll: P.bool('Заменить все вхождения') }, required: ['name', 'search', 'replace'],
      run: (a) => B().patchFile(a), mutating: true },
    { name: 'delete_file', modes: ['code', 'game'], desc: 'Удалить файл (главный файл удалить нельзя).',
      params: { name: P.str('Имя файла') }, required: ['name'], run: (a) => B().deleteFile(a), mutating: true },
    { name: 'rename_file', modes: ['code', 'game'], desc: 'Переименовать файл и обновить импорты.',
      params: { name: P.str('Текущее имя'), to: P.str('Новое имя') }, required: ['name', 'to'], run: (a) => B().renameFile(a), mutating: true },
    { name: 'search_project', modes: 'all', desc: 'Поиск по всем файлам проекта.',
      params: { query: P.str('Текст или regex'), regex: P.bool('Regex'), caseSensitive: P.bool('Учитывать регистр'), limit: P.num('Лимит') }, required: ['query'],
      run: (a) => B().searchProject(a) },
    { name: 'find_symbol', modes: ['code', 'design', 'optimization', 'game', 'qa'], desc: 'Найти функцию/символ и места использования.',
      params: { name: P.str('Имя символа') }, required: ['name'], run: (a) => B().findSymbol(a) },
    { name: 'get_dependencies', modes: ['code', 'design', 'optimization', 'game'], desc: 'Импорты файла и кто его импортирует.',
      params: { file: P.str('Имя файла') }, required: ['file'], run: (a) => B().getDependencies(a) },
    { name: 'save_project', modes: ['code', 'game', 'scene', 'art'], desc: 'Сохранить проект в браузере.', params: {}, run: () => B().saveProject(), mutating: true },
    { name: 'list_projects', modes: 'all', desc: 'Список сохранённых проектов.', params: {}, run: () => B().listProjects() },
    { name: 'open_project', modes: ['game', 'code'], desc: 'Открыть сохранённый проект.', params: { name: P.str('Имя проекта') }, required: ['name'], run: (a) => B().openProject(a), mutating: true },

    /* --- API --- */
    { name: 'search_api', modes: 'all', desc: 'Найти реальные функции движка по смыслу. Используй перед написанием кода.',
      params: { query: P.str('Что нужно: прыжок, столкновение, звук…'), limit: P.num('Лимит') }, required: ['query'], run: (a) => B().searchApi(a) },
    { name: 'get_api', modes: 'all', desc: 'Точная сигнатура и ограничения функции движка.',
      params: { name: P.str('Имя функции') }, required: ['name'], run: (a) => B().getApi(a) },
    { name: 'validate_code', modes: 'all', desc: 'Проверить код или файл: синтаксис, неизвестные функции, аргументы, ресурсы.',
      params: { file: P.str('Имя файла'), code: P.str('Код для проверки') }, run: (a) => B().validateCode(a) },

    /* --- сцена --- */
    { name: 'scene_info', modes: 'all', desc: 'Объекты, слои и активный слой сцены.',
      params: {}, run: () => B().sceneInfo() },
    { name: 'add_object', modes: ['scene', 'game', 'design'], desc: 'Добавить объект сцены: rect, circle, text, tilemap.',
      params: { type: P.str('rect|circle|text|tilemap'), name: P.str('Имя'), x: P.num('X'), y: P.num('Y'), w: P.num('Ширина'), h: P.num('Высота'), r: P.num('Радиус'), text: P.str('Текст'), size: P.num('Размер шрифта'), color: P.str('Цвет'), layer: P.str('Слой'), solid: P.bool('Твёрдый') },
      required: ['type'], run: (a) => B().addObject(a), mutating: true },
    { name: 'update_object', modes: ['scene', 'game'], desc: 'Изменить свойства объекта (x, y, w, h, r, color, text, solid, tags…).',
      params: { name: P.str('Имя объекта'), props: { type: 'object', description: 'Свойства для изменения' } }, required: ['name', 'props'],
      run: (a) => B().updateObject(a), mutating: true },
    { name: 'move_object', modes: ['scene', 'game'], desc: 'Переместить объект.',
      params: { name: P.str('Имя'), x: P.num('X'), y: P.num('Y') }, required: ['name'], run: (a) => B().moveObject(a), mutating: true },
    { name: 'resize_object', modes: ['scene', 'game'], desc: 'Изменить размер или радиус объекта.',
      params: { name: P.str('Имя'), w: P.num('Ширина'), h: P.num('Высота'), r: P.num('Радиус') }, required: ['name'], run: (a) => B().resizeObject(a), mutating: true },
    { name: 'set_collision', modes: ['scene', 'game'], desc: 'Настроить твёрдость и теги столкновений объекта.',
      params: { name: P.str('Имя'), solid: P.bool('Твёрдый'), tags: P.arr('Теги') }, required: ['name'], run: (a) => B().setCollision(a), mutating: true },
    { name: 'delete_object', modes: ['scene', 'game'], desc: 'Удалить объект сцены.',
      params: { name: P.str('Имя') }, required: ['name'], run: (a) => B().deleteObject(a), mutating: true },
    { name: 'duplicate_object', modes: ['scene', 'game'], desc: 'Дублировать объект со смещением.',
      params: { name: P.str('Имя') }, required: ['name'], run: (a) => B().duplicateObject(a), mutating: true },
    { name: 'add_layer', modes: ['scene', 'game'], desc: 'Добавить слой сцены.',
      params: { name: P.str('Имя слоя') }, run: (a) => B().addLayer(a), mutating: true },
    { name: 'set_layer', modes: ['scene', 'game'], desc: 'Показать/скрыть или выбрать слой.',
      params: { name: P.str('Имя слоя'), visible: P.bool('Видимость'), active: P.bool('Сделать активным') }, required: ['name'], run: (a) => B().setLayer(a), mutating: true },

    /* --- ресурсы --- */
    { name: 'list_sprites', modes: ['art', 'game', 'scene', 'design', 'optimization'], desc: 'Список спрайтов и их сеток кадров.', params: {}, run: () => B().listSprites() },
    { name: 'generate_character', modes: ['art', 'game'], desc: 'Процедурно нарисовать персонажа и анимации (idle, walk, run, jump, attack, hurt, death, fly, shoot). Никаких внешних моделей.',
      params: { name: P.str('Базовое имя'), description: P.str('Описание персонажа'), kind: P.str('cat|slime|robot|knight|bird|plant|humanoid|auto'), palette: P.str('orange|cat|slate|mint|violet|crimson'), size: P.num('Размер кадра, 32–128'), animations: { type: 'array', items: { type: 'string' }, description: 'Список анимаций' } },
      required: ['name'], run: (a) => B().generateCharacter(a), mutating: true },
    { name: 'generate_animation', modes: ['art', 'game'], desc: 'Добавить одну анимацию к персонажу.',
      params: { name: P.str('Имя'), animation: P.str('idle|walk|run|jump|attack|hurt|death|fly|shoot'), kind: P.str('Тип существа'), palette: P.str('Палитра'), size: P.num('Размер') },
      required: ['name', 'animation'], run: (a) => B().generateAnimation(a), mutating: true },
    { name: 'generate_tiles', modes: ['art', 'game', 'scene'], desc: 'Процедурный тайлсет с вариантами.',
      params: { name: P.str('Имя'), theme: P.str('grass|stone|brick|water|lava'), tileSize: P.num('Размер тайла'), variants: P.num('Число вариантов') }, run: (a) => B().generateTiles(a), mutating: true },
    { name: 'generate_background', modes: ['art', 'game', 'scene'], desc: 'Процедурный фон сцены.',
      params: { name: P.str('Имя'), theme: P.str('night|sunset|forest|cave|ice'), width: P.num('Ширина'), height: P.num('Высота') }, run: (a) => B().generateBackground(a), mutating: true },
    { name: 'generate_icon', modes: ['art', 'game'], desc: 'Процедурная иконка интерфейса.',
      params: { name: P.str('Имя'), glyph: P.str('Символ'), palette: P.str('Палитра'), size: P.num('Размер') }, run: (a) => B().generateIcon(a), mutating: true },
    { name: 'delete_sprite', modes: ['art'], desc: 'Удалить спрайт.', params: { name: P.str('Имя') }, required: ['name'], run: (a) => B().deleteSprite(a), mutating: true },
    { name: 'set_sprite_grid', modes: ['art', 'game'], desc: 'Задать сетку кадров спрайта.',
      params: { name: P.str('Имя'), cols: P.num('Колонки'), rows: P.num('Строки') }, required: ['name', 'cols', 'rows'], run: (a) => B().setSpriteGrid(a), mutating: true },
    { name: 'open_sprite_editor', modes: ['art'], desc: 'Открыть встроенный пиксельный редактор спрайта.',
      params: { name: P.str('Имя') }, required: ['name'], run: (a) => B().openSpriteEditor(a) },
    { name: 'import_image', modes: ['art', 'game'], desc: 'Добавить изображение из data:image/... URL как спрайт проекта.',
      params: { name: P.str('Имя спрайта'), dataUrl: P.str('data:image/... URL') }, required: ['name', 'dataUrl'], run: (a) => B().importImageDataUrl(a), mutating: true },

    /* --- рантайм --- */
    { name: 'run_game', modes: ['qa', 'game', 'optimization', 'code'], desc: 'Запустить игру и получить первые ошибки/FPS.', params: {}, run: () => B().runGame() },
    { name: 'stop_game', modes: ['qa', 'game', 'optimization'], desc: 'Остановить игру.', params: {}, run: () => B().stopGame() },
    { name: 'restart_game', modes: ['qa', 'game'], desc: 'Перезапустить игру.', params: {}, run: () => B().restartGame() },
    { name: 'runtime_state', modes: ['qa', 'game', 'optimization', 'code'], desc: 'Реальное состояние: FPS, кадры, ошибки, объекты, координаты, обработчики.', params: {}, run: () => B().runtimeState() },
    { name: 'get_runtime_object', modes: ['qa', 'game', 'optimization'], desc: 'Координаты и коллизии объекта в работающей игре.',
      params: { name: P.str('Имя объекта') }, required: ['name'], run: (a) => B().getRuntimeObject(a) },
    { name: 'get_runtime_vars', modes: ['qa', 'game', 'optimization'], desc: 'Безопасно прочитать игровые переменные.',
      params: { names: P.arr('Имена переменных') }, run: (a) => B().getRuntimeVars(a) },
    { name: 'get_errors', modes: ['qa', 'code', 'optimization', 'game'], desc: 'Последние ошибки рантайма.', params: {}, run: (a) => B().getErrors(a) },
    { name: 'screenshot', modes: ['qa', 'art', 'game'], desc: 'Сделать скриншот игры.', params: {}, run: () => B().screenshot() },
    { name: 'analyze_screenshot', modes: ['qa', 'art', 'game'], desc: 'Отправить скриншот той же модели и получить визуальный разбор.',
      params: { question: P.str('Что проверить на экране') }, run: (a) => B().analyzeScreenshot(a) },

    /* --- тесты --- */
    { name: 'run_static_tests', modes: ['qa', 'code', 'optimization', 'game'], desc: 'Синтаксис, неизвестные функции, аргументы API, ресурсы, импорты.',
      params: { files: P.arr('Файлы (пусто — все)') }, run: (a) => M.Testing.staticAnalysis(a) },
    { name: 'run_runtime_tests', modes: ['qa', 'optimization', 'game'], desc: 'Запуск игры и сбор исключений/FPS.',
      params: { ms: P.num('Длительность проверки, мс'), keepRunning: P.bool('Оставить игру запущенной') }, run: (a) => M.Testing.runtimeTest(a) },
    { name: 'run_gameplay_tests', modes: ['qa', 'game'], desc: 'Проба движения, коллизий и ошибок на реальном рантайме.',
      params: { object: P.str('Объект игрока'), keepRunning: P.bool('Оставить игру запущенной') }, run: (a) => M.Testing.gameplayTest(a) },
    { name: 'run_scenario', modes: ['qa', 'game'], desc: 'Сценарный тест: шаги (pointer/wait/pump/key/restart) и проверки (object_moved, object_exists, var, no_errors, fps_min).',
      params: {
        steps: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' }, action: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, ms: { type: 'number' }, frames: { type: 'number' }, key: { type: 'string' } } }, description: 'Шаги сценария' },
        checks: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' }, name: { type: 'string' }, op: { type: 'string' }, value: {}, min: { type: 'number' }, exists: { type: 'boolean' } } }, description: 'Проверки результата' },
        keepRunning: P.bool('Оставить игру запущенной')
      }, run: (a) => M.Testing.runScenario(a) },
    { name: 'run_all_tests', modes: ['qa', 'game'], desc: 'Статика + рантайм + gameplay.', params: {}, run: (a) => M.Testing.runAll(a) }
  ];

  const MODES = {
    code: 'Программирование и отладка кода MrrCode.',
    art: 'Процедурная графика и анимации без внешних моделей.',
    scene: 'Сцены, слои, объекты и коллизии.',
    design: 'Анализ и проектирование без лишних изменений.',
    qa: 'Тестирование, скриншоты, ошибки, проверки.',
    optimization: 'Производительность и качество кода.',
    game: 'Полная сборка игры по описанию: проект, код, сцена, графика, тесты.'
  };
  const ALL = Object.keys(MODES);

  function modesOf(def) {
    if (def.modes === 'all') return ALL;
    return Array.isArray(def.modes) ? def.modes : ['code'];
  }

  const byName = new Map(DEFS.map((d) => [d.name, d]));

  function schema(def) {
    const properties = {};
    const required = def.required || [];
    for (const k of Object.keys(def.params || {})) properties[k] = def.params[k];
    return {
      type: 'function',
      function: {
        name: def.name,
        description: def.desc,
        parameters: { type: 'object', properties, required }
      }
    };
  }

  const T = { DEFS, MODES, ALL };
  T.forMode = function (mode) {
    return DEFS.filter((d) => modesOf(d).indexOf(mode) >= 0);
  };
  T.schemas = function (mode) {
    return T.forMode(mode).map(schema);
  };
  T.get = function (name) { return byName.get(name) || null; };
  T.allowed = function (name, mode) {
    const d = byName.get(name);
    return !!d && modesOf(d).indexOf(mode) >= 0;
  };
  T.isMutating = function (name) {
    const d = byName.get(name);
    return !!(d && (d.mutating || d.control));
  };
  T.describe = function (mode) {
    return T.forMode(mode).map((d) => '- ' + d.name + ': ' + d.desc).join('\n');
  };

  T.run = async function (name, args, context) {
    const def = byName.get(String(name));
    if (!def) return { ok: false, error: 'Инструмент «' + name + '» не существует.' };
    const mode = context && context.mode;
    if (mode && !T.allowed(name, mode)) return { ok: false, error: 'Инструмент «' + name + '» недоступен в режиме ' + mode + '.' };
    const started = performance.now();
    try {
      const result = await def.run(args || {}, context || {});
      return Object.assign({ ok: true }, result, { _tool: name, _ms: Math.round(performance.now() - started) });
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e), _tool: name, _ms: Math.round(performance.now() - started) };
    }
  };

  M.Tools = T;
})();
