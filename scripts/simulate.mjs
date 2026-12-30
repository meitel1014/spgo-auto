import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { summarizeLatency } from './lib/latency.mjs';
import { parseStations } from './lib/stations.mjs';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:9090' },
    stations: { type: 'string' },
    interval: { type: 'string', default: '125' },
    tokens: { type: 'string', default: path.resolve(import.meta.dirname, '../data/station-tokens.json') },
    duplicates: { type: 'boolean', default: false },
    'false-rate': { type: 'string', default: '0' },
    outage: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(`Station ごとの勝敗検出を模擬送信する。

  --url <URL>          送信先(既定: http://127.0.0.1:9090)
  --stations <範囲>    対象の Station。1-31 や 1,3,5。範囲は奇数番号だけ(既定: トークンのある全 Station)
  --interval <秒>      1 ゲームの間隔。「設定」の無視秒数より長くする(既定: 125)
  --tokens <パス>      Station トークンのファイル(既定: data/station-tokens.json)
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

function inOutage() {
  return outage !== null && elapsed() >= outage[0] && elapsed() < outage[0] + outage[1];
}

function report(station, text) {
  console.log(`[${String(elapsed()).padStart(5)}s] Station ${String(station).padStart(2)}: ${text}`);
}

async function send(station, result, latencies) {
  const sentAt = performance.now();
  const response = await fetch(`${values.url}/api/stations/${station}/result`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-station-token': tokens[String(station)] ?? '' },
    body: JSON.stringify({ result }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const outcome = await response.json();
  latencies.push(performance.now() - sentAt);
  return outcome;
}

const LABEL = { alpha_win: 'アルファ勝ち', bravo_win: 'ブラボー勝ち' };
const REASON = { no_card: 'カード未設定', decided: '決着済み', cooldown: '無視秒数以内' };

async function runStation(station) {
  const stats = { accepted: 0, ignored: 0, skipped: 0, falsePositives: 0, latencies: [] };
  let waiting = false;
  await sleep(Math.random() * Math.min(intervalMs / 4, 10_000));
  for (;;) {
    const result = Math.random() < 0.5 ? 'alpha_win' : 'bravo_win';
    if (inOutage()) {
      stats.skipped++;
      report(station, `回線断の想定で送信しない(${LABEL[result]}。手で +1 する想定)`);
      await sleep(intervalMs);
      continue;
    }
    let outcome;
    try {
      outcome = await send(station, result, stats.latencies);
    } catch (error) {
      report(station, `送信に失敗して終了(${error.message})`);
      return stats;
    }
    if (outcome.status === 'accepted') {
      stats.accepted++;
      waiting = false;
      const isFalse = Math.random() < falseRate;
      if (isFalse) stats.falsePositives++;
      report(station, `${LABEL[result]}を反映${isFalse ? '(誤検知の想定。手で −1 する)' : ''}`);
      if (values.duplicates) {
        await sleep(6000);
        const again = await send(station, result, stats.latencies).catch((error) => ({ status: 'error', reason: error.message }));
        if (again.status === 'ignored') stats.ignored++;
        report(station, `二重検出を送信 → ${again.status === 'ignored' ? `無視(${REASON[again.reason]})` : again.status}`);
      }
      await sleep(intervalMs);
    } else if (outcome.reason === 'no_card') {
      report(station, stats.accepted > 0 ? '全カードを消化して終了' : 'カードが設定されていないので終了');
      return stats;
    } else {
      stats.ignored++;
      if (!waiting) report(station, `${REASON[outcome.reason]}のため、反映されるまで 5 秒おきに送り直す`);
      waiting = true;
      await sleep(5000);
    }
  }
}

const stations = values.stations
  ? parseStations(values.stations)
  : Object.keys(tokens)
      .map(Number)
      .sort((a, b) => a - b);
console.log(`送信先 ${values.url}、Station ${stations.join(',')}、間隔 ${values.interval} 秒`);
const results = await Promise.all(stations.map(runStation));
console.log('\nStation  反映  無視  未送信  誤検知の想定  応答の平均(ms)  応答の最大(ms)');
stations.forEach((station, i) => {
  const s = results[i];
  const { average, max } = summarizeLatency(s.latencies);
  console.log(
    `${String(station).padStart(7)}  ${String(s.accepted).padStart(4)}  ${String(s.ignored).padStart(4)}  ${String(s.skipped).padStart(6)}  ${String(s.falsePositives).padStart(12)}  ${average.padStart(14)}  ${max.padStart(14)}`,
  );
});
const total = summarizeLatency(results.flatMap((s) => s.latencies));
console.log(`応答時間(すべての Station): 平均 ${total.average} ms、最大 ${total.max} ms`);
