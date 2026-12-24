import { describe, expect, it } from 'vitest';
import { Board } from '../src/core/board';
import { dropped, fits, landings, nearest, reachable, rotated, topPose } from '../src/core/reach';
import { RULE_MINOS as M } from './fixtures/minos';
import { put } from './helpers';

const has = (ps: { x: number; y: number }[], x: number, y: number) => ps.some((p) => p.x === x && p.y === y);

describe('끌어서 갈 수 있는 자세', () => {
  it('빈 판 2×2 에서 O: 판 안 1 + 위로 두 줄 = 3 자세', () => {
    // O 의 아랫줄이 y=-1 인 자세(y=-2)가 가장 높다. y = -2, -1, 0
    const ps = reachable(new Board(2, 2), 'O-tube', { r: 0, x: 0, y: 0 }, M);
    expect(ps.map((p) => p.y).sort((a, b) => a - b)).toEqual([-2, -1, 0]);
    expect(ps[0]).toEqual({ r: 0, x: 0, y: 0 });
  });
  it('처마 밑으로 밀어 넣는다', () => {
    const b = new Board(8, 8);
    put(b, 'I-empty', 1, 0, 4); // 처마 (0,4)~(3,4)
    const ps = reachable(b, 'O-tube', { r: 0, x: 5, y: 0 }, M);
    expect(has(ps, 0, 6)).toBe(true);
    expect(has(ps, 0, 4)).toBe(false);
    expect(landings(b, 'O-tube', 0, M)).toContainEqual({ r: 0, x: 0, y: 6 });
  });
  it('판을 가로지르는 벽을 뚫고 지나가지 않는다', () => {
    const b = new Board(8, 8);
    put(b, 'I-empty', 1, 0, 4);
    put(b, 'I-empty', 1, 4, 4);
    const ps = reachable(b, 'O-tube', { r: 0, x: 3, y: 0 }, M);
    expect(Math.max(...ps.map((p) => p.y))).toBe(2);
    // 아래 있던 것은 위로 못 나온다
    expect(Math.min(...reachable(b, 'O-tube', { r: 0, x: 3, y: 6 }, M).map((p) => p.y))).toBe(5);
  });
  it('한 칸 틈으로는 O 가 못 들어가고 세로 I 는 들어간다', () => {
    const b = new Board(5, 8);
    put(b, 'I-empty', 1, 0, 4); // 틈 = 열 4
    expect(Math.max(...landings(b, 'O-tube', 0, M).map((p) => p.y))).toBe(2);
    expect(landings(b, 'I-tube', 1, M)).toContainEqual({ r: 1, x: 2, y: 4 }); // 열 4, 4~7행
  });
  it('고양이 칸은 막힘', () => {
    const b = new Board(4, 4);
    b.blocked.add(b.idx(0, 2));
    b.blocked.add(b.idx(1, 2));
    expect(fits(b, 'O-tube', { r: 0, x: 0, y: 1 }, M)).toBe(false);
    expect(dropped(b, 'O-tube', { r: 0, x: 0, y: -2 }, M).y).toBe(0);
  });
  it('막힌 자세에서는 빈 목록, null', () => {
    const b = new Board(4, 4);
    put(b, 'O-empty', 0, 0, 0);
    expect(reachable(b, 'O-tube', { r: 0, x: 0, y: 0 }, M)).toEqual([]);
    expect(nearest(b, 'O-tube', { r: 0, x: 0, y: 0 }, 1, 1, M)).toBeNull();
  });
});

describe('포인터에 가장 가까운 자세', () => {
  it('블록 한가운데 기준, 판 밖 포인터는 벽에 붙는다', () => {
    const b = new Board(8, 8);
    const from = { r: 0, x: 3, y: 0 };
    expect(nearest(b, 'O-tube', from, 2.2, 5.1, M)).toEqual({ r: 0, x: 1, y: 4 });
    expect(nearest(b, 'O-tube', from, -5, 99, M)).toEqual({ r: 0, x: 0, y: 6 });
    // 가로 I (상자 y=1 줄): (0..3,5) 의 한가운데 = (2, 5.5)
    expect(nearest(b, 'I-tube', { r: 0, x: 2, y: 0 }, 2, 5.5, M)).toEqual({ r: 0, x: 0, y: 4 });
  });
  it('벽 너머를 가리켜도 이쪽에 남는다', () => {
    const b = new Board(8, 8);
    put(b, 'I-empty', 1, 0, 4);
    put(b, 'I-empty', 1, 4, 4);
    expect(nearest(b, 'O-tube', { r: 0, x: 3, y: 0 }, 4, 7, M)).toEqual({ r: 0, x: 3, y: 2 });
  });
});

describe('회전과 처음 자세', () => {
  it('맨 위에서 돌려도 밀려나지 않는다', () => {
    // 가로 I (줄 0) → 시계: 상자 그대로, 세로 칸 열 2, 줄 -1~2
    expect(rotated(new Board(8, 8), 'I-tube', { r: 0, x: 2, y: -1 }, 1, M)).toEqual({ r: 1, x: 2, y: -1 });
  });
  it('벽에서는 킥', () => {
    // 세로 I 가 열 0 (r1, x=-2) → 반시계로 r0: 킥 (2,0) → x=0
    expect(rotated(new Board(8, 8), 'I-tube', { r: 1, x: -2, y: 2 }, -1, M)).toEqual({ r: 0, x: 0, y: 2 });
  });
  it('자리가 없으면 null', () => {
    const b = new Board(1, 8);
    expect(rotated(b, 'I-tube', { r: 1, x: -2, y: 2 }, 1, M)).toBeNull();
  });
  it('판 위 끝까지 올라가 돌려도 다시 움직일 수 있다', () => {
    const b = new Board(8, 8);
    const p = rotated(b, 'I-tube', { r: 1, x: 2, y: -4 }, 1, M)!; // 세로, 아래 칸이 -1
    expect(p.y).toBe(-3); // r2 의 칸은 상자 2줄 → 아래 칸 -1
    expect(reachable(b, 'I-tube', p, M).length).toBeGreaterThan(1);
  });
  it('처음 자세: 가운데 맨 윗줄, 막혔으면 판 위, 판보다 넓으면 null', () => {
    const b = new Board(8, 8);
    expect(topPose(b, 'I-tube', 0, M)).toEqual({ r: 0, x: 2, y: -1 });
    put(b, 'O-empty', 0, 3, 0);
    expect(topPose(b, 'I-tube', 0, M)).toEqual({ r: 0, x: 2, y: -2 });
    expect(topPose(new Board(2, 8), 'I-tube', 0, M)).toBeNull();
    expect(topPose(new Board(2, 8), 'I-tube', 1, M)).toEqual({ r: 1, x: -1, y: 0 });
  });
});
