import { randomUUID } from 'node:crypto';

const ASS = 'advanced-scene-switcher';
export const GRAPHIC_SOURCE = '対戦グラフィック';
export const FALLBACK_SOURCE = 'BraceBracket';
const WINDOWS_PATH = /^[A-Za-z]:[\\/].*[\\/]([^\\/]+\.[A-Za-z0-9]+)$/;

const FLAGS = {
  alpha: { name: 'アルファ勝利を送信', file: 'yellow_flag_1.png', result: 'alpha_win', area: [524, 434, 270, 204] },
  bravo: { name: 'ブラボー勝利を送信', file: 'blue_flag_1.png', result: 'bravo_win', area: [1146, 474, 234, 204] },
};

export const FLAG_FILES = Object.values(FLAGS).map((flag) => flag.file);

const number = (value) => ({ value, type: 0 });
const duration = (seconds) => ({ value: number(seconds), unit: 0, version: 1 });
const segment = () => ({
  collapsed: false,
  varMappingExpanded: false,
  useCustomLabel: false,
  customLabel: '',
  enabled: true,
  version: 2,
  varMappings: [],
});
const noDuration = () => ({ time_constraint: 0, seconds: duration(0) });

function sceneCondition(pattern) {
  return {
    segmentSettings: segment(),
    id: 'scene',
    logic: 0,
    durationModifier: noDuration(),
    sceneSelection: { type: 0, name: '', canvasSelection: 'Main' },
    type: 60,
    pattern,
    useTransitionTargetScene: false,
    regexConfig: { enable: true, partial: false, options: 0 },
    version: 1,
  };
}

function videoCondition(flag, options, logic) {
  const [x, y, width, height] = flag.area;
  return {
    segmentSettings: segment(),
    id: 'video',
    logic,
    durationModifier: noDuration(),
    videoInputData: {
      type: 1,
      source: { type: 0, name: options.gameSource },
      sceneSelection: { type: 0, name: '', canvasSelection: 'Main' },
    },
    keepActive: false,
    condition: 5,
    filePath: `${options.assetsDir}/${flag.file}`,
    blockUntilScreenshotDone: true,
    brightnessThreshold: number(0.5),
    patternMatchData: {
      useForChangedCheck: false,
      threshold: number(0.97),
      useAlphaAsMask: true,
      matchMode: 1,
      version: 1,
    },
    objectMatchData: {
      modelPath: '../../data/obs-plugins/advanced-scene-switcher/res/cascadeClassifiers/haarcascade_frontalface_alt.xml',
      scaleFactor: number(1.1),
      minNeighbors: 3,
      minSize: { width: number(0), height: number(0), version: 1 },
      maxSize: { width: number(0), height: number(0), version: 1 },
      version: 2,
    },
    ocrData: {
      pattern: '',
      regexConfig: { enable: false, partial: true, options: 0 },
      tesseractBasePath: '../../data/obs-plugins/advanced-scene-switcher/res/ocr/',
      language: 'eng',
      useConfig: false,
      configFile: 'config.txt',
      textColor: { version: 1, type: 0, red: 0, green: 0, blue: 0 },
      colorThreshold: number(0.3),
      pageSegMode: 6,
      version: 3,
    },
    colorData: {
      color: { version: 1, type: 0, red: 0, green: 0, blue: 0 },
      colorThreshold: number(0.1),
      matchThreshold: number(0.8),
    },
    throttleEnabled: false,
    throttleCount: 3,
    areaData: {
      enabled: true,
      area: { x: number(x), y: number(y), width: number(width), height: number(height), version: 1 },
    },
  };
}

function winMacro(flag, options) {
  const conditions = options.scenePattern
    ? [sceneCondition(options.scenePattern), videoCondition(flag, options, 101)]
    : [videoCondition(flag, options, 0)];
  return {
    name: flag.name,
    group: false,
    pauseSaveBehavior: 0,
    pause: false,
    parallel: true,
    checkConditionsInParallel: false,
    actionTriggerMode: 1,
    onChange: true,
    skipExecOnStart: false,
    stopActionsIfNotDone: false,
    useShortCircuitEvaluation: true,
    useCustomConditionCheckInterval: false,
    customConditionCheckInterval: duration(0.3),
    dockSettings: {
      register: false,
      standaloneDock: true,
      dockWindow: 'Dock',
      hasRunButton: true,
      hasPauseButton: true,
      hasStatusLabel: false,
      highlightIfConditionsTrue: false,
      runButtonText: '実行',
      pauseButtonText: '一時停止',
      unpauseButtonText: '一時停止解除',
      conditionsTrueStatusText: '',
      conditionsFalseStatusText: '',
      dockId: `advss-macro-dock-${randomUUID()}`,
      version: 1,
    },
    macroActionConditionSplitterPosition: [{ pos: 205 }, { pos: 367 }],
    macroElseActionSplitterPosition: [{ pos: 335 }, { pos: 0 }],
    registerHotkeys: false,
    pauseHotkey: [],
    unpauseHotkey: [],
    togglePauseHotkey: [],
    conditions,
    actions: [
      {
        segmentSettings: segment(),
        id: 'http_v2',
        url: '${endpoint}/api/stations/${station}/result',
        contentType: 'application/json',
        body: JSON.stringify({ result: flag.result }),
        setHeaders: true,
        headers: [{ header: 'X-Station-Token' }, { header: '${stationToken}' }],
        setParams: false,
        params: [],
        method: 1,
        duration: duration(5),
      },
      {
        segmentSettings: segment(),
        id: 'wait',
        waitType: 0,
        version: 1,
        duration: duration(5),
        duration2: duration(0),
        condition: 0,
        strValue: '',
        numValue: number(0),
        regexConfig: { enable: false, partial: false, options: 0 },
        useTimeout: false,
        conditionTimeout: duration(0),
      },
    ],
    elseActions: [],
    inputVariables: [],
  };
}

export function parseCollection(text) {
  return JSON.parse(text, (_key, value, context) =>
    typeof value === 'number' && /[.eE]/.test(context.source) ? JSON.rawJSON(context.source) : value,
  );
}

function rewritePaths(node, assetsDir, found) {
  if (JSON.isRawJSON(node)) return node;
  if (typeof node === 'string') {
    const match = WINDOWS_PATH.exec(node);
    if (!match) return node;
    found.add(match[1]);
    return `${assetsDir}/${match[1]}`;
  }
  if (Array.isArray(node)) return node.map((item) => rewritePaths(item, assetsDir, found));
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, rewritePaths(value, assetsDir, found)]));
  }
  return node;
}

export function graphicUrl(options) {
  const key = options.key ? `&key=${encodeURIComponent(options.key)}` : '';
  return `${options.baseUrl}/bundles/spgo-auto/graphics/battle.html?station=${options.station}${key}`;
}

export function dashboardUrl(options) {
  const key = options.key ? `&key=${encodeURIComponent(options.key)}` : '';
  return `${options.baseUrl}/bundles/spgo-auto/dashboard/station-settings.html?standalone=true&station=${options.station}${key}`;
}

export function buildCollection(template, options) {
  const assets = new Set();
  const collection = rewritePaths(template, options.assetsDir, assets);
  const warnings = [];

  const switcher = collection.modules?.[ASS];
  if (!switcher) throw new Error('ひな型に高機能シーンスイッチャーの設定がありません');

  const managed = { endpoint: options.baseUrl, station: String(options.station), stationToken: options.token };
  switcher.variables = [
    ...(switcher.variables ?? []).filter((variable) => !(variable.name in managed)),
    ...Object.entries(managed).map(([name, value]) => ({ name, saveAction: 1, value, defaultValue: value })),
  ];

  const flags = Object.values(FLAGS);
  switcher.macros = [
    ...(switcher.macros ?? []).filter((macro) => !flags.some((flag) => flag.name === macro.name)),
    ...flags.map((flag) => winMacro(flag, options)),
  ];
  for (const flag of flags) assets.add(flag.file);

  const sources = collection.sources ?? [];
  if (!sources.some((source) => source.name === options.gameSource)) {
    warnings.push(`ゲーム映像のソース「${options.gameSource}」がひな型にありません。--game-source で指定してください`);
  }
  const browsers = sources.filter((source) => source.id === 'browser_source');
  let graphic = browsers.find((source) => source.name === GRAPHIC_SOURCE);
  if (!graphic) {
    graphic = browsers.find((source) => source.name === FALLBACK_SOURCE);
    if (!graphic) {
      throw new Error(`ひな型に「${GRAPHIC_SOURCE}」という名前のブラウザソースがありません`);
    }
    warnings.push(
      `「${GRAPHIC_SOURCE}」がないので「${FALLBACK_SOURCE}」の URL を書き換えました。シーン内の位置と切り抜きはひな型のままです`,
    );
  }
  graphic.settings = {
    ...graphic.settings,
    url: graphicUrl(options),
    width: 1920,
    height: 1080,
    shutdown: false,
    restart_when_active: false,
  };

  collection.name = options.name;
  return { collection, assets: [...assets].sort(), warnings };
}
