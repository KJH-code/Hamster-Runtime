import { describe, expect, it } from 'vitest';
import { brokenSwitch, buildFixed, NO_BUDGET, parseLevel, placeLevelPart, serializeLevel } from '../src/core/level';
import { evaluate } from '../src/core/live';
import { verifyLevel } from '../src/core/verify';
import type { MinoDef } from '../src/data/minos';
import { RULE_MINOS } from './fixtures/minos';
import sample from './fixtures/level2.json';

const M: MinoDef[] = RULE_MINOS;
const copy = () => structuredClone(sample) as any; // 일부러 틀린 값을 넣어 본다

describe('v2 레벨 JSON', () => {
  it('새 필드가 왕복한다', () => {
    const raw = copy();
    raw.queue = [{ color: 'red', inject: 'left', kind: 'big' }, { color: 'blue', inject: 'right' }];
    raw.cats = [{ x: 4, y: 3, look: 'both' }];
    raw.intro = 'tramp';
    raw.fixed = {
      minos: [],
      parts: [
        { x: 0, y: 0, type: 'tramp', dir: 'left' },
        { x: 1, y: 0, type: 'warp', pair: 1 },
        { x: 2, y: 0, type: 'sorter', common: 'E', start: 'B' },
        { x: 3, y: 0, type: 'cannon' },
      ],
    };
    const lv = parseLevel(raw);
    expect(lv.budget).toBe(NO_BUDGET);
    const text = serializeLevel(lv);
    expect(JSON.parse(text)).toEqual(raw);
    expect(parseLevel(text)).toEqual(lv);
  });
  it.each<[string, (o: any) => void]>([
    ['씨앗 2개', (o) => o.seeds.pop()],
    ['씨앗이 판 밖', (o) => (o.seeds[0].x = 8)],
    ['씨앗이 겹침', (o) => (o.seeds[0] = o.seeds[1])],
    ['고양이가 오른쪽으로 삐져나감', (o) => (o.cats = [{ x: 7, y: 0, look: 'left' }])],
    ['고양이 look', (o) => (o.cats = [{ x: 0, y: 0, look: 'up' }])],
    ['고양이끼리 겹침', (o) => (o.cats = [{ x: 0, y: 0, look: 'left' }, { x: 1, y: 0, look: 'left' }])],
    ['kind', (o) => (o.queue[0].kind = 'huge')],
    ['supply 음수', (o) => (o.supply = { 'O-empty': -1 })],
    ['par 소수', (o) => (o.par = 1.5)],
    ['intro 숫자', (o) => (o.intro = 3)],
    ['tramp dir', (o) => (o.solution.parts[0].dir = 'cw')],
    ['warp pair', (o) => (o.solution.parts[0] = { x: 0, y: 6, type: 'warp', pair: 2 })],
    ['sorter common 없음', (o) => (o.solution.parts[0] = { x: 0, y: 6, type: 'sorter' })],
  ])('틀리면 거부: %s', (_, change) => {
    const o = copy();
    change(o);
    expect(() => parseLevel(o)).toThrow(/레벨 JSON/);
  });
  it('굴은 한 짝에 둘까지, 색깔 문 갈래가 바뀌면 이유', () => {
    const lv = parseLevel(copy());
    // 세로 I 열 0 (0~3, 4~7행) + 가로 I (1..4,3): (0,3) = 북·동·남, 공통은 동만
    lv.fixed = {
      minos: [{ id: 'I-tube', r: 1, x: -2, y: 0 }, { id: 'I-tube', r: 1, x: -2, y: 4 }, { id: 'I-tube', r: 0, x: 1, y: 2 }],
      parts: [{ x: 0, y: 3, type: 'sorter', common: 'E', start: 'A' }],
    };
    const { board } = buildFixed(lv, M);
    expect(brokenSwitch(board)).toBeNull();
    expect(placeLevelPart(board, { x: 0, y: 0, type: 'warp', pair: 0 })).toBeNull();
    expect(placeLevelPart(board, { x: 0, y: 7, type: 'warp', pair: 0 })).toBeNull();
    expect(placeLevelPart(board, { x: 4, y: 3, type: 'warp', pair: 0 })).toMatch(/둘/);
    expect(placeLevelPart(board, { x: 1, y: 3, type: 'plug' })).toBeNull(); // (1,3) 이 닫혀 동쪽 갈래가 사라진다
    expect(brokenSwitch(board)).toMatch(/색깔 문/);
  });
  it('고정 블록이 고양이 칸과 겹치면 못 만든다', () => {
    const o = copy();
    o.cats = [{ x: 0, y: 7, look: 'right' }];
    o.fixed = { minos: [{ id: 'O-empty', r: 0, x: 1, y: 6 }], parts: [] };
    expect(() => buildFixed(parseLevel(o), M)).toThrow();
  });
});

describe('verifyLevel', () => {
  const check = (change: (o: any) => void = () => {}) => {
    const o = copy();
    change(o);
    return verifyLevel(parseLevel(o), M);
  };
  it('예시 레벨 통과', () => {
    const r = check();
    expect(r.error).toBeNull();
    expect(r.result).toMatchObject({ cleared: true, home: 1 });
    expect(r.result!.seeds.size).toBe(3);
  });
  it.each<[string, (o: any) => void, RegExp]>([
    ['풀이 없음', (o) => delete o.solution, /solution/],
    ['씨앗 없음', (o) => delete o.seeds, /씨앗/],
    ['공중에 뜬 자리', (o) => (o.solution.minos[0].y = 5), /놓을 수 없다/],
    ['막힌 방 안', (o) => (o.fixed = { minos: [{ id: 'I-empty', r: 0, x: 0, y: 2 }, { id: 'I-empty', r: 0, x: 4, y: 2 }], parts: [] }), /끌어와 놓을 수 없다/],
    ['허용되지 않은 블록', (o) => (o.allowed.minos = ['I-tube']), /쓸 수 없다/],
    ['개수 제한 초과', (o) => (o.supply = { tramp: 0 }), /0개까지/],
    ['par 다름', (o) => (o.par = 3), /par/],
    ['씨앗을 놓침', (o) => (o.seeds[0] = { x: 7, y: 0 }), /2개만/],
    ['풀이가 안 풀림', (o) => (o.solution.parts = []), /클리어되지 않는다/],
    ['이미 풀려 있음', (o) => (o.bins[0].red = 1), /놓지 않아도/],
  ])('%s', (_, change, why) => {
    expect(check(change).error).toMatch(why);
  });
});

describe('성능', () => {
  it('10×14 판, 햄스터 8마리 평가가 평균 2ms 이하', () => {
    const o = copy();
    Object.assign(o, { w: 10, h: 14, bins: Array.from({ length: 5 }, () => ({ red: 9, blue: 9 })) });
    o.queue = Array.from({ length: 8 }, (_, k) => ({ color: k % 2 ? 'blue' : 'red', inject: 'left' }));
    o.cats = [{ x: 7, y: 12, look: 'right' }];
    // 계단으로 이어진 튜브: 세로 I 셋(열 0) + 가로 I 들
    o.fixed = {
      minos: [
        { id: 'I-tube', r: 1, x: -2, y: 0 },
        { id: 'I-tube', r: 1, x: -2, y: 4 },
        { id: 'I-tube', r: 1, x: -2, y: 8 },
        { id: 'I-tube', r: 0, x: 1, y: 2 },
        { id: 'I-tube', r: 0, x: 1, y: 11 },
        { id: 'O-tube', r: 0, x: 6, y: 5 },
        { id: 'O-tube', r: 0, x: 8, y: 5 },
        { id: 'I-tube', r: 0, x: 1, y: 8 },
      ],
      parts: [
        { x: 0, y: 3, type: 'sorter', common: 'E', start: 'A' },
        { x: 0, y: 1, type: 'sensor' },
      ],
    };
    // 색깔 문 공통은 동쪽: 북에서 온 마리는 모두 동쪽으로 (1..4,3) → (5,3) 낙하 = 집 2
    const lv = parseLevel(o);
    const { board } = buildFixed(lv, M);
    const r = evaluate(board, lv);
    expect(r.bins[2]).toEqual([4, 4]);
    for (let k = 0; k < 50; k++) evaluate(board, lv); // 예열
    const n = 300;
    const t0 = performance.now();
    for (let k = 0; k < n; k++) evaluate(board, lv);
    const ms = (performance.now() - t0) / n;
    console.log(`evaluate 평균 ${ms.toFixed(3)}ms`);
    expect(ms).toBeLessThan(2);
  });
});
