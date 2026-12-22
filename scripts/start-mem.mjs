import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DB_FILE = 'nodecg.sqlite3';
const root = path.resolve(import.meta.dirname, '..');
const db = path.join(root, 'db');
const disk = path.join(root, 'db.disk');
const memory = '/dev/shm/spgo-auto-db';

function fail(message) {
  console.error(`[start:mem] ${message}`);
  process.exit(1);
}

function isSymlink(target) {
  return fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
}

function restore() {
  if (isSymlink(db)) fs.unlinkSync(db);
  if (fs.existsSync(disk) && !fs.existsSync(db)) fs.renameSync(disk, db);
}

if (!fs.existsSync('/dev/shm')) fail('/dev/shm がないため、データベースをメモリ上に置けません');

if (isSymlink(db)) {
  fs.unlinkSync(db);
} else if (fs.existsSync(db)) {
  if (fs.existsSync(disk)) fail('db と db.disk の両方があります。残すほうを決めて、もう一方を移動してください');
  fs.renameSync(db, disk);
}

fs.mkdirSync(memory, { recursive: true });
if (!fs.existsSync(path.join(memory, DB_FILE)) && fs.existsSync(path.join(disk, DB_FILE))) {
  fs.copyFileSync(path.join(disk, DB_FILE), path.join(memory, DB_FILE));
}
fs.symlinkSync(memory, db);
console.log(`[start:mem] データベースを ${memory} に置いて起動します(再起動やシャットダウンで消えます)`);

const child = spawn('nodecg', ['start'], { cwd: root, stdio: 'inherit' });
child.on('error', (error) => {
  restore();
  fail(`nodecg を起動できません: ${error.message}`);
});
child.on('exit', (code) => {
  restore();
  process.exit(code ?? 1);
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => child.kill(signal));
}
