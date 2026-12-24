/**
 * 모험 레벨 36판 검증. 풀이 탐색(빼면 못 푸는가)은 tools/levels/check.ts --need 로 따로 본다.
 */
import { describe, expect, it } from 'vitest';
import { buildFixed } from '../src/core/level';
import { evaluate } from '../src/core/live';
import { verifyLevel } from '../src/core/verify';
import { CHAPTERS, LEVELS } from '../src/data/chapters';

const INTROS = ['drop', 'lift', 'eave', 'cat', 'brave', 'tramp', 'cannon', 'plug', 'switch', 'sensor', 'gear', 'motor', 'warp', 'sorter', 'big', 'tiny'];
const files = Object.keys(import.meta.glob('../src/data/levels2/*.json'));
const ids = CHAPTERS.flatMap((c) => c.levels);

describe('모험 레벨 세트', () => {
  it('36판, 파일 이름·id 가 장 목록과 같다', () => {
    expect(files).toHaveLength(36);
    expect(files.map((f) => /\/(\d-\d)-[a-z0-9-]+\.json$/.exec(f)?.[1]).sort()).toEqual([...ids].sort());
    expect([...LEVELS.keys()].sort()).toEqual([...ids].sort());
  });

  it('intro 는 정해진 요소마다 정확히 한 번', () => {
    const used = ids.flatMap((id) => LEVELS.get(id)?.intro ?? []);
    expect([...used].sort()).toEqual([...INTROS].sort());
  });

  for (const id of ids) {
    describe(id, () => {
      const level = LEVELS.get(id)!;

      it('판 크기와 마리 수', () => {
        expect([6, 8, 10, 12]).toContain(level.w);
        expect(level.h).toBeGreaterThanOrEqual(7);
        expect(level.h).toBeLessThanOrEqual(14);
        expect(level.queue.length).toBeGreaterThanOrEqual(1);
        expect(level.queue.length).toBeLessThanOrEqual(6);
        expect(level.allowed.minos.length).toBeGreaterThanOrEqual(1);
        expect(level.allowed.minos.length).toBeLessThanOrEqual(5);
        const reds = level.queue.filter((q) => q.color === 'red').length;
        expect(level.bins.reduce((s, b) => s + b.red, 0)).toBe(reds);
        expect(level.bins.reduce((s, b) => s + b.blue, 0)).toBe(level.queue.length - reds);
      });

      it('참조 풀이: 놓이고, 클리어, 씨앗 3, par = 개수, 고정만으로는 안 풀림', () => {
        expect(verifyLevel(level).error).toBeNull();
        expect(evaluate(buildFixed(level).board, level).cleared).toBe(false);
      });

      it('아무것도 안 놓은 판에서는 씨앗도 집에 간 햄스터도 없다', () => {
        const r = evaluate(buildFixed(level).board, level);
        expect({ seeds: r.seeds.size, home: r.home }).toEqual({ seeds: 0, home: 0 });
      });

      it('씨앗은 서로 다른 칸이고 고양이·고정 빈 블록에 묻혀 있지 않다', () => {
        const seeds = level.seeds!;
        expect(new Set(seeds.map((s) => `${s.x},${s.y}`)).size).toBe(3);
        const { board } = buildFixed(level);
        for (const s of seeds) {
          expect(level.cats?.some((c) => c.y === s.y && (c.x === s.x || c.x + 1 === s.x)) ?? false).toBe(false);
          expect(board.at(s.x, s.y)?.kind).not.toBe('empty');
        }
      });
    });
  }
});
