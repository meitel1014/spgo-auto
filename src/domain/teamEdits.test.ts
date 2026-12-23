import { describe, expect, it } from 'vitest';
import { applySheet } from './teamMatching';
import { applyTeamEdits, setTeamEdit } from './teamEdits';
import { makeBlock, makeTournament } from './testFixtures';

const tournament = makeTournament([makeBlock('b', 3)]);
const basePlayers = tournament.teams['b-1'].players;

describe('setTeamEdit', () => {
  it('チーム名の修正を保存する', () => {
    expect(setTeamEdit({}, 'b-1', { field: 'name', value: ' 新しい名前 ' })).toEqual({
      'b-1': { name: '新しい名前', players: [null, null, null, null] },
    });
  });

  it('プレイヤー名の修正を、その番号にだけ保存する', () => {
    const edits = setTeamEdit({}, 'b-1', { field: 'player', index: 2, value: 'さん' });
    expect(edits['b-1']).toEqual({ name: null, players: [null, null, 'さん', null] });
  });

  it('空の値や null を保存すると、その項目の修正を取り消す', () => {
    let edits = setTeamEdit({}, 'b-1', { field: 'name', value: '名前' });
    edits = setTeamEdit(edits, 'b-1', { field: 'player', index: 0, value: 'いち' });
    edits = setTeamEdit(edits, 'b-1', { field: 'name', value: '  ' });
    expect(edits['b-1']).toEqual({ name: null, players: ['いち', null, null, null] });
    expect(setTeamEdit(edits, 'b-1', { field: 'player', index: 0, value: null })).toEqual({});
  });

  it('ほかのチームの修正には触らない', () => {
    const edits = setTeamEdit({ 'b-2': { name: 'に', players: [] } }, 'b-1', { field: 'name', value: 'いち' });
    expect(edits['b-2']).toEqual({ name: 'に', players: [] });
  });
});

describe('applyTeamEdits', () => {
  it('修正した項目だけを置き換え、ほかは元の値を残す', () => {
    const edits = setTeamEdit(setTeamEdit({}, 'b-1', { field: 'name', value: '手動の名前' }), 'b-1', {
      field: 'player',
      index: 1,
      value: '手動の選手',
    });
    const applied = applyTeamEdits(tournament, edits);
    expect(applied.teams['b-1'].name).toBe('手動の名前');
    expect(applied.teams['b-1'].players).toEqual([basePlayers[0], '手動の選手', basePlayers[2], basePlayers[3]]);
    expect(applied.teams['b-2']).toEqual(tournament.teams['b-2']);
  });

  it('シートを読み直しても、修正が残る', () => {
    const edits = setTeamEdit({}, 'b-1', { field: 'name', value: '手動の名前' });
    const first = applyTeamEdits(applySheet(tournament, [], {}), edits);
    const reloaded = applyTeamEdits(applySheet(first, [{ row: 2, name: 'チームb-1', players: ['い', 'ろ', 'は', 'に'] }], {}), edits);
    expect(reloaded.teams['b-1']).toMatchObject({ name: '手動の名前', players: ['い', 'ろ', 'は', 'に'] });
  });

  it('修正を取り消すと、シートや start.gg の値に戻る', () => {
    const edits = setTeamEdit({}, 'b-1', { field: 'name', value: '手動の名前' });
    const edited = applyTeamEdits(applySheet(tournament, [], {}), edits);
    const cleared = setTeamEdit(edits, 'b-1', { field: 'name', value: null });
    expect(applyTeamEdits(applySheet(edited, [], {}), cleared).teams['b-1'].name).toBe('チームb-1');
  });

  it('選手が 4 人に満たないチームでも、修正した番号まで埋める', () => {
    const short = { ...tournament, teams: { ...tournament.teams, 'b-1': { ...tournament.teams['b-1'], players: ['a'] } } };
    const edits = setTeamEdit({}, 'b-1', { field: 'player', index: 2, value: 'c' });
    expect(applyTeamEdits(short, edits).teams['b-1'].players).toEqual(['a', '', 'c']);
  });
});
