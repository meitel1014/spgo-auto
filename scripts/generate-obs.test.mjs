import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const scripts = import.meta.dirname;
let root;

function run() {
  const args = ['--template', path.join(root, 'template.json'), '--url', 'https://example.test', '--stations', '1'];
  try {
    return { code: 0, output: execFileSync('node', [path.join(root, 'scripts/generate-obs.mjs'), ...args], { encoding: 'utf-8', stdio: 'pipe' }) };
  } catch (error) {
    return { code: error.status, output: error.stderr };
  }
}

function putFlags(...names) {
  fs.mkdirSync(path.join(root, 'obs/assets'), { recursive: true });
  for (const name of names) fs.writeFileSync(path.join(root, 'obs/assets', name), name);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'spgo-obs-'));
  fs.cpSync(path.join(scripts, 'lib'), path.join(root, 'scripts/lib'), { recursive: true });
  fs.copyFileSync(path.join(scripts, 'generate-obs.mjs'), path.join(root, 'scripts/generate-obs.mjs'));
  fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'data/station-tokens.json'), JSON.stringify({ 1: 'token' }));
  fs.writeFileSync(
    path.join(root, 'template.json'),
    JSON.stringify({ modules: { 'advanced-scene-switcher': {} }, sources: [{ id: 'browser_source', name: '対戦グラフィック', settings: {} }] }),
  );
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('generate-obs', () => {
  it('旗の参照画像を配布物に入れる', () => {
    putFlags('yellow_flag_1.png', 'blue_flag_1.png');
    expect(run().code).toBe(0);
    expect(fs.readdirSync(path.join(root, 'obs/out/station-01/assets')).sort()).toEqual(['blue_flag_1.png', 'yellow_flag_1.png']);
  });

  it('旗の参照画像のフォルダーがなければ、置き場所を伝えて止まる', () => {
    const { code, output } = run();
    expect(code).toBe(1);
    expect(output).toMatch(/^エラー: 旗の参照画像がありません\(yellow_flag_1\.png、blue_flag_1\.png\)/);
    expect(output).toContain('obs/assets/');
  });

  it('片方だけないときは、足りない画像の名前を挙げる', () => {
    putFlags('yellow_flag_1.png');
    const { code, output } = run();
    expect(code).toBe(1);
    expect(output).toContain('(blue_flag_1.png)');
    expect(fs.existsSync(path.join(root, 'obs/out'))).toBe(false);
  });
});
