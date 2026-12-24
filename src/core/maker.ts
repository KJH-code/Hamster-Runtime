/**
 * 레벨 만들기. 순수 로직: 초안(Draft)과 편집. 편집은 새 초안을 돌려주거나, 규칙에 어긋나면
 * 이유와 붉게 칠할 칸을 돌려준다(초안은 그대로). 판을 바꾸면 깬 풀이는 사라진다.
 */
import { MINOS } from '../data/minos';
import type { Board } from './board';
import type { CatLook, HamKind, XY } from './contract';
import { brokenSwitch, buildFixed, NO_BUDGET, placeLevelPart, sideName, srsCells, type Layout, type Level, type LevelMino, type LevelPart } from './level';
import { computeLinks } from './links';
import { evaluate } from './live';
import { defaultCommon, isJunctionPart, partRuleError, validCommon, WARP_PAIRS, warpCount } from './parts';
import { landings } from './reach';
import { binCount, E, N, rotateSides, S, SWITCH_STATES, W, type PartType, type Sides } from './types';
import { verifyLevel } from './verify';

export const WIDTHS = [6, 8, 10] as const;
export const HEIGHTS = [7, 8, 9, 10] as const;
export const MAX_QUEUE = 8;
export const SEEDS = 3;

export interface Draft {
  w: number;
  h: number;
  queue: Level['queue'];
  bins: Level['bins'];
  cats: NonNullable<Level['cats']>;
  seeds: XY[];
  /** 고정 블록 (선반처럼 떠 있어도 된다) */
  minos: LevelMino[];
  parts: LevelPart[];
  /** 트레이에 넣을 것 */
  allowed: Level['allowed'];
  /** 직접 깨서 얻은 풀이. 있어야 공유할 수 있다 */
  solution?: Layout;
}

export type Edit = { ok: true; draft: Draft } | { ok: false; reason: string; cells: XY[] };
const fail = (reason: string, cells: XY[] = []): Edit => ({ ok: false, reason, cells });

export function emptyDraft(w = 8, h = 9): Draft {
  return {
    w,
    h,
    queue: [{ color: 'red', inject: 'left' }],
    bins: Array.from({ length: binCount(w) }, (_, i) => ({ red: i === binCount(w) - 1 ? 1 : 0, blue: 0 })),
    cats: [],
    seeds: [],
    minos: [],
    parts: [],
    allowed: { minos: ['I-tube', 'L-tube', 'J-tube', 'O-empty'], parts: [] },
  };
}

export function minoCells(m: LevelMino): XY[] {
  return srsCells(m.id, m.r).map((c) => ({ x: m.x + c.x, y: m.y + c.y }));
}
const catCells = (c: { x: number; y: number }): XY[] => [
  { x: c.x, y: c.y },
  { x: c.x + 1, y: c.y },
];
const at = (cells: XY[], x: number, y: number): boolean => cells.some((c) => c.x === x && c.y === y);
const inside = (d: Draft, c: XY): boolean => c.x >= 0 && c.y >= 0 && c.x < d.w && c.y < d.h;

/** 분기점 부품은 마개·대포·굴까지 놓은 뒤에 (갈래가 그때 정해진다) */
const ordered = (parts: LevelPart[]): LevelPart[] => [...parts].sort((a, b) => Number(isJunctionPart(a.type)) - Number(isJunctionPart(b.type)));

export function toLevel(d: Draft, id = 'made', name = '내가 만든 판'): Level {
  const level: Level = {
    id,
    name,
    mechanic: '',
    w: d.w,
    h: d.h,
    queue: d.queue,
    bins: d.bins,
    cats: d.cats,
    seeds: d.seeds,
    allowed: d.allowed,
    budget: NO_BUDGET,
    fixed: { minos: d.minos, parts: ordered(d.parts) },
  };
  if (d.solution) {
    level.solution = d.solution;
    level.par = d.solution.minos.length + d.solution.parts.length;
  }
  return level;
}

/** 고정 판을 만든다. 규칙에 어긋나면 throw */
export function boardOf(d: Draft): Board {
  const board = buildFixed(toLevel(d)).board;
  const broken = brokenSwitch(board);
  if (broken) throw new Error(broken);
  return board;
}

/** 지금 놓인 것들이 규칙에 맞는가 */
function commit(next: Draft, cells: XY[]): Edit {
  delete next.solution;
  try {
    boardOf(next);
  } catch (e) {
    return fail((e as Error).message.replace(/^고정 부품: /, '').replace(/^\(\d+,\d+\) /, ''), cells);
  }
  return { ok: true, draft: next };
}
const copy = (d: Draft): Draft => structuredClone(d);

/** 블록을 놓을 수 없으면 이유 */
export function placeMino(d: Draft, m: LevelMino): Edit {
  const cells = minoCells(m);
  if (!cells.every((c) => inside(d, c))) return fail('판 밖이에요', cells.filter((c) => inside(d, c)));
  const cats = cells.filter((c) => d.cats.some((cat) => at(catCells(cat), c.x, c.y)));
  if (cats.length) return fail('고양이 자리예요', cats);
  const taken = cells.filter((c) => d.minos.some((o) => at(minoCells(o), c.x, c.y)));
  if (taken.length) return fail('블록이 겹쳐요', taken);
  const next = copy(d);
  next.minos.push({ ...m });
  return commit(next, cells);
}

export function placeCat(d: Draft, x: number, y: number, look: CatLook): Edit {
  const cells = catCells({ x, y });
  if (!cells.every((c) => inside(d, c))) return fail('고양이는 두 칸이에요', [{ x, y }]);
  if (d.cats.some((c) => catCells(c).some((q) => at(cells, q.x, q.y)))) return fail('고양이가 겹쳐요', cells);
  if (d.minos.some((m) => minoCells(m).some((q) => at(cells, q.x, q.y)))) return fail('블록이 있는 자리예요', cells);
  const next = copy(d);
  next.cats.push({ x, y, look });
  return commit(next, cells);
}

/** 씨앗 놓기. 이미 있는 칸이면 치운다 */
export function toggleSeed(d: Draft, x: number, y: number): Edit {
  const next = copy(d);
  const i = next.seeds.findIndex((s) => s.x === x && s.y === y);
  if (i >= 0) next.seeds.splice(i, 1);
  else if (next.seeds.length >= SEEDS) return fail(`씨앗은 ${SEEDS}개까지`, [{ x, y }]);
  else next.seeds.push({ x, y });
  return commit(next, [{ x, y }]);
}

export function placePart(d: Draft, x: number, y: number, type: PartType): Edit {
  const cell = [{ x, y }];
  let board: Board;
  try {
    board = boardOf(d);
  } catch (e) {
    return fail((e as Error).message, cell);
  }
  const error = partRuleError(board, x, y, type);
  if (error) return fail(error, cell);
  const part: LevelPart = { x, y, type };
  if (type === 'motor') part.dir = 'cw';
  if (type === 'tramp') part.dir = 'right';
  if (type === 'warp') {
    const counts = WARP_PAIRS.map((k) => warpCount(board, k));
    const k = counts.includes(1) ? counts.indexOf(1) : counts.indexOf(0);
    if (k < 0) return fail('굴은 두 쌍까지', cell);
    part.pair = k;
  }
  if (isJunctionPart(type)) {
    const i = board.idx(x, y);
    const arms = computeLinks(board).link[i]!;
    part.common = sideName(defaultCommon(arms, board.cells[i]!.inner));
    part.start = 'A';
  }
  const next = copy(d);
  next.parts.push(part);
  return commit(next, cell);
}

/** 그 칸의 것을 돌린다: 부품 → 고양이 → 블록 순 */
export function rotateAt(d: Draft, x: number, y: number): Edit {
  const next = copy(d);
  const part = next.parts.find((p) => p.x === x && p.y === y);
  if (part) {
    if (part.type === 'motor') part.dir = part.dir === 'ccw' ? 'cw' : 'ccw';
    else if (part.type === 'tramp') part.dir = part.dir === 'left' ? 'right' : 'left';
    else if (part.type === 'warp') {
      const pair = 1 - (part.pair ?? 0);
      if (d.parts.filter((p) => p.type === 'warp' && p.pair === pair).length >= 2) return fail('그 색 굴은 이미 둘이에요', [{ x, y }]);
      part.pair = pair;
    } else if (isJunctionPart(part.type)) {
      const board = boardOf(d);
      const arms = computeLinks(board).link[board.idx(x, y)]!;
      const states: { common: Sides; start: 'A' | 'B' }[] = [];
      for (let k = 0, s: Sides = N; k < 4; k++, s = rotateSides(s)) if (validCommon(arms, s)) for (const start of SWITCH_STATES) states.push({ common: s, start });
      const side = { N, E, S, W }[part.common!];
      const i = states.findIndex((s) => s.common === side && s.start === (part.start ?? 'A'));
      const to = states[(i + 1) % states.length]!;
      part.common = sideName(to.common);
      part.start = to.start;
    } else return fail('방향이 없는 부품', [{ x, y }]);
    return commit(next, [{ x, y }]);
  }
  const cat = next.cats.find((c) => at(catCells(c), x, y));
  if (cat) {
    cat.look = cat.look === 'left' ? 'right' : cat.look === 'right' ? 'both' : 'left';
    return commit(next, catCells(cat));
  }
  const i = d.minos.findIndex((m) => at(minoCells(m), x, y));
  if (i < 0) return fail('돌릴 것이 없어요', [{ x, y }]);
  const m = d.minos[i]!;
  const rest = eraseMino(d, i);
  const r = (m.r + 1) % 4;
  // 제자리에서 안 되면 가까운 자리로
  let first: Edit | null = null;
  for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0]] as const) {
    const res = placeMino(rest, { id: m.id, r, x: m.x + dx, y: m.y + dy });
    if (res.ok) return res;
    first ??= res;
  }
  return first!;
}

/** 블록과 그 위 부품을 치운다. 갈래가 망가진 분기점 부품도 같이 */
function eraseMino(d: Draft, i: number): Draft {
  const next = copy(d);
  const cells = minoCells(next.minos[i]!);
  next.minos.splice(i, 1);
  next.parts = next.parts.filter((p) => !at(cells, p.x, p.y));
  delete next.solution;
  for (;;) {
    try {
      boardOf(next);
      return next;
    } catch {
      const k = next.parts.findIndex((p) => isJunctionPart(p.type));
      if (k < 0) return next;
      next.parts.splice(k, 1);
    }
  }
}

/** 그 칸의 것을 지운다: 부품 → 씨앗 → 고양이 → 블록 순 */
export function eraseAt(d: Draft, x: number, y: number): Edit {
  const next = copy(d);
  const p = next.parts.findIndex((q) => q.x === x && q.y === y);
  if (p >= 0) {
    next.parts.splice(p, 1);
    return commit(next, [{ x, y }]);
  }
  const s = next.seeds.findIndex((q) => q.x === x && q.y === y);
  if (s >= 0) {
    next.seeds.splice(s, 1);
    return commit(next, [{ x, y }]);
  }
  const c = next.cats.findIndex((q) => at(catCells(q), x, y));
  if (c >= 0) {
    next.cats.splice(c, 1);
    return commit(next, [{ x, y }]);
  }
  const m = d.minos.findIndex((q) => at(minoCells(q), x, y));
  return m < 0 ? fail('지울 것이 없어요', [{ x, y }]) : { ok: true, draft: eraseMino(d, m) };
}

export function setGoal(d: Draft, house: number, color: 'red' | 'blue', n: number): Edit {
  const bin = d.bins[house];
  if (!bin || n < 0 || n > MAX_QUEUE) return fail('집 목표를 바꿀 수 없어요');
  const next = copy(d);
  next.bins[house]![color] = n;
  return commit(next, []);
}

export function setQueue(d: Draft, queue: Level['queue']): Edit {
  if (queue.length < 1) return fail('햄스터가 한 마리는 있어야 해요');
  if (queue.length > MAX_QUEUE) return fail(`햄스터는 ${MAX_QUEUE}마리까지`);
  const next = copy(d);
  next.queue = queue.map((q) => (q.kind === ('normal' as HamKind) ? { color: q.color, inject: q.inject } : { ...q }));
  return commit(next, []);
}

export function toggleAllowed(d: Draft, id: string): Edit {
  const next = copy(d);
  const list: string[] = MINOS.some((m) => m.id === id) ? next.allowed.minos : next.allowed.parts;
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  return commit(next, []);
}

/** 판 크기 바꾸기. 밖으로 나가는 것은 치운다. 바닥을 기준으로 유지한다 */
export function resize(d: Draft, w: number, h: number): Edit {
  if (!(WIDTHS as readonly number[]).includes(w) || !(HEIGHTS as readonly number[]).includes(h)) return fail('그 크기는 안 돼요');
  const dy = h - d.h;
  const down = <T extends XY>(o: T): T => ({ ...o, y: o.y + dy });
  const next: Draft = { ...copy(d), w, h };
  const fits = (c: XY) => c.x >= 0 && c.y >= 0 && c.x < w && c.y < h;
  next.minos = d.minos.map(down).filter((m) => minoCells(m).every(fits));
  next.cats = d.cats.map(down).filter((c) => catCells(c).every(fits));
  next.seeds = d.seeds.map(down).filter(fits);
  next.parts = d.parts.map(down).filter((p) => next.minos.some((m) => at(minoCells(m), p.x, p.y)));
  next.bins = Array.from({ length: binCount(w) }, (_, i) => ({ ...(d.bins[i] ?? { red: 0, blue: 0 }) }));
  return commit(next, []);
}

export interface Problem {
  reason: string;
  /** 어느 도구를 고치면 되는가 */
  where: 'goal' | 'seed' | 'tray' | 'board';
}

/** 해 보기 전에 고쳐야 할 것 */
export function problems(d: Draft): Problem[] {
  const out: Problem[] = [];
  for (const color of ['red', 'blue'] as const) {
    const hams = d.queue.filter((q) => q.color === color).length;
    const goal = d.bins.reduce((n, b) => n + b[color], 0);
    if (hams !== goal) out.push({ reason: `${color === 'red' ? '빨강' : '파랑'}: 햄스터 ${hams}, 집 ${goal}`, where: 'goal' });
  }
  if (d.seeds.length !== SEEDS) out.push({ reason: `씨앗 ${d.seeds.length}/${SEEDS}`, where: 'seed' });
  if (d.allowed.minos.length + d.allowed.parts.length === 0) out.push({ reason: '트레이가 비었어요', where: 'tray' });
  try {
    if (!out.length && evaluate(boardOf(d), toLevel(d)).cleared) out.push({ reason: '아무것도 안 놓아도 풀려요', where: 'board' });
  } catch (e) {
    out.push({ reason: (e as Error).message, where: 'board' });
  }
  return out;
}

/** 배치의 블록을 위에서 놓을 수 있는 차례로 다시 늘어놓는다 (집었다 놓으면 순서가 섞인다) */
function orderLayout(d: Draft, layout: Layout): Layout {
  const board = boardOf(d);
  const left = [...layout.minos];
  const minos: LevelMino[] = [];
  while (left.length) {
    const i = left.findIndex((m) => landings(board, m.id, m.r).some((p) => p.x === m.x && p.y === m.y));
    if (i < 0) return layout;
    const m = left.splice(i, 1)[0]!;
    board.placeCells(m.id, m.r, srsCells(m.id, m.r), m.x, m.y);
    minos.push(m);
  }
  return { minos, parts: layout.parts };
}

/** 직접 깬 배치를 풀이로 삼는다. 씨앗까지 먹은 클리어여야 한다 */
export function solve(d: Draft, layout: Layout): { ok: true; draft: Draft } | { ok: false; reason: string } {
  const before = problems(d);
  if (before.length) return { ok: false, reason: before[0]!.reason };
  const draft: Draft = { ...copy(d), solution: orderLayout(d, layout) };
  const { error, result } = verifyLevel(toLevel(draft));
  if (result?.cleared && result.seeds.size < SEEDS) return { ok: false, reason: '씨앗까지 먹어야 공유할 수 있어요' };
  return error ? { ok: false, reason: error } : { ok: true, draft };
}
