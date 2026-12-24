import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/data/chapters';
import { continueLevel, levelOpen, nextLevel, type Progress } from '../src/shell/progress';

const prog = (done: string[], has: (id: string) => boolean = () => true): Progress => ({ chapters: CHAPTERS, has, cleared: (id) => done.includes(id) });
const open = (p: Progress) => CHAPTERS.flatMap((c) => c.levels).filter((l) => levelOpen(p, l));

describe('여는 규칙', () => {
  it('처음에는 1장 앞의 둘', () => {
    expect(open(prog([]))).toEqual(['1-1', '1-2']);
  });
  it('하나를 건너뛰어도 그 다음이 열린다', () => {
    expect(open(prog(['1-2']))).toEqual(['1-1', '1-2', '1-3']);
  });
  it('4판을 깨면 다음 장', () => {
    expect(open(prog(['1-1', '1-2', '1-3']))).not.toContain('2-1');
    expect(open(prog(['1-1', '1-2', '1-3', '1-4']))).toEqual(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '2-1', '2-2']);
  });
  it('판 파일이 없으면 못 연다. 빠진 판은 길을 막지 않는다', () => {
    expect(open(prog([], () => false))).toEqual([]);
    expect(open(prog([], (id) => id !== '1-1'))).toEqual(['1-2', '1-3']);
  });
  it('다음 판 · 이어하기', () => {
    expect(nextLevel(prog([]), '1-1')).toBe('1-2');
    // 1장 끝: 4판이 안 되면 다음 장은 닫혀 있다
    expect(nextLevel(prog([]), '1-6')).toBeNull();
    expect(nextLevel(prog(['1-1', '1-2', '1-3', '1-4']), '1-6')).toBe('2-1');
    expect(nextLevel(prog([]), '6-6')).toBeNull();
    expect(continueLevel(prog([]), null)).toBe('1-1');
    expect(continueLevel(prog(['1-2']), '1-2')).toBe('1-3');
    expect(continueLevel(prog([], () => false), null)).toBeNull();
  });
});
