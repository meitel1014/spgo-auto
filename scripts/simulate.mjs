import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:9090' },
    tables: { type: 'string', default: '1-16' },
    interval: { type: 'string', default: '125' },
    tokens: { type: 'string', default: path.resolve(import.meta.dirname, '../data/table-tokens.json') },
    duplicates: { type: 'boolean', default: false },
    'false-rate': { type: 'string', default: '0' },
    outage: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(`卓ごとの勝敗検出を模擬送信する。

  --url <URL>          送信先(既定: http://127.0.0.1:9090)
  --tables <範囲>      対象の卓。1-16 や 1,3,5(既定: 1-16)
  --interval <秒>      1 ゲームの間隔。「設定」の無視秒数より長くする(既定: 125)
  --tokens <パス>      卓トークンのファイル(既定: data/table-tokens.json)
  --duplicates         反映された検出の 6 秒後に同じ検出をもう一度送る
  --false-rate <0-1>   この割合の送信を誤検知として印を付ける(手で −1 する練習用)
  --outage <開始,長さ> 開始から指定秒の間、送信を止める(例: 300,120)`);
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const startedAt = Date.now();
const elapsed = () => Math.round((Date.now() - startedAt) / 1000);
const intervalMs = Number(values.interval) * 1000;
const falseRate = Number(values['false-rate']);
const outage = values.outage ? values.outage.split(',').map(Number) : null;
const tokens = JSON.parse(fs.readFileSync(values.tokens, 'utf-8'));

function parseTables(spec) {
  return spec.split(',').flatMap((part) => {
    const [from, to = from] = part.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

function inOutage() {
  return outage !== null && elapsed() >= outage[0] && elapsed() < outage[0] + outage[1];
}

function report(table, text) {
  console.log(`[${String(elapsed()).padStart(5)}s] 卓 ${String(table).padStart(2)}: ${text}`);
}

async function send(table, result) {
  const response = await fetch(`${values.url}/api/tables/${table}/result`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-table-token': tokens[String(table)] ?? '' },
    body: JSON.stringify({ result }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const LABEL = { alpha_win: 'アルファ勝ち', bravo_win: 'ブラボー勝ち' };
const REASON = { no_card: 'カード未設定', decided: '決着済み', cooldown: '無視秒数以内' };

async function runTable(table) {
  const stats = { accepted: 0, ignored: 0, skipped: 0, falsePositives: 0 };
  let waiting = false;
  await sleep(Math.random() * Math.min(intervalMs / 4, 10_000));
  for (;;) {
    const result = Math.random() < 0.5 ? 'alpha_win' : 'bravo_win';
    if (inOutage()) {
      stats.skipped++;
      report(table, `回線断の想定で送信しない(${LABEL[result]}。手で +1 する想定)`);
      await sleep(intervalMs);
      continue;
    }
    let outcome;
    try {
      outcome = await send(table, result);
    } catch (error) {
      report(table, `送信に失敗して終了(${error.message})`);
      return stats;
    }
    if (outcome.status === 'accepted') {
      stats.accepted++;
      waiting = false;
      const isFalse = Math.random() < falseRate;
      if (isFalse) stats.falsePositives++;
      report(table, `${LABEL[result]}を反映${isFalse ? '(誤検知の想定。手で −1 する)' : ''}`);
      if (values.duplicates) {
        await sleep(6000);
        const again = await send(table, result).catch((error) => ({ status: 'error', reason: error.message }));
        if (again.status === 'ignored') stats.ignored++;
        report(table, `二重検出を送信 → ${again.status === 'ignored' ? `無視(${REASON[again.reason]})` : again.status}`);
      }
      await sleep(intervalMs);
    } else if (outcome.reason === 'no_card') {
      report(table, stats.accepted > 0 ? '全カードを消化して終了' : 'カードが設定されていないので終了');
      return stats;
    } else {
      stats.ignored++;
      if (!waiting) report(table, `${REASON[outcome.reason]}のため、反映されるまで 5 秒おきに送り直す`);
      waiting = true;
      await sleep(5000);
    }
  }
}

const tables = parseTables(values.tables);
console.log(`送信先 ${values.url}、卓 ${tables.join(',')}、間隔 ${values.interval} 秒`);
const results = await Promise.all(tables.map(runTable));
console.log('\n卓  反映  無視  未送信  誤検知の想定');
tables.forEach((table, i) => {
  const s = results[i];
  console.log(
    `${String(table).padStart(2)}  ${String(s.accepted).padStart(4)}  ${String(s.ignored).padStart(4)}  ${String(s.skipped).padStart(6)}  ${String(s.falsePositives).padStart(4)}`,
  );
});
