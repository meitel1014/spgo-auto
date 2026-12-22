import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const TOKENS_PATH = path.resolve(process.cwd(), 'data/table-tokens.json');

export type TableTokens = Record<string, string>;

export function loadTableTokens(tableCount: number): TableTokens {
  const tokens: TableTokens = fs.existsSync(TOKENS_PATH)
    ? (JSON.parse(fs.readFileSync(TOKENS_PATH, 'utf-8')) as TableTokens)
    : {};
  let changed = false;
  for (let table = 1; table <= tableCount; table++) {
    if (!tokens[String(table)]) {
      tokens[String(table)] = randomBytes(24).toString('base64url');
      changed = true;
    }
  }
  if (changed) {
    fs.mkdirSync(path.dirname(TOKENS_PATH), { recursive: true });
    fs.writeFileSync(TOKENS_PATH, `${JSON.stringify(tokens, null, 2)}\n`, { mode: 0o600 });
  }
  return tokens;
}

export function tokenMatches(expected: string | undefined, given: unknown): boolean {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
