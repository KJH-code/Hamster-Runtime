import { describe, expect, it } from 'vitest';
import { parseLevel, type Level } from '../src/core/level';
import { Session } from '../src/core/session';
import { nextHint } from '../src/game/hint';
import raw from './fixtures/level2.json';

const level = parseLevel(raw);
const ask = (s: Session, l: Level = level) => {
  const fixed = new Set(new Session(l).board.placed.map((p) => p.uid));
  const mine = new Set(s.board.placed.map((p) => p.uid).filter((u) => !fixed.has(u)));
  return nextHint(l, s.board, mine, (x, y) => s.canEditPart(x, y));
};

describe('힌트', () => {
  it('빈 판이면 풀이의 첫 블록', () => {
    expect(ask(new Session(level))).toEqual({ t: 'mino', mino: level.solution!.minos[0] });
  });
  it('블록이 놓였으면 다음 부품, 다 놓였으면 없음', () => {
    const s = new Session(level);
    expect(s.load({ minos: level.solution!.minos, parts: [] }).ok).toBe(true);
    expect(ask(s)).toMatchObject({ t: 'part', part: { x: 0, y: 6, type: 'tramp' } });
    s.load(level.solution!);
    expect(ask(s)).toBeNull();
  });
  it('자리를 막은 내 블록을 가리킨다', () => {
    const s = new Session(level);
    // I 튜브를 바닥 왼쪽에 눕힌다 (회전 0 의 칸은 y+1 줄)
    expect(s.load({ minos: [{ id: 'I-tube', r: 0, x: 0, y: 6 }], parts: [] }).ok).toBe(true);
    expect(ask(s)).toEqual({ t: 'blockMino', uid: s.board.placed[0]!.uid });
  });
  it('하나뿐인 블록을 딴 데 놓았으면 그 블록을 가리킨다', () => {
    const s = new Session(level);
    s.load({ minos: [{ id: 'O-empty', r: 0, x: 5, y: 6 }], parts: [] });
    expect(ask(s)).toEqual({ t: 'blockMino', uid: s.board.placed[0]!.uid });
  });
  it('방향이 다르면 돌리라고, 부품을 딴 칸에 놓았으면 치우라고', () => {
    const s = new Session(level);
    const { minos } = level.solution!;
    s.load({ minos, parts: [{ x: 0, y: 6, type: 'tramp', dir: 'left' }] });
    expect(ask(s)).toMatchObject({ t: 'turn' });
    s.load({ minos, parts: [{ x: 1, y: 6, type: 'tramp', dir: 'right' }] });
    expect(ask(s)).toEqual({ t: 'blockPart', x: 1, y: 6 });
  });
  it('풀이가 다 놓였는데 남는 블록이 있으면 그것', () => {
    const s = new Session(level);
    s.load({ minos: [...level.solution!.minos, { id: 'I-tube', r: 0, x: 3, y: 6 }], parts: level.solution!.parts });
    const extra = s.board.placed.find((p) => p.defId === 'I-tube')!;
    expect(ask(s)).toEqual({ t: 'blockMino', uid: extra.uid });
  });
  it('풀이가 없는 판은 힌트도 없다', () => {
    const l = { ...level, solution: undefined };
    expect(ask(new Session(l), l)).toBeNull();
  });
});
