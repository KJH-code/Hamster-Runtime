/** 여는 규칙 (순수). 장은 앞 장 4판, 판은 아직 못 깬 것 중 앞에서 둘까지 */
import type { Chapter } from '../data/chapters';

export const CHAPTER_NEED = 4;
export const OPEN_AHEAD = 2;

export interface Progress {
  chapters: readonly Chapter[];
  has: (id: string) => boolean;
  cleared: (id: string) => boolean;
}

export function clearedIn(p: Progress, ci: number): number {
  return p.chapters[ci]!.levels.filter(p.cleared).length;
}

export function chapterOpen(p: Progress, ci: number): boolean {
  if (ci === 0) return true;
  return clearedIn(p, ci - 1) >= CHAPTER_NEED || clearedIn(p, ci) > 0;
}

export function levelOpen(p: Progress, id: string): boolean {
  const ci = p.chapters.findIndex((c) => c.levels.includes(id));
  if (ci < 0 || !p.has(id)) return false;
  if (p.cleared(id)) return true;
  if (!chapterOpen(p, ci)) return false;
  const levels = p.chapters[ci]!.levels;
  const before = levels.slice(0, levels.indexOf(id));
  // 아직 만들지 않은 판은 길을 막지 않는다
  return before.filter((l) => p.has(l) && !p.cleared(l)).length < OPEN_AHEAD;
}

const order = (p: Progress): string[] => p.chapters.flatMap((c) => c.levels);

/** id 를 깬 다음에 갈 판. 열려 있지 않으면 null */
export function nextLevel(p: Progress, id: string): string | null {
  const all = order(p);
  const i = all.indexOf(id);
  if (i < 0) return null;
  const after: Progress = { ...p, cleared: (l) => l === id || p.cleared(l) };
  const n = all.slice(i + 1).find((l) => after.has(l));
  return n && levelOpen(after, n) ? n : null;
}

/** 이어하기: 마지막으로 하던 판부터, 열려 있고 아직 못 깬 판 */
export function continueLevel(p: Progress, last: string | null): string | null {
  const all = order(p);
  const open = (l: string) => !p.cleared(l) && levelOpen(p, l);
  const i = Math.max(0, last ? all.indexOf(last) : 0);
  return all.slice(i).find(open) ?? all.find(open) ?? null;
}
