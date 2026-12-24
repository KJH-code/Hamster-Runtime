import { describe, expect, it } from 'vitest';
import * as M from '../src/core/maker';
import { daily2Level } from '../src/core/daily2';
import type { Level } from '../src/core/level';

const must = (e: M.Edit): M.Draft => {
  if (!e.ok) throw new Error(e.reason);
  return e.draft;
};
/** 검증된 판에서 초안을 만든다 */
function draftFrom(l: Level): M.Draft {
  return { w: l.w, h: l.h, queue: l.queue, bins: l.bins, cats: l.cats ?? [], seeds: l.seeds!, minos: l.fixed!.minos, parts: l.fixed!.parts, allowed: l.allowed };
}

describe('레벨 만들기', () => {
  const base = M.emptyDraft(8, 9);

  it('규칙에 어긋난 배치는 이유와 칸을 돌려주고 초안은 그대로', () => {
    const d = must(M.placeMino(base, { id: 'O-empty', r: 0, x: 2, y: 6 }));
    const before = JSON.stringify(d);
    const bad = [
      M.placeMino(d, { id: 'O-empty', r: 0, x: 2, y: 6 }),
      M.placeMino(d, { id: 'I-tube', r: 0, x: 7, y: 8 }),
      M.placeCat(d, 1, 6, 'left'),
      M.placeCat(d, 7, 0, 'left'),
      M.placePart(d, 0, 0, 'gear'),
      M.placePart(d, 2, 6, 'plug'),
      M.rotateAt(d, 0, 0),
      M.eraseAt(d, 0, 0),
      M.setGoal(d, 9, 'red', 1),
      M.setQueue(d, []),
      M.setQueue(d, Array.from({ length: 9 }, () => ({ color: 'red' as const, inject: 'left' as const }))),
      M.resize(d, 7, 9),
      M.resize(d, 8, 11),
    ];
    for (const e of bad) {
      expect(e.ok).toBe(false);
      if (!e.ok) expect(e.reason.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(d)).toBe(before);
  });

  it('블록·부품·고양이·씨앗을 놓고 돌리고 지운다', () => {
    let d = must(M.placeMino(base, { id: 'O-empty', r: 0, x: 2, y: 6 }));
    d = must(M.placePart(d, 2, 6, 'tramp'));
    d = must(M.rotateAt(d, 2, 6));
    expect(d.parts[0]!.dir).toBe('left');
    d = must(M.placeCat(d, 5, 4, 'left'));
    d = must(M.rotateAt(d, 6, 4));
    expect(d.cats[0]!.look).toBe('right');
    d = must(M.toggleSeed(d, 0, 0));
    d = must(M.toggleSeed(d, 1, 1));
    d = must(M.toggleSeed(d, 2, 2));
    expect(M.toggleSeed(d, 3, 3).ok).toBe(false);
    d = must(M.eraseAt(d, 0, 0));
    expect(d.seeds).toHaveLength(2);
    d = must(M.eraseAt(d, 2, 6)); // 부품 먼저
    expect(d.parts).toHaveLength(0);
    d = must(M.eraseAt(d, 2, 6));
    expect(d.minos).toHaveLength(0);
  });

  it('블록을 지우면 그 위 부품도 사라진다', () => {
    let d = must(M.placeMino(base, { id: 'O-empty', r: 0, x: 2, y: 6 }));
    d = must(M.placePart(d, 3, 7, 'gear'));
    d = must(M.eraseAt(d, 2, 6));
    expect(d.parts).toHaveLength(0);
  });

  it('크기를 줄이면 밖의 것은 치우고 바닥에 맞춘다', () => {
    let d = must(M.placeMino(M.emptyDraft(10, 10), { id: 'O-empty', r: 0, x: 8, y: 8 }));
    d = must(M.placeMino(d, { id: 'O-empty', r: 0, x: 0, y: 8 }));
    d = must(M.resize(d, 6, 7));
    expect(d.minos).toEqual([{ id: 'O-empty', r: 0, x: 0, y: 5 }]);
    expect(d.bins).toHaveLength(3);
  });

  it('해 보기 전에 고칠 것을 알려 준다', () => {
    expect(M.problems(base).map((p) => p.where)).toContain('seed');
    const d = must(M.setGoal(base, 0, 'red', 1));
    expect(M.problems(d).map((p) => p.where)).toContain('goal');
  });

  it('씨앗까지 먹고 깬 배치만 풀이가 된다. 고치면 풀이는 사라진다', () => {
    const level = daily2Level('2026-12-24', 'easy');
    const d = draftFrom(level);
    expect(M.problems(d)).toEqual([]);
    const ok = M.solve(d, level.solution!);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(M.toLevel(ok.draft).par).toBe(level.par);
    // 순서가 섞여도 놓을 수 있는 차례로
    const reversed = { minos: [...level.solution!.minos].reverse(), parts: [] };
    expect(M.solve(d, reversed).ok).toBe(true);
    expect(M.solve(d, { minos: [], parts: [] }).ok).toBe(false);
    const moved = M.toggleSeed(ok.draft, level.seeds![0]!.x, level.seeds![0]!.y);
    expect(moved.ok && moved.draft.solution).toBeFalsy();
  });
});
