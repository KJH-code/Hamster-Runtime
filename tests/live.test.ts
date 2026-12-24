import { describe, expect, it } from 'vitest';
import { Board } from '../src/core/board';
import type { HamTrace, LiveEvent } from '../src/core/contract';
import type { Level } from '../src/core/level';
import { computeLinks } from '../src/core/links';
import { evaluate, gearCells } from '../src/core/live';
import { partRuleError } from '../src/core/parts';
import { E, N, S, W, type SwitchState } from '../src/core/types';
import { live, part, put, sw } from './helpers';

type Q = Level['queue'];
const red: Q[number] = { color: 'red', inject: 'left' };
const blue: Q[number] = { color: 'blue', inject: 'left' };

/** 단계를 "x,y모드첫글자" 로 (r 튜브, f 낙하, l 비행, j 점프) */
const path = (h: HamTrace) => h.steps.map((s) => `${s.x},${s.y}${s.mode === 'fly' ? 'l' : s.mode[0]}`);
const events = (h: HamTrace): LiveEvent[] => h.steps.flatMap((s) => s.events);
const first = (b: Board, lv: Level) => evaluate(b, lv).hams[0]!;
const homes = (b: Board, lv: Level) => evaluate(b, lv).hams.map((h) => h.bin);

describe('즉시 굴러감', () => {
  it('빈 판: 곧장 떨어져 집에 온다 (마지막 단계 y = 판 높이)', () => {
    const r = evaluate(new Board(4, 3), live(4, 3));
    expect(path(r.hams[0]!)).toEqual(['0,-1f', '0,0f', '0,1f', '0,2f', '0,3f']);
    expect(r.hams[0]).toMatchObject({ outcome: 'home', why: null, blame: null, bin: 0, index: 0, color: 0, kind: 'normal' });
    expect(r.hams[0]!.steps[4]!.events).toEqual([{ t: 'home', bin: 0 }]);
    expect(r).toMatchObject({ home: 1, total: 1, cleared: true, bins: [[1, 0], [0, 0]] });
  });
  it('튜브를 나와 엉뚱한 집에 떨어지면 튜브 끝에서 기다린다. 뒤 마리는 없다', () => {
    const b = new Board(8, 8);
    put(b, 'L-tube', 0, 0, 0); // (0,0)(0,1)(0,2)(1,2) → 동쪽으로 나가 열 2 = 집 1
    const goal = { red: 0, blue: 0 };
    const r = evaluate(b, live(8, 8, { queue: [red, red], bins: [{ red: 2, blue: 0 }, goal, goal, goal] }));
    expect(r.hams).toHaveLength(1);
    expect(r).toMatchObject({ home: 0, total: 2, cleared: false });
    const h = r.hams[0]!;
    expect(h).toMatchObject({ outcome: 'wait', why: 'wrongHome', bin: 1, waitAt: 4, blame: { x: 2, y: 8 } });
    expect(h.steps[4]).toMatchObject({ x: 1, y: 2, mode: 'roll' });
    expect(h.steps[11]).toMatchObject({ x: 2, y: 8 }); // 실패한 마지막 단계까지
    expect(h.steps).toHaveLength(12);
    expect(events(h)).toEqual([]);
  });
  it('목표 수를 넘으면 wrongHome, 튜브에 든 적이 없으면 투입구에서 기다린다', () => {
    const r = evaluate(new Board(4, 3), live(4, 3, { queue: [red, blue, red], bins: [{ red: 1, blue: 1 }, { red: 0, blue: 0 }] }));
    expect(r.hams.map((h) => h.outcome)).toEqual(['home', 'home', 'wait']);
    expect(r.hams[2]).toMatchObject({ why: 'wrongHome', waitAt: 0, index: 2 });
    expect(r.bins).toEqual([[1, 1], [0, 0]]); // 못 온 마리는 세지 않는다
  });
  it('튜브 밖에서 부딪힘 / 튜브 끝 바로 앞이 막힘 / 판 옆으로 나감', () => {
    const b = new Board(8, 8);
    put(b, 'L-tube', 0, 0, 0);
    put(b, 'I-tube', 1, 2, 5); // (2,5)~(5,5): 옆으로만 열림
    expect(first(b, live(8, 8))).toMatchObject({ why: 'block', waitAt: 4, blame: { x: 2, y: 5 } });
    put(b, 'I-tube', 0, 2, 1); // (2,1)~(2,4) 중간 칸 (2,2) 가 바로 앞
    expect(first(b, live(8, 8))).toMatchObject({ why: 'block', waitAt: 4, blame: { x: 2, y: 2 } });
    const e = new Board(2, 5);
    put(e, 'L-tube', 0, 0, 0); // (1,2) 의 동쪽 = 판 밖
    expect(first(e, live(2, 5))).toMatchObject({ why: 'edge', waitAt: 4, blame: { x: 2, y: 2 } });
  });
  it('오른쪽 투입: 튜브를 타고 왼쪽 집까지', () => {
    const b = new Board(8, 8);
    put(b, 'L-tube', 3, 5, 3); // (7,3) 위로 열림 → (7,4)(6,4)(5,4)
    put(b, 'I-tube', 1, 1, 4); // (4,4)…(1,4) → (0,4) 낙하
    expect(first(b, live(8, 8, { queue: [{ color: 'red', inject: 'right' }] }))).toMatchObject({ outcome: 'home', bin: 0, inject: 'right' });
  });
  it('스위치 없는 분기점 = junction, 그 칸에서 기다린다', () => {
    const b = new Board(8, 8);
    put(b, 'I-tube', 0, 0, 0);
    put(b, 'I-tube', 0, 0, 4);
    put(b, 'I-tube', 1, 1, 3); // (0,3) = 북·동·남
    expect(first(b, live(8, 8))).toMatchObject({ why: 'junction', waitAt: 4, blame: { x: 0, y: 3 } });
  });
  it('루프: 같은 상태가 되풀이되기 직전 칸', () => {
    const b = new Board(4, 8);
    put(b, 'O-tube', 0, 0, 5); // U자: (0,5)(0,6)(1,6)(1,5)
    const h = first(b, live(4, 8));
    // 1~5 낙하, 6~9 튜브, 10 (1,4), 11~14 거꾸로, 15 = (0,4) 낙하 = 5 와 같음
    expect(h.steps).toHaveLength(16);
    expect(h).toMatchObject({ why: 'loop', waitAt: 14, blame: { x: 0, y: 4 } });
    expect(h.steps[14]).toMatchObject({ x: 0, y: 5, mode: 'roll' });
  });
  it('판과 부품을 바꾸지 않고, 두 번 불러도 같다', () => {
    const b = plugged();
    const lv = live(6, 8, { queue: [{ ...red, kind: 'big' }] });
    const a = evaluate(b, lv);
    expect(b.partAt(0, 3)).toEqual({ type: 'plug' });
    expect(evaluate(b, lv)).toEqual(a);
  });
});

describe('씨앗', () => {
  it('낙하·튜브에서 먹고, 대기 지점 뒤의 씨앗은 안 먹는다', () => {
    const b = new Board(8, 8);
    put(b, 'L-tube', 0, 0, 1); // (0,1)(0,2)(0,3)(1,3) → 열 2
    const seeds = [{ x: 0, y: 0 }, { x: 1, y: 3 }, { x: 2, y: 6 }];
    const ok = evaluate(b, live(8, 8, { seeds }));
    expect([...ok.seeds].sort()).toEqual([0, 1, 2]);
    expect(ok.hams[0]!.steps[1]!.events).toEqual([{ t: 'seed', x: 0, y: 0 }]);
    const none = { red: 0, blue: 0 };
    const bad = evaluate(b, live(8, 8, { seeds, bins: [none, none, none, none] }));
    expect([...bad.seeds].sort()).toEqual([0, 1]);
    expect(events(bad.hams[0]!).filter((e) => e.t === 'seed')).toHaveLength(2);
  });
  it('투입구에서 기다리면 낙하 중 지나간 씨앗도 못 먹는다', () => {
    const b = new Board(4, 6);
    put(b, 'I-tube', 1, 0, 3);
    expect(evaluate(b, live(4, 6, { seeds: [{ x: 0, y: 1 }] })).seeds.size).toBe(0);
  });
  it('빈칸 블록으로 덮으면 못 먹고, 같은 씨앗은 한 번만', () => {
    const b = new Board(4, 4);
    const lv = live(4, 4, { queue: [red, red], seeds: [{ x: 0, y: 2 }] });
    const r = evaluate(b, lv);
    expect(r.hams.map((h) => events(h).filter((e) => e.t === 'seed').length)).toEqual([1, 0]);
    put(b, 'O-empty', 0, 0, 2);
    expect(evaluate(b, lv)).toMatchObject({ cleared: true });
    expect(evaluate(b, lv).seeds.size).toBe(0);
  });
  it('점프·비행 중에도 먹는다', () => {
    const b = trampoline();
    expect([...evaluate(b, live(8, 8, { seeds: [{ x: 1, y: 4 }, { x: 2, y: 4 }] })).seeds].sort()).toEqual([0, 1]);
    expect([...evaluate(cannon(), live(8, 8, { seeds: [{ x: 5, y: 1 }] })).seeds]).toEqual([0]);
  });
});

describe('고양이', () => {
  const withCat = (x: number, look: 'left' | 'right' | 'both', inject: 'left' | 'right') =>
    live(8, 8, { cats: [{ x, y: 5, look }], queue: [{ color: 'red', inject }] });
  it('보는 쪽에서만 막힌다 (왼쪽 / 오른쪽 / 양쪽)', () => {
    const b = new Board(8, 8);
    const run = (look: 'left' | 'right' | 'both') => (['left', 'right'] as const).map((s) => first(b, withCat(3, look, s)).why);
    expect(run('left')).toEqual(['cat', null]);
    expect(run('right')).toEqual([null, 'cat']);
    expect(run('both')).toEqual(['cat', 'cat']);
    expect(first(b, withCat(3, 'left', 'left'))).toMatchObject({ waitAt: 0, blame: { x: 0, y: 5 } });
  });
  it('블록이 시선을 막는다 (빈칸 블록도)', () => {
    const b = new Board(8, 8);
    put(b, 'O-empty', 0, 1, 5);
    expect(first(b, withCat(3, 'left', 'left')).outcome).toBe('home');
  });
  it('튜브 안은 안전하고, 튜브에서 나오다 보이면 튜브 끝에서 기다린다', () => {
    const b = new Board(8, 8);
    put(b, 'I-tube', 0, 0, 4); // (0,5) 를 튜브로 지나 바닥으로
    expect(first(b, withCat(3, 'left', 'left')).outcome).toBe('home');
    const c = new Board(8, 8);
    put(c, 'I-tube', 0, 0, 1); // (0,1)~(0,4) → (0,5) 로 나오려 함
    expect(first(c, withCat(3, 'left', 'left'))).toMatchObject({ why: 'cat', waitAt: 5, blame: { x: 0, y: 5 } });
  });
  it('안 보고 있어도 몸에 닿으면 막힌다 (가로 2칸 모두)', () => {
    const b = new Board(8, 8);
    expect(first(b, withCat(0, 'right', 'left'))).toMatchObject({ why: 'cat', blame: { x: 0, y: 5 } });
    expect(first(b, withCat(6, 'left', 'right'))).toMatchObject({ why: 'cat', blame: { x: 7, y: 5 } });
  });
  it('비행·점프로 들어가도 막힌다', () => {
    expect(first(cannon(), live(8, 8, { cats: [{ x: 5, y: 1, look: 'right' }] }))).toMatchObject({ why: 'cat', waitAt: 4, blame: { x: 5, y: 1 } });
    expect(first(trampoline(), live(8, 8, { cats: [{ x: 2, y: 4, look: 'right' }] }))).toMatchObject({ why: 'cat', waitAt: 0, blame: { x: 2, y: 4 } });
  });
  it('용감이는 쫓아내고, 뒤 마리도 지나간다. 순서가 바뀌면 앞에서 멈춘다', () => {
    const b = new Board(8, 8);
    const brave = { ...red, kind: 'brave' as const };
    const cats = [{ x: 3, y: 5, look: 'left' as const }];
    const r = evaluate(b, live(8, 8, { cats, queue: [brave, red] }));
    expect(r.cleared).toBe(true);
    expect(r.hams[0]!.steps[6]).toMatchObject({ x: 0, y: 5, events: [{ t: 'shoo', cat: 0 }] });
    expect(events(r.hams[1]!)).toEqual([{ t: 'home', bin: 0 }]);
    expect(evaluate(b, live(8, 8, { cats, queue: [red, brave] })).hams).toHaveLength(1);
    // 몸에 닿아도 도망간다
    expect(first(b, live(8, 8, { cats: [{ x: 0, y: 5, look: 'right' }], queue: [brave] })).outcome).toBe('home');
  });
});

/** O 빈칸 (0,6)~(1,7) 위 (0,6) 에 오른쪽 트램폴린 */
function trampoline(): Board {
  const b = new Board(8, 8);
  put(b, 'O-empty', 0, 0, 6);
  part(b, 0, 6, { type: 'tramp', dir: 1 });
  return b;
}

describe('트램폴린', () => {
  it('오른쪽: (0,5) → (1,4) → (2,4) → 낙하', () => {
    const h = first(trampoline(), live(8, 8));
    expect(path(h).slice(6)).toEqual(['0,5f', '1,4j', '2,4j', '2,5f', '2,6f', '2,7f', '2,8f']);
    expect(h.steps[7]!.events).toEqual([{ t: 'bounce', x: 0, y: 6, dir: 1 }]);
    expect(h.bin).toBe(1);
  });
  it('왼쪽', () => {
    const b = new Board(8, 8);
    put(b, 'O-empty', 0, 6, 6);
    part(b, 7, 6, { type: 'tramp', dir: -1 });
    const h = first(b, live(8, 8, { queue: [{ color: 'red', inject: 'right' }] }));
    expect(path(h).slice(6, 9)).toEqual(['7,5f', '6,4j', '5,4j']);
    expect(h.bin).toBe(2);
  });
  it('사이 칸 (1,5) 이 막혀 있어도 넘는다', () => {
    const b = new Board(8, 9);
    put(b, 'I-empty', 0, 0, 5);
    part(b, 0, 6, { type: 'tramp', dir: 1 });
    put(b, 'I-tube', 0, 1, 5);
    expect(first(b, live(8, 9))).toMatchObject({ outcome: 'home', bin: 1 });
  });
  it('이쪽을 향해 열린 튜브면 들어간다', () => {
    const b = trampoline();
    put(b, 'I-tube', 1, 2, 4); // (2,4)~(5,4) → (6,4) 낙하
    const h = first(b, live(8, 8));
    expect(path(h).slice(7, 10)).toEqual(['1,4j', '2,4r', '3,4r']);
    expect(h.steps[8]!.entry).toBe(W);
    expect(h.bin).toBe(3);
  });
  it('첫 칸·둘째 칸이 막히거나 판 옆이면 부딪힌다', () => {
    const a = trampoline();
    put(a, 'I-tube', 0, 1, 1);
    expect(first(a, live(8, 8))).toMatchObject({ why: 'block', waitAt: 0, blame: { x: 1, y: 4 } });
    const c = trampoline();
    put(c, 'I-tube', 0, 2, 1); // (2,4) 는 아래로 열린 끝
    expect(first(c, live(8, 8))).toMatchObject({ why: 'block', blame: { x: 2, y: 4 } });
    const d = trampoline();
    part(d, 0, 6, { type: 'tramp', dir: -1 });
    expect(first(d, live(8, 8))).toMatchObject({ why: 'edge', blame: { x: -1, y: 4 } });
    const e = new Board(2, 8);
    put(e, 'O-empty', 0, 0, 6);
    part(e, 0, 6, { type: 'tramp', dir: 1 });
    expect(first(e, live(2, 8))).toMatchObject({ why: 'edge', blame: { x: 2, y: 4 } });
  });
  it('판 위(y<0)는 빈 공간', () => {
    const b = new Board(8, 4);
    put(b, 'O-empty', 0, 0, 0);
    part(b, 0, 0, { type: 'tramp', dir: 1 });
    const h = first(b, live(8, 4));
    expect(path(h).slice(0, 5)).toEqual(['0,-1f', '1,-2j', '2,-2j', '2,-1f', '2,0f']);
    expect(h.bin).toBe(1);
  });
});

/** (0,0) 으로 받아 (2,1) 에서 동쪽으로 쏘는 대포 */
function cannon(w = 8): Board {
  const b = new Board(w, 8);
  put(b, 'J-tube', 1, 0, 0); // (0,0)(0,1)(1,1)(2,1)
  part(b, 2, 1, { type: 'cannon' });
  return b;
}

describe('대포', () => {
  it('곧게 날다가 판 끝에서 그 자리 낙하', () => {
    const h = first(cannon(), live(8, 8));
    expect(path(h).slice(4, 11)).toEqual(['2,1r', '3,1l', '4,1l', '5,1l', '6,1l', '7,1l', '7,2f']);
    expect(h.steps[5]!.events).toEqual([{ t: 'fire', x: 2, y: 1, dir: 1 }]);
    expect(h.bin).toBe(3);
  });
  it('벽 앞에서 그 자리 낙하 (부딪힘 아님)', () => {
    const b = cannon();
    put(b, 'I-tube', 0, 5, 0);
    const h = first(b, live(8, 8));
    expect(path(h).slice(5, 8)).toEqual(['3,1l', '4,1l', '4,2f']);
    expect(h.bin).toBe(2);
  });
  it('맞은편 열린 튜브로 들어간다', () => {
    const b = cannon(10);
    put(b, 'I-tube', 1, 5, 1); // (5,1)~(8,1) → (9,1) 낙하
    const h = first(b, live(10, 8));
    expect(path(h).slice(6, 8)).toEqual(['4,1l', '5,1r']);
    expect(h.bin).toBe(4);
  });
  it('이웃과 자동 연결되지 않고, 붙은 튜브에는 쏘아 넣는다', () => {
    const b = cannon();
    put(b, 'I-tube', 1, 3, 1); // (3,1)~(6,1)
    const l = computeLinks(b);
    expect([l.link[b.idx(2, 1)], l.exit[b.idx(2, 1)]]).toEqual([W, 0]);
    expect([l.link[b.idx(3, 1)], l.exit[b.idx(3, 1)]]).toEqual([E, W]);
    const h = first(b, live(8, 8));
    expect(h.steps[5]).toMatchObject({ x: 3, y: 1, mode: 'roll', events: [{ t: 'fire', x: 2, y: 1, dir: 1 }] });
    expect(h.bin).toBe(3);
  });
  it('밖에서 들어오는 입구로는 못 쓴다', () => {
    const b = cannon(10);
    put(b, 'I-tube', 1, 5, 1);
    part(b, 5, 1, { type: 'cannon' }); // 마주 보는 대포 → 벽과 같다
    expect(first(b, live(10, 8)).bin).toBe(2); // (4,1) 에서 낙하
  });
  it('놓는 곳: 옆으로 열리는 튜브 끝만', () => {
    const b = new Board(8, 8);
    put(b, 'L-tube', 0, 0, 0); // 끝 (0,0) = 위, 끝 (1,2) = 동쪽
    put(b, 'O-empty', 0, 4, 0);
    expect(partRuleError(b, 1, 2, 'cannon')).toBeNull();
    for (const [x, y] of [[0, 0], [0, 1], [4, 0], [6, 6]] as const) expect(partRuleError(b, x, y, 'cannon')).not.toBeNull();
    expect(partRuleError(b, 0, 0, 'warp')).toBeNull();
    expect(partRuleError(b, 0, 1, 'warp')).not.toBeNull();
    expect(partRuleError(b, 4, 0, 'tramp')).toBeNull();
    expect(partRuleError(b, 0, 0, 'tramp')).not.toBeNull();
    expect(partRuleError(b, 1, 2, 'sorter')).not.toBeNull();
  });
});

describe('굴', () => {
  const two = () => {
    const b = new Board(8, 8);
    put(b, 'I-tube', 0, 0, 0);
    put(b, 'I-tube', 0, 5, 2);
    part(b, 0, 3, { type: 'warp', pair: 0 });
    return b;
  };
  it('다음 단계에 짝 칸에 나타나 안쪽으로 굴러간다', () => {
    const b = two();
    part(b, 5, 2, { type: 'warp', pair: 0 });
    const h = first(b, live(8, 8));
    expect(path(h).slice(4, 7)).toEqual(['0,3r', '5,2r', '5,3r']);
    expect(h.steps[5]!.events).toEqual([{ t: 'warp', from: { x: 0, y: 3 }, to: { x: 5, y: 2 }, pair: 0 }]);
    expect(h.bin).toBe(2);
  });
  it('짝이 없으면 (번호가 다르면) 막다른 길', () => {
    const b = two();
    part(b, 5, 2, { type: 'warp', pair: 1 });
    expect(first(b, live(8, 8))).toMatchObject({ why: 'deadEnd', waitAt: 4, blame: { x: 0, y: 3 } });
  });
  it('두 쌍을 이어서', () => {
    const b = two();
    put(b, 'I-tube', 0, 2, 1);
    part(b, 5, 2, { type: 'warp', pair: 0 });
    part(b, 5, 5, { type: 'warp', pair: 1 });
    part(b, 2, 1, { type: 'warp', pair: 1 });
    const h = first(b, live(8, 8));
    expect(path(h).slice(8, 10)).toEqual(['5,5r', '2,1r']);
    expect(h.bin).toBe(1);
  });
  it('밖에서는 못 들어가고 이웃과 연결되지 않는다', () => {
    const b = new Board(8, 8);
    put(b, 'I-tube', 0, 0, 3);
    part(b, 0, 3, { type: 'warp', pair: 0 });
    expect(first(b, live(8, 8))).toMatchObject({ why: 'block', waitAt: 0, blame: { x: 0, y: 3 } });
    const c = two();
    put(c, 'I-tube', 0, 0, 4);
    expect(computeLinks(c).link[c.idx(0, 3)]).toBe(N);
    expect(computeLinks(c).link[c.idx(0, 4)]).toBe(S);
  });
});

/*
 * 갈래: (0,0) → (2,1) → (3,1)(4,1)(4,2)(4,3). (4,3) = 북·서·동 (공통은 북만).
 * A = 서 → (1,4) 아래로 = 집 0, B = 동 → (9,3) 낙하 = 집 4. 판 10×8
 */
function fork(): Board {
  const b = new Board(10, 8);
  put(b, 'J-tube', 1, 0, 0);
  put(b, 'L-tube', 2, 3, 1);
  put(b, 'L-tube', 1, 1, 3);
  put(b, 'I-tube', 1, 5, 3);
  return b;
}
/** 왼쪽에서 (2,3) → 갈래 (3,3) = 서·남·동 (공통은 남만: A = 동, B = 서). 남 = 집 1 */
function fromArm(): Board {
  const b = new Board(8, 8);
  put(b, 'J-tube', 1, 0, 2);
  put(b, 'I-tube', 0, 3, 3);
  put(b, 'I-tube', 1, 4, 3);
  return b;
}
const sorter = (b: Board, x: number, y: number, common: number, start: SwitchState) =>
  part(b, x, y, { type: 'sorter', arms: computeLinks(b).link[b.idx(x, y)]!, common, start });

describe('색깔 문', () => {
  it('start A: 빨강 → A, 파랑 → B. start B: 반대', () => {
    const b = fork();
    const lv = live(10, 8, { queue: [red, blue, red, blue] });
    sorter(b, 4, 3, N, 'A');
    expect(homes(b, lv)).toEqual([0, 4, 0, 4]);
    sorter(b, 4, 3, N, 'B');
    expect(homes(b, lv)).toEqual([4, 0, 4, 0]);
  });
  it('갈래에서 들어오면 색과 상관없이 공통으로', () => {
    for (const start of ['A', 'B'] as const) {
      const b = fromArm();
      sorter(b, 3, 3, S, start);
      expect(homes(b, live(8, 8, { queue: [red, blue] }))).toEqual([1, 1]);
    }
    const b = fromArm();
    sw(b, 3, 3, S, 'A'); // 스위치라면 닫힌 갈래 = 막다른 길
    expect(first(b, live(8, 8)).why).toBe('deadEnd');
  });
});

describe('센서와 꼬맹이', () => {
  // 센서 (4,2) → 모터 시계 (5,2) → 기어 (5,3) → 스위치 (4,3): 거리 2 = 같은 방향 → A→B
  const machine = () => {
    const b = fork();
    put(b, 'O-empty', 0, 5, 1);
    sw(b, 4, 3, N, 'A');
    part(b, 4, 2, { type: 'sensor' });
    part(b, 5, 2, { type: 'motor', dir: 1 });
    part(b, 5, 3, { type: 'gear' });
    return b;
  };
  it('보통은 센서를 눌러 B 로, 꼬맹이는 못 눌러 A 로', () => {
    const b = machine();
    const tiny = { ...red, kind: 'tiny' as const };
    const r = evaluate(b, live(10, 8, { queue: [tiny, red, tiny, red] }));
    // 넷째: B 에서 또 시계 → 거부되고 잠김, 그대로 B
    expect(r.hams.map((h) => h.bin)).toEqual([0, 4, 4, 4]);
    expect(events(r.hams[0]!).some((e) => e.t === 'sensor')).toBe(false);
    const cells = gearCells(b);
    expect(cells).toEqual([{ x: 5, y: 2 }, { x: 4, y: 3 }, { x: 5, y: 3 }]);
    const press = events(r.hams[1]!).find((e) => e.t === 'sensor')!;
    expect(press).toMatchObject({ x: 4, y: 2, drive: { flipped: [1] } });
    expect(events(r.hams[3]!).find((e) => e.t === 'sensor')).toMatchObject({ drive: { flipped: [], newlyLocked: [0] } });
  });
  it('모터가 없는 센서는 drive = null', () => {
    const b = fork();
    part(b, 0, 1, { type: 'sensor' });
    expect(first(b, live(10, 8)).steps[2]!.events).toEqual([{ t: 'sensor', x: 0, y: 1, drive: null }]);
  });
});

/** 세로 I (0,0)~(0,3) 의 아랫끝에 마개. 판 6×8 */
function plugged(): Board {
  const b = new Board(6, 8);
  put(b, 'I-tube', 0, 0, 0);
  part(b, 0, 3, { type: 'plug' });
  return b;
}

describe('뚱이와 마개', () => {
  const big = { ...red, kind: 'big' as const };
  it('보통은 마개에서 막다른 길', () => {
    expect(first(plugged(), live(6, 8))).toMatchObject({ why: 'deadEnd', waitAt: 4, blame: { x: 0, y: 3 } });
  });
  it('안에서 뚫고, 뒤 마리도 지나간다', () => {
    const r = evaluate(plugged(), live(6, 8, { queue: [big, red] }));
    expect(r.cleared).toBe(true);
    expect(r.hams[0]!.steps[4]).toMatchObject({ x: 0, y: 3, events: [{ t: 'pop', x: 0, y: 3 }] });
    expect(events(r.hams[1]!)).toEqual([{ t: 'home', bin: 0 }]);
  });
  it('뚫린 뒤 자동 연결을 다시 계산한다', () => {
    const b = plugged();
    put(b, 'I-tube', 1, 1, 3); // (1,3)~(4,3): 뚫리면 (0,3) 과 이어져 (5,3) 낙하 = 집 2
    expect(homes(b, live(6, 8, { queue: [big, red] }))).toEqual([2, 2]);
  });
  it('위로 열릴 마개 위에 떨어지면 뚫고 들어간다', () => {
    const b = new Board(6, 8);
    put(b, 'I-tube', 0, 0, 2);
    part(b, 0, 2, { type: 'plug' });
    const r = evaluate(b, live(6, 8, { queue: [big, red] }));
    expect(r.cleared).toBe(true);
    expect(r.hams[0]!.steps[3]).toMatchObject({ x: 0, y: 2, mode: 'roll', events: [{ t: 'pop', x: 0, y: 2 }] });
    expect(first(b, live(6, 8))).toMatchObject({ why: 'block', waitAt: 0, blame: { x: 0, y: 2 } });
  });
  it('위로 열리지 않는 마개 위에 떨어지면 부딪힌다 (옆으로 열릴 끝, 이웃과 이어질 끝)', () => {
    const b = new Board(6, 8);
    put(b, 'I-tube', 1, 0, 3);
    part(b, 0, 3, { type: 'plug' });
    expect(first(b, live(6, 8, { queue: [big] }))).toMatchObject({ why: 'block', blame: { x: 0, y: 3 } });
    const c = new Board(6, 8);
    put(c, 'I-tube', 0, 0, 2);
    put(c, 'I-tube', 1, 1, 2); // 마개가 빠지면 (0,2) 는 동쪽과 이어진다
    part(c, 0, 2, { type: 'plug' });
    expect(first(c, live(6, 8, { queue: [big] }))).toMatchObject({ why: 'block', blame: { x: 0, y: 2 } });
  });
});
