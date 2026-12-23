import fs from 'node:fs';
import path from 'node:path';
import { JWT } from 'google-auth-library';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { detectColumns, rowsToTeams, type SheetColumns } from '../domain/sheetColumns';
import type { SheetTeam } from '../schemas';

const CREDENTIALS_DIR = path.resolve(process.cwd(), 'data/credentials');
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];

function findKeyFile(): string {
  const file = fs.existsSync(CREDENTIALS_DIR)
    ? fs.readdirSync(CREDENTIALS_DIR).find((name) => name.endsWith('.json'))
    : undefined;
  if (!file) throw new Error('data/credentials/ にサービスアカウントの鍵 JSON がありません');
  return path.join(CREDENTIALS_DIR, file);
}

function createAuth(keyFile: string): JWT {
  // google-auth-library@10 は keyFile だけだと iss が空のまま署名するので、email を明示する
  const { client_email: email } = JSON.parse(fs.readFileSync(keyFile, 'utf-8')) as { client_email: string };
  return new JWT({ email, keyFile, scopes: SCOPES });
}

function extractSpreadsheetId(url: string): string {
  const match = /\/d\/([a-zA-Z0-9_-]+)/.exec(url);
  if (!match) throw new Error('スプレッドシートの URL から ID を読み取れません');
  return match[1];
}

export async function loadSheetTeams(ref: {
  url: string;
  sheetTitle: string;
}): Promise<{ teams: SheetTeam[]; columns: SheetColumns }> {
  const doc = new GoogleSpreadsheet(extractSpreadsheetId(ref.url), createAuth(findKeyFile()));
  await doc.loadInfo();
  const title = ref.sheetTitle.trim();
  const sheet = title ? doc.sheetsByTitle[title] : doc.sheetsByIndex[0];
  if (!sheet) {
    const available = Object.keys(doc.sheetsByTitle).join(' / ') || '(なし)';
    throw new Error(`シート「${title}」が見つかりません。利用可能なシート: ${available}`);
  }
  const rows = await sheet.getRows();
  const headers = sheet.headerValues ?? [];
  const columns = detectColumns(headers);
  const records = rows.map((row) => ({
    row: row.rowNumber,
    values: Object.fromEntries([columns.team, ...columns.players].map((header) => [header, String(row.get(header) ?? '')])),
  }));
  return { teams: rowsToTeams(records, columns), columns };
}
