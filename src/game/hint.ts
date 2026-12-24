/** 힌트: 레벨의 풀이와 지금 배치를 비교해 다음에 할 것 하나를 고른다. 순수 함수 */
import type { Board } from '../core/board';
import type { XY } from '../core/contract';
import { fromPart, type Level, type LevelMino, type LevelPart } from '../core/level';
import { poseCells } from '../core/reach';
import type { MinoDef } from '../data/minos';

export type Hint =
  | { t: 'mino'; mino: LevelMino }
  | { t: 'part'; part: LevelPart }
  /** 자리는 맞는데 방향·시작 상태가 다르다 */
  | { t: 'turn'; part: LevelPart }
  /** 풀이의 자리를 막거나 남는 내 블록 */
  | { t: 'blockMino'; uid: number }
  | { t: 'blockPart'; x: number; y: number };

const cellsOf = (id: string, r: number, x: number, y: number, defs?: MinoDef[]): string[] =>
  poseCells(id, r, defs)
    .map((c) => `${x + c.x},${y + c.y},${c.cell.kind === 'tube' ? c.cell.inner : 0}`)
    .sort();

/** mine = 내가 놓은 블록의 uid, myPart = 내가 놓은 부품인가 */
export function nextHint(level: Level, board: Board, mine: ReadonlySet<number>, myPart: (x: number, y: number) => boolean, defs?: MinoDef[]): Hint | null {
  const sol = level.solution;
  if (!sol) return null;
  const placed = board.placed.filter((p) => mine.has(p.uid)).map((p) => ({ uid: p.uid, id: p.defId, key: cellsOf(p.defId, p.rot, p.x, p.y, defs).join(' ') }));
  const good = new Set<number>();
  const left: LevelMino[] = [];
  for (const m of sol.minos) {
    const key = cellsOf(m.id, m.r, m.x, m.y, defs).join(' ');
    const hit = placed.find((p) => !good.has(p.uid) && p.id === m.id && p.key === key);
    if (hit) good.add(hit.uid);
    else left.push(m);
  }
  const bad = placed.filter((p) => !good.has(p.uid));
  const m = left[0];
  if (m) {
    for (const c of poseCells(m.id, m.r, defs)) {
      const uid = board.inBounds(m.x + c.x, m.y + c.y) ? board.owner[board.idx(m.x + c.x, m.y + c.y)]! : 0;
      if (mine.has(uid)) return { t: 'blockMino', uid };
    }
    // 개수 제한이 있는데 같은 블록을 딴 데 썼다
    const max = level.supply?.[m.id];
    const same = bad.filter((p) => p.id === m.id);
    if (max !== undefined && placed.filter((p) => p.id === m.id).length >= max && same[0]) return { t: 'blockMino', uid: same[0].uid };
    return { t: 'mino', mino: m };
  }
  for (const want of sol.parts) {
    const now = board.partAt(want.x, want.y);
    if (!now) {
      const max = level.supply?.[want.type];
      const wrong = [...board.parts].map(([i, p]) => ({ x: i % board.w, y: Math.floor(i / board.w), p })).filter((q) => myPart(q.x, q.y) && q.p.type === want.type);
      const extra = wrong.find((q) => !sol.parts.some((s) => s.type === want.type && s.x === q.x && s.y === q.y));
      if (max !== undefined && wrong.length >= max && extra) return { t: 'blockPart', x: extra.x, y: extra.y };
      return { t: 'part', part: want };
    }
    if (now.type !== want.type) return { t: 'blockPart', x: want.x, y: want.y };
    const have = fromPart(want.x, want.y, now);
    if (have.dir !== want.dir || have.common !== want.common || have.start !== want.start) return { t: 'turn', part: want };
  }
  // 풀이는 다 놓였는데 안 깨졌다면 남는 것이 문제다
  if (bad[0]) return { t: 'blockMino', uid: bad[0].uid };
  const extra = extraPart(level, board, myPart);
  return extra ? { t: 'blockPart', ...extra } : null;
}

function extraPart(level: Level, board: Board, myPart: (x: number, y: number) => boolean): XY | null {
  for (const i of board.parts.keys()) {
    const x = i % board.w;
    const y = Math.floor(i / board.w);
    if (myPart(x, y) && !level.solution!.parts.some((p) => p.x === x && p.y === y)) return { x, y };
  }
  return null;
}
