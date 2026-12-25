import { describe, expect, it } from 'vitest';
import { computeLayout, HOPPER_ROWS, HOUSE_ROWS, type Rect } from '../src/game/layout';

const SCREENS = [[1440, 810], [1920, 1080], [1366, 768], [1024, 768], [844, 390], [667, 375], [390, 844], [360, 640], [768, 1024], [800, 799], [320, 568]] as const;
const BOARDS = [[6, 7], [8, 10], [10, 12], [10, 14], [4, 4]] as const;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

describe('화면 배치', () => {
  for (const [W, H] of SCREENS)
    for (const [w, h] of BOARDS)
      it(`${W}×${H} 에 ${w}×${h} 판이 잘리지 않고 겹치지 않는다`, () => {
        const l = computeLayout(W, H, w, h);
        for (const r of [l.frame, l.info, l.tray]) {
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w).toBeLessThanOrEqual(W + 0.01);
          expect(r.y + r.h).toBeLessThanOrEqual(H + 0.01);
        }
        expect(overlap(l.frame, l.info)).toBe(false);
        expect(overlap(l.frame, l.tray)).toBe(false);
        // 투입구 한 줄과 집 두 줄이 틀 안에 있다
        expect(l.y - HOPPER_ROWS * l.cell).toBeGreaterThanOrEqual(l.frame.y - 0.01);
        expect(l.y + (h + HOUSE_ROWS) * l.cell).toBeLessThanOrEqual(l.frame.y + l.frame.h + 0.01);
        expect(Number.isInteger(l.cell) && Number.isInteger(l.x) && Number.isInteger(l.y)).toBe(true);
      });
  for (const dpr of [1.1, 1.25, 1.5, 1.75])
    it(`배율 ${dpr} 에서도 칸과 판 자리가 기기 px 로 정수다`, () => {
      for (const [W, H] of SCREENS)
        for (const [w, h] of BOARDS) {
          const l = computeLayout(W, H, w, h, dpr);
          for (const v of [l.cell, l.x, l.y]) expect(v * dpr).toBeCloseTo(Math.round(v * dpr), 6);
          expect(l.frame.x + l.frame.w).toBeLessThanOrEqual(W + 0.01);
          expect(l.frame.y + l.frame.h).toBeLessThanOrEqual(H + 0.01);
          expect(overlap(l.frame, l.info) || overlap(l.frame, l.tray)).toBe(false);
        }
    });
  it('가로는 정보판 | 판 | 트레이, 세로는 위에서부터 정보줄, 판, 트레이', () => {
    const a = computeLayout(1440, 810, 8, 10);
    expect(a.mode).toBe('wide');
    expect(a.info.x < a.frame.x && a.frame.x < a.tray.x).toBe(true);
    // 810 / (1.05 + 10 + 2 + 0.6) 에서 여백을 뺀 값
    expect(a.cell).toBeGreaterThanOrEqual(56);
    const b = computeLayout(390, 844, 8, 10);
    expect(b.mode).toBe('tall');
    expect(b.info.y < b.frame.y && b.frame.y < b.tray.y).toBe(true);
    expect(b.cell).toBeGreaterThanOrEqual(40);
  });
  it('작은 휴대폰에서도 칸이 손가락으로 집을 만하다', () => {
    expect(computeLayout(360, 640, 8, 10).cell).toBeGreaterThanOrEqual(28);
    expect(computeLayout(844, 390, 8, 10).cell).toBeGreaterThanOrEqual(26);
  });
});
