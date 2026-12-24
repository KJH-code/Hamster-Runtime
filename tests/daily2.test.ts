import { describe, expect, it } from 'vitest';
import { daily2Level, flavorOf, solves, without, type DailyKind } from '../src/core/daily2';
import type { Level } from '../src/core/level';
import { verifyLevel } from '../src/core/verify';

const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10));
const made = new Map<string, Level>();
let slowest = 0;
const level = (date: string, kind: DailyKind): Level => {
  const key = `${date}-${kind}`;
  if (!made.has(key)) {
    const t = performance.now();
    made.set(key, daily2Level(date, kind));
    slowest = Math.max(slowest, performance.now() - t);
  }
  return made.get(key)!;
};

describe('오늘의 퍼즐', () => {
  it('요일마다 맛이 다르다', () => {
    expect(days.slice(0, 7).map(flavorOf)).toEqual(['machine', 'tramp', 'cat', 'cannon', 'warp', 'sorter', 'mix']);
  });

  it('30일 × 2판이 모두 검증을 통과한다', () => {
    for (const date of days)
      for (const kind of ['easy', 'hard'] as const) {
        const l = level(date, kind);
        expect(verifyLevel(l).error, `${date} ${kind}`).toBeNull();
        expect(l.w % 2).toBe(0);
        expect(l.w).toBeGreaterThanOrEqual(6);
        expect(l.w).toBeLessThanOrEqual(10);
        expect(l.h).toBeGreaterThanOrEqual(7);
        expect(l.h).toBeLessThanOrEqual(10);
        expect(l.par).toBe(l.solution!.minos.length + l.solution!.parts.length);
        // 씨앗 세 칸은 서로 떨어져 있다
        const s = l.seeds!;
        for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) expect(Math.abs(s[a]!.x - s[b]!.x) + Math.abs(s[a]!.y - s[b]!.y)).toBeGreaterThanOrEqual(2);
      }
    console.log(`데일리 최대 생성 시간 ${Math.round(slowest)}ms`);
  }, 60_000);

  it('같은 날짜는 같은 판', () => {
    for (const date of days.slice(0, 7)) for (const kind of ['easy', 'hard'] as const) expect(daily2Level(date, kind)).toEqual(level(date, kind));
  }, 30_000);

  it('어려움에서 그날 요소를 빼면 풀이가 성립하지 않는다', () => {
    for (const date of days) {
      const l = level(date, 'hard');
      const has = (t: string) => l.solution!.parts.some((p) => p.type === t);
      const flavor = flavorOf(date);
      expect(solves(l), date).toBe(true);
      if (flavor === 'machine') expect(solves(without(l, 'gears')), date).toBe(false);
      else if (flavor === 'cat') {
        expect(l.cats).toHaveLength(1);
        expect(solves(without(l, 'kinds')), date).toBe(false);
      } else if (flavor === 'mix') {
        const used = (['tramp', 'cannon', 'warp'] as const).filter(has);
        const cat = (l.cats?.length ?? 0) > 0;
        expect(used.length + Number(cat), date).toBeGreaterThanOrEqual(2);
        for (const t of used) expect(solves(without(l, t)), `${date} ${t}`).toBe(false);
        if (cat) expect(solves(without(l, 'kinds')), date).toBe(false);
      } else {
        expect(has(flavor), date).toBe(true);
        expect(solves(without(l, flavor)), date).toBe(false);
      }
    }
  }, 30_000);
});
