import { describe, expect, it } from 'vitest';
import { daily2Level } from '../src/core/daily2';
import { emptyDraft, solve } from '../src/core/maker';
import { dailyText, decodeMade, encodeMade, madeFromHash, openMade } from '../src/core/share2';
import type { Level } from '../src/core/level';
import { verifyLevel } from '../src/core/verify';

const draftFrom = (l: Level) => ({ w: l.w, h: l.h, queue: l.queue, bins: l.bins, cats: l.cats ?? [], seeds: l.seeds!, minos: l.fixed!.minos, parts: l.fixed!.parts, allowed: l.allowed });

const days = Array.from({ length: 7 }, (_, i) => `2026-12-${21 + i}`);
const solved = (date: string) => {
  const level = daily2Level(date, 'hard');
  return { ...draftFrom(level), solution: level.solution! };
};
const b64 = (v: unknown) => btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = (code: string) => JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/'))) as unknown[];

describe('공유 코드', () => {
  it('왕복: 모든 요일의 판이 그대로 돌아오고 검증된다', () => {
    for (const date of days) {
      const d = solved(date);
      const code = encodeMade(d);
      expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(decodeMade(code), date).toEqual(d);
      expect(verifyLevel(openMade(code)).error, date).toBeNull();
    }
  }, 30_000);

  it('풀이 없는 초안은 저장용으로만', () => {
    const d = emptyDraft();
    expect(decodeMade(encodeMade(d))).toEqual(d);
    expect(() => openMade(encodeMade(d))).toThrow();
  });

  it('깨진 코드는 거부', () => {
    const code = encodeMade(solved('2026-12-24'));
    for (const bad of ['', 'x', '!!!', code.slice(0, 20), `${code}AA`, b64({}), b64([1, 2]), 'A'.repeat(7000)]) expect(() => openMade(bad), bad.slice(0, 20)).toThrow();
  });

  it('조작된 코드는 거부', () => {
    const raw = unpack(encodeMade(solved('2026-12-24')));
    const change = (i: number, v: unknown) => b64(raw.map((x, k) => (k === i ? v : x)));
    const cases: [number, unknown][] = [
      [0, 2],
      [1, 7],
      [1, 1000000],
      [2, 30],
      [3, []],
      [3, [[9, 0, 0]]],
      [4, []],
      [6, [[0, 0]]], // 씨앗 하나
      [7, [[[99, 0, 0, 0]], []]],
      [8, [[-1], []]],
      [9, 0], // 풀이 없음
      [9, [[], []]], // 빈 풀이
      [9, [[[0, 0, 0, 0]], []]], // 엉터리 풀이
    ];
    for (const [i, v] of cases) expect(() => openMade(change(i, v)), `${i}: ${JSON.stringify(v)}`).toThrow();
  });

  it('주소와 결과 글', () => {
    expect(madeFromHash('#m=ab_-9')).toBe('ab_-9');
    expect(madeFromHash('#s=ab')).toBeNull();
    expect(madeFromHash('#m=a b')).toBeNull();
    const text = dailyText('2026-12-24', 'hard', { pieces: 4, ms: 65_400, seeds: 2, crown: false }, 'https://x/');
    expect(text).toBe('Hamster Runtime 오늘의 퍼즐 2026-12-24 어려움\n블록·부품 4개 · 씨앗 2/3 · 1:05\nhttps://x/');
  });

  it('solve 는 만든 판의 풀이만 받는다', () => {
    const d = solved('2026-12-22');
    expect(solve({ ...d, solution: undefined }, d.solution).ok).toBe(true);
  });
});
