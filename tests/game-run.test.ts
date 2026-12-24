import { describe, expect, it } from 'vitest';
import type { HamTrace, LiveEvent, LiveResult, LiveStep } from '../src/core/contract';
import { Board } from '../src/core/board';
import { buildFixed, parseLevel } from '../src/core/level';
import { evaluate, gearCells } from '../src/core/live';
import { E, N, S, W } from '../src/core/types';
import { crossCell, facingAt, pathAt } from '../src/game/path';
import { commonSteps, Runner } from '../src/game/runner';
import { worldAt } from '../src/game/world';
import { live } from './helpers';

const step = (x: number, y: number, mode: LiveStep['mode'] = 'roll', events: LiveEvent[] = [], entry = N): LiveStep => ({ x, y, mode, entry, events });
const trace = (index: number, steps: LiveStep[], over: Partial<HamTrace> = {}): HamTrace => ({
  index, color: 0, kind: 'normal', inject: 'left', steps, outcome: 'home', waitAt: 0, why: null, blame: null, bin: 0, ...over,
});
const wait = (index: number, steps: LiveStep[], waitAt: number) => trace(index, steps, { outcome: 'wait', waitAt, why: 'block', bin: null });
const down = (n: number, x = 0) => Array.from({ length: n }, (_, k) => step(x, k - 1));
const result = (hams: HamTrace[], total = hams.length): LiveResult => {
  const home = hams.filter((h) => h.outcome === 'home').length;
  return { hams, home, total, cleared: home === total, bins: [], seeds: new Set() };
};
const until = (r: Runner, f: () => boolean, dt = 1 / 60) => {
  let t = 0;
  for (; !f() && t < 30; t += dt) r.tick(dt);
  return t;
};

describe('길의 모양', () => {
  it('굽은 칸은 반지름 0.5 의 원호', () => {
    // 왼쪽에서 들어와 아래로: 원의 중심은 왼쪽 아래 모서리
    for (const t of [0, 0.25, 0.5, 1]) {
      const p = crossCell(W, S, t);
      expect(Math.hypot(p.x + 0.5, p.y - 0.5)).toBeCloseTo(0.5);
    }
    const a = crossCell(W, S, 0);
    const b = crossCell(W, S, 1);
    expect([a.x, a.y, b.x, b.y].map((v) => +v.toFixed(6) + 0)).toEqual([-0.5, 0, 0, 0.5]);
    expect(a.tx).toBeGreaterThan(0);
    expect(b.ty).toBeGreaterThan(0);
  });
  it('이어지는 칸 사이에서 끊기지 않는다', () => {
    const steps = [step(0, -1, 'fall'), step(0, 0), step(0, 1), step(1, 1, 'roll', [], W), step(2, 1, 'fall'), step(2, 2, 'fall')];
    let old = pathAt(steps, 0, 3);
    expect([old.x, old.y]).toEqual([0.5, -0.5]);
    for (let p = 0.02; p <= 5; p += 0.02) {
      const q = pathAt(steps, p, 3);
      expect(Math.hypot(q.x - old.x, q.y - old.y)).toBeLessThan(0.05);
      old = q;
    }
  });
  it('트램폴린은 눌렀다가 튀고, 굴은 짝 칸에서 나온다', () => {
    const j = [step(0, 0, 'fall'), step(1, -1, 'jump', [{ t: 'bounce', x: 0, y: 1, dir: 1 }]), step(2, -1, 'jump')];
    expect(pathAt(j, 0.2, 5).y).toBeGreaterThan(0.8);
    expect(pathAt(j, 1, 5)).toMatchObject({ x: 1.5, y: -0.5 });
    const w = [step(0, 0), step(4, 3, 'roll', [{ t: 'warp', from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, pair: 0 }])];
    expect(pathAt(w, 0.4, 5).x).toBeLessThan(1.1);
    expect(pathAt(w, 0.6, 5).x).toBeGreaterThan(3.9);
  });
  it('보는 쪽은 마지막으로 옆으로 간 방향, 없으면 앞으로 갈 방향', () => {
    const s = [step(3, -1), step(3, 0), step(2, 0), step(2, 1)];
    expect(facingAt(s, 0)).toBe(-1);
    expect(facingAt(s, 3)).toBe(-1);
    expect(facingAt(down(3), 1)).toBe(1);
  });
  it('한 칸짜리 길(투입구에서 막힘)도 된다', () => {
    expect(pathAt([step(0, -1, 'fall')], 0, 4)).toMatchObject({ x: 0.5, y: -0.5 });
    expect(pathAt([step(0, -1, 'fall')], 9, 4)).toMatchObject({ x: 0.5, y: -0.5 });
  });
});

describe('되감기', () => {
  const long = [...down(6), step(1, 4), step(2, 4), step(3, 4)];
  const other = [...down(6), step(0, 5), step(0, 6)];

  it('공통 단계: 같은 길의 끝, 이벤트가 달라도 갈라진다, 씨앗은 상관없다', () => {
    expect(commonSteps(trace(0, long), trace(0, other))).toBe(5);
    expect(commonSteps(trace(0, long), trace(0, long))).toBe(8);
    const ate = long.map((s, k) => (k === 2 ? { ...s, events: [{ t: 'seed' as const, x: 0, y: 1 }] } : s));
    expect(commonSteps(trace(0, ate), trace(0, long))).toBe(8);
    const press = long.map((s, k) => (k === 2 ? { ...s, events: [{ t: 'sensor' as const, x: 0, y: 1, drive: null }] } : s));
    expect(commonSteps(trace(0, press), trace(0, long))).toBe(1);
  });
  it('차례로 한 마리씩 달린다. 초당 11칸에서 16칸 사이', () => {
    const r = new Runner(20);
    r.set(result([trace(0, long), trace(1, long)]), []);
    const first = until(r, () => r.actors[0]!.pos >= 8);
    expect(first).toBeGreaterThan(8 / 16);
    expect(first).toBeLessThan(8 / 11 + 0.05);
    expect(r.actors[1]!.pos).toBe(0);
    until(r, () => r.settled);
    expect(r.cleared).toBe(true);
    expect(r.front).toBeNull();
  });
  it('기다리는 마리는 waitAt 에서 멈춘다', () => {
    const r = new Runner(20);
    r.set(result([wait(0, long, 4)], 2), []);
    until(r, () => r.settled);
    expect(r.actors[0]!.pos).toBe(4);
    expect(r.cleared).toBe(false);
    expect(r.front).toBe(r.actors[0]);
  });
  it('길이 늘어나기만 하면 되감지 않고 이어 달린다', () => {
    const r = new Runner(20);
    r.set(result([wait(0, down(6), 5)]), []);
    until(r, () => r.settled);
    r.set(result([trace(0, long)]), []);
    expect(r.rewinding).toBe(false);
    r.tick(0.05);
    expect(r.actors[0]!.pos).toBeGreaterThan(5);
  });
  it('달라진 곳까지만 초당 40칸으로 되감고 새 길로 간다', () => {
    const r = new Runner(20);
    r.set(result([trace(0, long)]), []);
    until(r, () => r.settled);
    r.set(result([trace(0, other)]), []);
    expect(r.rewinding).toBe(true);
    r.tick(0.05);
    expect(r.actors[0]!.pos).toBeCloseTo(6);
    r.tick(0.05);
    expect(r.rewinding).toBe(false);
    expect(r.actors[0]!.pos).toBe(5);
    expect(r.actors[0]!.trace.steps).toBe(other);
    until(r, () => r.settled);
    expect(r.actors[0]!.pos).toBe(7);
  });
  it('길이 겹쳐도 새로 기다릴 자리를 지나쳤으면 거기까지 돌아온다', () => {
    const r = new Runner(20);
    r.set(result([trace(0, long)]), []);
    until(r, () => r.settled);
    r.set(result([wait(0, down(6), 0)]), []); // 공통 단계는 5, 기다릴 곳은 투입구
    until(r, () => r.settled);
    expect(r.actors[0]!.pos).toBe(0);
  });
  it('이미 집에 간 마리가 달라지면 나와서 되돌아가고, 뒤 마리는 투입구로 돌아간다', () => {
    const r = new Runner(20);
    r.set(result([trace(0, long), trace(1, long), wait(2, long, 6)]), []);
    until(r, () => r.settled);
    r.set(result([trace(0, long), wait(1, other, 6)], 3), []);
    expect(r.actors[0]!.back).toBeNull();
    expect(r.actors[1]!.back).toBe(5);
    expect(r.actors[2]!.back).toBe(0);
    until(r, () => !r.rewinding);
    expect(r.actors).toHaveLength(2);
    until(r, () => r.settled);
    expect(r.actors.map((a) => a.pos)).toEqual([8, 6]);
  });
  it('되감는 도중에 판이 또 바뀌어도 새 길로 간다', () => {
    const r = new Runner(20);
    r.set(result([trace(0, long)]), []);
    until(r, () => r.settled);
    r.set(result([wait(0, down(2), 1)]), []);
    r.tick(0.05); // 8 → 6
    r.set(result([trace(0, long)]), []);
    expect(r.rewinding).toBe(false);
    until(r, () => r.settled);
    expect(r.actors[0]!.pos).toBe(8);
  });
  it('아주 긴 길도 0.6초 안에 되감는다', () => {
    const r = new Runner(300);
    r.set(result([trace(0, down(200))]), []);
    r.finish();
    r.set(result([wait(0, down(1), 0)]), []);
    expect(until(r, () => !r.rewinding)).toBeLessThan(0.65);
  });
  it('이벤트는 앞으로 갈 때 한 번씩만 알린다', () => {
    const steps = long.map((s, k) => (k === 3 ? { ...s, events: [{ t: 'seed' as const, x: 0, y: 2 }] } : s));
    const r = new Runner(20);
    r.set(result([trace(0, steps)]), []);
    let n = 0;
    for (let k = 0; k < 200; k++) n += r.tick(1 / 60).events.length;
    expect(n).toBe(1);
    // 탭이 멈췄다 돌아온 긴 프레임 하나에 다 지나가도 빠뜨리지 않는다
    const q = new Runner(20);
    q.set(result([trace(0, steps)]), []);
    expect(q.tick(10).events).toHaveLength(1);
  });
});

describe('세계 되짚기', () => {
  // 세로 튜브 옆에 모터 → 기어. 센서는 (0,2)
  const level = live(4, 4, {
    seeds: [{ x: 0, y: 1 }, { x: 3, y: 0 }, { x: 3, y: 1 }],
    fixed: {
      minos: [{ id: 'I-tube', r: 1, x: -2, y: 0 }, { id: 'O-empty', r: 0, x: 1, y: 2 }],
      parts: [{ x: 0, y: 2, type: 'sensor' }, { x: 1, y: 2, type: 'motor', dir: 'cw' }, { x: 2, y: 2, type: 'gear' }],
    },
  });
  const { board } = buildFixed(level);
  const res = evaluate(board, level);
  const nodes = gearCells(board);
  const at = (pos: number) => worldAt(level, board, [{ trace: res.hams[0]!, pos, nodes }]);

  it('보이는 위치까지의 일만 적용한다', () => {
    // 단계 번호 = y + 1
    expect(at(0).seeds.size).toBe(0);
    expect([...at(2).seeds]).toEqual([0]);
    expect(at(2.9).turns.size).toBe(0);
    expect(at(2.9).pressed.size).toBe(0);
    const now = at(3);
    expect([...now.pressed]).toEqual([2 * 4 + 0]);
    expect(now.turns.get(2 * 4 + 1)).toBe(1);
    expect(now.turns.get(2 * 4 + 2)).toBe(-1); // 맞물린 기어는 반대로
    expect(at(4).pressed.size).toBe(0); // 지나가면 올라온다
    expect(at(4).turns.get(9)).toBe(1);
  });
  it('집에 들어가면 그 집의 수가 는다. 되감으면 준다', () => {
    expect(at(4.9).home).toBe(0);
    expect(at(5).home).toBe(1);
    expect(at(5).bins[0]).toEqual([1, 0]);
    expect(at(4.5).home).toBe(0);
  });
  it('두 마리가 지나가면 기어가 두 번 돈 만큼', () => {
    const h = res.hams[0]!;
    const w = worldAt(level, board, [{ trace: h, pos: 5, nodes }, { trace: h, pos: 5, nodes }]);
    expect(w.turns.get(9)).toBe(2);
    expect(w.bins[0]).toEqual([2, 0]);
  });
  it('마개와 고양이, 스위치', () => {
    const steps = [step(0, -1), step(0, 0, 'roll', [{ t: 'pop', x: 0, y: 0 }]), step(0, 1, 'fall', [{ t: 'shoo', cat: 1 }])];
    const w = (pos: number) => worldAt(level, board, [{ trace: trace(0, steps), pos, nodes: [] }]);
    expect(w(0.4).popped.size).toBe(0);
    expect([...w(0.5).popped]).toEqual([0]);
    expect([...w(2).shooed]).toEqual([1]);
    const b = new Board(4, 4);
    b.parts.set(5, { type: 'switch', arms: N | E | S, common: E, start: 'A' });
    const drive = { dirs: new Map([[0, 1 as const]]), switches: new Map([[0, 'B' as const]]), locked: new Set<number>(), newlyLocked: [], flipped: [0] };
    const sw = [step(0, -1), step(0, 0, 'roll', [{ t: 'sensor', x: 0, y: 0, drive }])];
    const v = (pos: number) => worldAt(level, b, [{ trace: trace(0, sw), pos, nodes: [{ x: 1, y: 1 }] }]).switches.get(5);
    expect(v(0)).toBe('A');
    expect(v(1)).toBe('B');
  });
  it('아무도 없으면 처음 상태', () => {
    expect(worldAt(level, board, [])).toMatchObject({ home: 0, bins: [[0, 0], [0, 0]] });
  });
  it('빈 레벨 필드(씨앗·고양이 없음)도 된다', () => {
    const l = parseLevel({ id: 'x', name: 'x', w: 4, h: 4, queue: [{ color: 'red', inject: 'left' }], bins: [{ red: 1, blue: 0 }, { red: 0, blue: 0 }], seeds: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }], allowed: { minos: [], parts: [] } });
    const b = buildFixed(l).board;
    const r = evaluate(b, l);
    expect(worldAt(l, b, [{ trace: r.hams[0]!, pos: 99, nodes: [] }]).seeds.size).toBe(3);
  });
});
