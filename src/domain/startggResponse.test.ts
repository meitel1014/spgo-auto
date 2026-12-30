import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readStartggResponse } from './startggResponse';

const schema = z.object({ phase: z.object({ nodes: z.array(z.object({ id: z.string() })) }) });

describe('readStartggResponse', () => {
  it('形が合っていれば data を返す', () => {
    const data = { phase: { nodes: [{ id: 'a' }] } };
    expect(readStartggResponse(200, { data }, schema)).toEqual(data);
  });

  it('トークンが無効なときの HTTP 400 を、トークンの問題として伝える', () => {
    const body = { success: false, message: 'Invalid authentication token' };
    expect(() => readStartggResponse(400, body, schema)).toThrow('トークンが無効');
  });

  it('HTTP 401 と 403 も、トークンの問題として伝える', () => {
    expect(() => readStartggResponse(401, null, schema)).toThrow('トークンが無効');
    expect(() => readStartggResponse(403, null, schema)).toThrow('トークンが無効');
  });

  it('トークンと関係のない HTTP 400 は、start.gg の文言を添えて伝える', () => {
    expect(() => readStartggResponse(400, { message: 'Bad query' }, schema)).toThrow('HTTP 400 を返しました(Bad query)');
  });

  it('回数制限は、本文にトークンの語があっても回数制限として伝える', () => {
    const body = { success: false, message: 'Rate limit exceeded - api-token' };
    expect(() => readStartggResponse(429, body, schema)).toThrow('回数制限');
  });

  it('本文が読めない HTTP 502 は、番号だけを伝える', () => {
    expect(() => readStartggResponse(502, null, schema)).toThrow(/^start\.gg が HTTP 502 を返しました$/);
  });

  it('GraphQL のエラーは、最初の文言を伝える', () => {
    expect(() => readStartggResponse(200, { errors: [{ message: 'too complex' }] }, schema)).toThrow('start.gg のエラー: too complex');
  });

  it('形が合わないときは場所を日本語で伝え、詳しい内容は cause に残す', () => {
    const read = () => readStartggResponse(200, { data: { phase: { nodes: [{ id: 'a' }, { id: null }] } } }, schema);
    expect(read).toThrow('start.gg の応答を読み取れません(場所: phase.nodes.1.id)');
    try {
      read();
    } catch (error) {
      expect((error as Error).cause).toBeInstanceOf(z.ZodError);
    }
  });

  it('data がない応答も、読み取れないと伝える', () => {
    expect(() => readStartggResponse(200, null, schema)).toThrow('start.gg の応答を読み取れません');
  });
});
