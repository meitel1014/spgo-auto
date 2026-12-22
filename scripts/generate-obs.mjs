import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildCollection, dashboardUrl, parseCollection } from './lib/obs-collection.mjs';

const root = path.resolve(import.meta.dirname, '..');

const { values } = parseArgs({
  options: {
    template: { type: 'string' },
    url: { type: 'string' },
    key: { type: 'string', default: '' },
    tables: { type: 'string' },
    tokens: { type: 'string', default: path.join(root, 'data/table-tokens.json') },
    out: { type: 'string', default: path.join(root, 'obs/out') },
    assets: { type: 'string', default: 'C:/spgoauto' },
    'game-source': { type: 'string', default: 'Game' },
    'scene-pattern': { type: 'string', default: '' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help || !values.template || !values.url) {
  console.log(`ひな型のシーンコレクションから、卓ごとの配布物を生成する。

  --template <パス>       ひな型のシーンコレクション(必須)
  --url <URL>             各卓の PC から見たサーバーの URL。https:// から書く(必須)
  --key <キー>            NodeCG のキー。ログインを有効にしたサーバーで必要
  --tables <範囲>         対象の卓。1-16 や 1,3,5(既定: 設定ファイルの卓数ぶん)
  --tokens <パス>         卓トークンのファイル(既定: data/table-tokens.json)
  --out <フォルダー>      出力先(既定: obs/out)
  --assets <フォルダー>   各卓の PC で素材を置くフォルダー(既定: C:/spgoauto)
  --game-source <名前>    ゲーム映像のソース名(既定: Game)
  --scene-pattern <正規表現>  検出するシーン名の条件(既定: なし)`);
  process.exit(values.help ? 0 : 1);
}

function fail(message) {
  console.error(`エラー: ${message}`);
  process.exit(1);
}

function tableCountFromConfig() {
  const file = path.join(root, 'cfg/spgo-auto.json');
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')).tableCount ?? 16) : 16;
}

function parseTables(spec) {
  return spec.split(',').flatMap((part) => {
    const [from, to = from] = part.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

const baseUrl = values.url.replace(/\/+$/, '');
if (!/^https?:\/\//.test(baseUrl)) fail('--url は http:// か https:// から書いてください');
if (!fs.existsSync(values.tokens)) fail(`卓トークンのファイルがありません(${values.tokens})。サーバーを一度起動すると生成されます`);

if (typeof JSON.rawJSON !== 'function') fail('Node.js 22 以降で実行してください(数値の表記を保つ機能を使います)');
const template = parseCollection(fs.readFileSync(values.template, 'utf-8'));
const tokens = JSON.parse(fs.readFileSync(values.tokens, 'utf-8'));
const tables = parseTables(values.tables ?? `1-${tableCountFromConfig()}`);
const assetsDir = values.assets.replace(/[\\/]+$/, '').replaceAll('\\', '/');
const flagDir = path.join(root, 'obs/assets');
const bundled = new Set(fs.readdirSync(flagDir));

let summary = null;
for (const table of tables) {
  const token = tokens[String(table)];
  if (!token) fail(`卓 ${table} のトークンがありません。設定ファイルの卓数を確かめて、サーバーを起動し直してください`);
  const id = String(table).padStart(2, '0');
  const options = {
    baseUrl,
    table,
    token,
    key: values.key,
    assetsDir,
    gameSource: values['game-source'],
    scenePattern: values['scene-pattern'],
    name: `spgo-auto-table-${id}`,
  };
  const { collection, assets, warnings } = buildCollection(template, options);
  const dir = path.join(values.out, `table-${id}`);
  const assetsOut = path.join(dir, 'assets');
  fs.mkdirSync(assetsOut, { recursive: true });
  fs.writeFileSync(path.join(dir, `${options.name}.json`), `${JSON.stringify(collection, null, 4)}\n`);
  fs.writeFileSync(path.join(dir, `各卓設定-卓${id}.url`), `[InternetShortcut]\r\nURL=${dashboardUrl(options)}\r\n`);
  for (const file of assets.filter((name) => bundled.has(name))) {
    fs.copyFileSync(path.join(flagDir, file), path.join(assetsOut, file));
  }
  const missing = assets.filter((name) => !bundled.has(name));
  fs.writeFileSync(
    path.join(dir, '素材一覧.txt'),
    [
      `次のファイルを ${assetsDir}/ に置いてください。`,
      '',
      '同じフォルダーの assets/ に入っているもの:',
      ...assets.filter((name) => bundled.has(name)).map((name) => `  ${name}`),
      '',
      'ひな型が参照していて、別に用意するもの:',
      ...(missing.length ? missing.map((name) => `  ${name}`) : ['  (なし)']),
      '',
    ].join('\r\n'),
  );
  summary = { warnings, missing };
}

console.log(`${tables.length} 卓ぶんを ${values.out} に生成しました`);
console.log(`素材の置き場所: ${assetsDir}/`);
if (summary.missing.length) console.log(`別に用意する素材: ${summary.missing.join('、')}`);
for (const warning of summary.warnings) console.log(`注意: ${warning}`);
if (baseUrl.startsWith('http://')) {
  console.log('注意: URL が http:// です。本番では https:// の URL で生成し直してください');
}
