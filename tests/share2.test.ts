import { describe, expect, it } from 'vitest';
import { daily2Level } from '../src/core/daily2';
import { rngFrom } from '../src/core/daily';
import * as M from '../src/core/maker';
import { emptyDraft, solve } from '../src/core/maker';
import { MINOS } from '../src/data/minos';
import { PART_TYPES } from '../src/core/level';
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

  // 편집할 때마다 코드로 저장한다. 편집기가 허락한 초안을 못 읽으면 만든 판을 잃는다
  it('고양이로 가득 채운 판도 다시 읽는다', () => {
    let d = emptyDraft(10, 10);
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 10; x += 2) {
        const e = M.placeCat(d, x, y, 'both');
        if (!e.ok) throw new Error(e.reason);
        d = e.draft;
      }
    expect(d.cats).toHaveLength(50);
    expect(decodeMade(encodeMade(d))).toEqual(d);
  });
  it('아무렇게나 편집해도 다시 읽는다', () => {
    let most = 0;
    for (let k = 0; k < 6; k++) {
      const rand = rngFrom(`edit-${k}`);
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
      let d = emptyDraft(pick(M.WIDTHS), pick(M.HEIGHTS));
      const cell = () => [Math.floor(rand() * d.w), Math.floor(rand() * d.h)] as const;
      for (let n = 0; n < 700; n++) {
        const [x, y] = cell();
        const dice = rand();
        const e =
          dice < 0.3
            ? M.placeMino(d, { id: pick(MINOS).id, r: Math.floor(rand() * 4), x: x - 1, y: y - 1 })
            : dice < 0.86
              ? M.placePart(d, x, y, pick(PART_TYPES))
              : dice < 0.9
                ? M.placeCat(d, x, y, pick(['left', 'right', 'both'] as const))
                : dice < 0.95
                  ? M.toggleSeed(d, x, y)
                  : dice < 0.99
                    ? M.rotateAt(d, x, y)
                    : M.eraseAt(d, x, y);
        if (!e.ok) continue;
        d = e.draft;
        most = Math.max(most, d.parts.length);
        if (n % 20 === 0 || n > 690) expect(decodeMade(encodeMade(d)), `${k}-${n}`).toEqual(d);
      }
      expect(decodeMade(encodeMade(d)), `${k}`).toEqual(d);
    }
    expect(most).toBeGreaterThan(20);
  }, 60_000);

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
