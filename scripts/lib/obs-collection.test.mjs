import { describe, expect, it } from 'vitest';
import { buildCollection, dashboardUrl, graphicUrl, parseCollection } from './obs-collection.mjs';

function template(overrides = {}) {
  return {
    name: 'base',
    modules: {
      'advanced-scene-switcher': {
        interval: 500,
        variables: [{ name: 'keep', saveAction: 1, value: 'x', defaultValue: '' }],
        macros: [
          {
            name: 'FinishDetect',
            conditions: [{ id: 'video', filePath: 'C:/Users/someone/Desktop/spgoauto/game_set.png' }],
          },
        ],
      },
    },
    sources: [
      { id: 'dshow_input', name: 'Game', settings: {} },
      { id: 'image_source', name: 'Frame', settings: { file: 'E:\\iroiro\\frame (2).png' } },
      { id: 'browser_source', name: '対戦グラフィック', settings: { url: 'about:blank', css: 'body{}' } },
    ],
    ...overrides,
  };
}

const options = {
  baseUrl: 'https://example.test',
  station: 7,
  token: 'secret-7',
  key: 'k&y',
  assetsDir: 'C:/spgoauto',
  gameSource: 'Game',
  scenePattern: '',
  name: 'spgo-auto-station-07',
};

function build(base = template(), extra = {}) {
  return buildCollection(base, { ...options, ...extra });
}

describe('buildCollection', () => {
  it('変数を設定し、既存の変数を残す', () => {
    const { collection } = build();
    const variables = collection.modules['advanced-scene-switcher'].variables;
    expect(variables.map((v) => [v.name, v.value])).toEqual([
      ['keep', 'x'],
      ['endpoint', 'https://example.test'],
      ['station', '7'],
      ['stationToken', 'secret-7'],
    ]);
  });

  it('勝利の検出マクロを 2 つ足し、既存のマクロには手を加えない', () => {
    const { collection } = build();
    const macros = collection.modules['advanced-scene-switcher'].macros;
    expect(macros.map((m) => m.name)).toEqual(['FinishDetect', 'アルファ勝利を送信', 'ブラボー勝利を送信']);
    expect(collection.modules['advanced-scene-switcher'].interval).toBe(500);
    const alpha = macros[1];
    expect(alpha.conditions).toHaveLength(1);
    expect(alpha.conditions[0]).toMatchObject({
      id: 'video',
      logic: 0,
      condition: 5,
      filePath: 'C:/spgoauto/yellow_flag_1.png',
      videoInputData: { source: { name: 'Game' } },
      patternMatchData: { threshold: { value: 0.97 }, useAlphaAsMask: true },
      areaData: { area: { x: { value: 524 }, y: { value: 434 }, width: { value: 270 }, height: { value: 204 } } },
    });
    expect(alpha.actions[0]).toMatchObject({
      id: 'http_v2',
      url: '${endpoint}/api/stations/${station}/result',
      method: 1,
      body: '{"result":"alpha_win"}',
      setHeaders: true,
      headers: [{ header: 'X-Station-Token' }, { header: '${stationToken}' }],
    });
    expect(macros[2].conditions[0]).toMatchObject({
      filePath: 'C:/spgoauto/blue_flag_1.png',
      areaData: { area: { x: { value: 1146 }, y: { value: 474 }, width: { value: 234 }, height: { value: 204 } } },
    });
    expect(macros[2].actions[0].body).toBe('{"result":"bravo_win"}');
  });

  it('生成し直しても、検出マクロと変数が重複しない', () => {
    const again = build(build().collection, { station: 8, token: 'secret-8' }).collection;
    const switcher = again.modules['advanced-scene-switcher'];
    expect(switcher.macros.map((m) => m.name)).toEqual(['FinishDetect', 'アルファ勝利を送信', 'ブラボー勝利を送信']);
    expect(switcher.variables.filter((v) => v.name === 'station').map((v) => v.value)).toEqual(['8']);
  });

  it('シーン名の条件を指定すると、映像の条件の前に置く', () => {
    const { collection } = build(template(), { scenePattern: 'Game.*' });
    const conditions = collection.modules['advanced-scene-switcher'].macros[1].conditions;
    expect(conditions.map((c) => [c.id, c.logic])).toEqual([
      ['scene', 0],
      ['video', 101],
    ]);
    expect(conditions[0].pattern).toBe('Game.*');
  });

  it('「対戦グラフィック」の URL を Station 用に書き換え、ほかの設定を残す', () => {
    const { collection, warnings } = build();
    const graphic = collection.sources.find((s) => s.name === '対戦グラフィック');
    expect(graphic.settings).toMatchObject({
      url: 'https://example.test/bundles/spgo-auto/graphics/battle.html?station=7&key=k%26y',
      css: 'body{}',
      shutdown: false,
      restart_when_active: false,
    });
    expect(warnings).toEqual([]);
  });

  it('「対戦グラフィック」がなければ BraceBracket を書き換えて警告する', () => {
    const base = template();
    base.sources[2].name = 'BraceBracket';
    const { collection, warnings } = build(base);
    expect(collection.sources[2].settings.url).toContain('battle.html?station=7');
    expect(warnings).toHaveLength(1);
  });

  it('書き換え先のブラウザソースがなければエラーにする', () => {
    const base = template();
    base.sources.pop();
    expect(() => build(base)).toThrow('対戦グラフィック');
  });

  it('ゲーム映像のソースがなければ警告する', () => {
    expect(build(template(), { gameSource: 'ゲーム映像' }).warnings).toHaveLength(1);
  });

  it('素材の絶対パスを共通のフォルダーに書き換え、必要な素材を列挙する', () => {
    const { collection, assets } = build();
    expect(collection.modules['advanced-scene-switcher'].macros[0].conditions[0].filePath).toBe('C:/spgoauto/game_set.png');
    expect(collection.sources[1].settings.file).toBe('C:/spgoauto/frame (2).png');
    expect(assets).toEqual(['blue_flag_1.png', 'frame (2).png', 'game_set.png', 'yellow_flag_1.png']);
  });

  it('ひな型そのものは書き換えない', () => {
    const base = template();
    build(base);
    expect(base.sources[2].settings.url).toBe('about:blank');
    expect(base.name).toBe('base');
  });
});

describe('parseCollection', () => {
  it('ひな型の小数の表記を、生成物でもそのまま保つ', () => {
    const base = template({ transition_duration: 300 });
    const text = JSON.stringify(base).replace('"interval":500', '"interval":500,"scale":{"x":1.0,"y":0.8399999737739563,"z":1e-05}');
    const { collection } = build(parseCollection(text));
    const output = JSON.stringify(collection);
    expect(output).toContain('"scale":{"x":1.0,"y":0.8399999737739563,"z":1e-05}');
    expect(output).toContain('"interval":500');
    expect(output).toContain('"transition_duration":300');
  });
});


describe('URL', () => {
  it('キーがなければ付けない', () => {
    expect(graphicUrl({ ...options, key: '' })).toBe('https://example.test/bundles/spgo-auto/graphics/battle.html?station=7');
    expect(dashboardUrl({ ...options, key: '' })).toBe(
      'https://example.test/bundles/spgo-auto/dashboard/station-settings.html?standalone=true&station=7',
    );
  });
});
