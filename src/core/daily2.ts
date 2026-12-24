/**
 * 오늘의 퍼즐 (v2). 순수 로직: 한국 시간 날짜를 씨앗으로 쉬움·어려움 두 판. 같은 날짜 → 같은 판.
 *  - 쉬움: 옛 쌓기 생성기(daily.ts stackOnce)의 풀이를 v2 엔진으로 다시 판정
 *  - 어려움: 요일마다 다른 맛. 풀이를 먼저 만들고, 그날 요소와 놓은 것 하나하나가 꼭 필요한지 검사
 * 생성기(growPuzzle·sorterPuzzle·machinePuzzle)는 끝없는 굴(rogue2.ts)도 같이 쓴다.
 * 만든 판은 모두 verifyLevel 을 통과한 것만 돌려준다. 시간에 따른 중단이 없어 결과가 늘 같다.
 */
import { MINOS } from '../data/minos';
import { PRICES } from '../data/prices';
import { Board, findDef } from './board';
import type { HamKind, HamTrace, LiveResult, XY } from './contract';
import { machineOnce, rngFrom, stackOnce, type MachineOpts, type StackOpts } from './daily';
import { buildFixed, NO_BUDGET, placeLevelPart, srsCells, type Layout, type Level, type LevelMino, type LevelPart } from './level';
import { computeLinks } from './links';
import { evaluate } from './live';
import { buildShape, rotateShape } from './mino';
import { landings } from './reach';
import { binCount, E, W, type PartType, type ShapeCell } from './types';
import { placeSolution, verifyLevel } from './verify';

export type DailyKind = 'easy' | 'hard';
/** 어려움의 요일별 맛 */
export type Flavor = 'machine' | 'tramp' | 'cat' | 'cannon' | 'warp' | 'sorter' | 'mix';
/** 생성기가 반드시 쓰게 만드는 요소 */
export type Feature = 'tramp' | 'cannon' | 'warp' | 'cat';

export const FLAVOR_NAMES: Record<Flavor, string> = {
  machine: '기계',
  tramp: '트램폴린',
  cat: '고양이',
  cannon: '대포',
  warp: '굴',
  sorter: '색깔 문',
  mix: '전부 섞기',
};

/** 월요일부터 */
const WEEK: Flavor[] = ['machine', 'tramp', 'cat', 'cannon', 'warp', 'sorter', 'mix'];
export function flavorOf(date: string): Flavor {
  return WEEK[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]!;
}
export function daily2Id(date: string, kind: DailyKind): string {
  return `daily2-${date}-${kind}`;
}

export type Rand = () => number;
const ri = (rand: Rand, n: number): number => Math.floor(rand() * n);
const pick = <T>(rand: Rand, xs: readonly T[]): T => xs[ri(rand, xs.length)]!;
function shuffled<T>(rand: Rand, xs: readonly T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = ri(rand, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const ALL_MINOS = MINOS.map((d) => d.id);
const TUBES = ALL_MINOS.filter((id) => id.includes('tube'));
const EMPTIES = ALL_MINOS.filter((id) => id.endsWith('empty'));
const MACHINE_PARTS: PartType[] = ['switch', 'sensor', 'motor', 'gear'];

export type Queue = Level['queue'];

export function emptyBins(w: number, fill = 0): Level['bins'] {
  return Array.from({ length: binCount(w) }, () => ({ red: fill, blue: fill }));
}

export function randomQueue(rand: Rand, n: number, inject: 'left' | 'right'): Queue {
  return Array.from({ length: n }, () => ({ color: rand() < 0.5 ? ('red' as const) : ('blue' as const), inject }));
}

/** 풀이를 놓고 굴린 결과. 놓을 수 없으면 null */
export function play(level: Level, layout: Layout): { board: Board; result: LiveResult } | null {
  try {
    const built = buildFixed(level);
    if (placeSolution(level, built, layout)) return null;
    return { board: built.board, result: evaluate(built.board, level) };
  } catch {
    return null;
  }
}
/** 풀이로 전원 귀가하는가 (씨앗·par 는 보지 않는다) */
export function solves(level: Level, layout: Layout = level.solution!): boolean {
  return play(level, layout)?.result.cleared === true;
}

/** 그 요소를 뺀 판 (부품은 풀이에서 빼고, 고양이는 판에서, 햄스터 종류는 보통으로) */
export function without(level: Level, what: PartType | 'cats' | 'kinds' | 'gears'): Level {
  const sol = level.solution!;
  if (what === 'cats') return { ...level, cats: [] };
  if (what === 'kinds') return { ...level, queue: level.queue.map(({ color, inject }) => ({ color, inject })) };
  const drop: PartType[] = what === 'gears' ? ['sensor', 'motor', 'gear'] : [what];
  return { ...level, solution: { minos: sol.minos, parts: sol.parts.filter((p) => !drop.includes(p.type)) } };
}

/** 블록·부품 하나를 빼도 풀리는 것이 있으면 false */
function tight(level: Level): boolean {
  const { minos, parts } = level.solution!;
  for (let i = 0; i < minos.length; i++) {
    const m = minos[i]!;
    const cells = srsCells(m.id, m.r).map((c) => `${m.x + c.x},${m.y + c.y}`);
    // 그 블록 위에 얹은 부품도 같이 뺀다
    const layout = { minos: minos.filter((_, k) => k !== i), parts: parts.filter((p) => !cells.includes(`${p.x},${p.y}`)) };
    if (solves(level, layout)) return false;
  }
  return parts.every((p, i) => {
    // 굴은 짝을 같이 뺀다
    const rest = parts.filter((q, k) => k !== i && !(p.type === 'warp' && q.type === 'warp' && q.pair === p.pair));
    return !solves(level, { minos, parts: rest });
  });
}

/** 햄스터들이 지나가며 씨앗을 먹을 수 있는 칸 */
function walked(board: Board, result: LiveResult): XY[] {
  const seen = new Map<number, XY>();
  for (const h of result.hams)
    for (const s of h.steps) if (board.inBounds(s.x, s.y) && board.at(s.x, s.y)?.kind !== 'empty') seen.set(board.idx(s.x, s.y), { x: s.x, y: s.y });
  return [...seen.values()];
}

/** 서로 떨어진 세 칸. 빈 판에서도 지나가는 칸은 뒤로 */
function chooseSeeds(rand: Rand, level: Level, layout: Layout): XY[] | null {
  const solved = play(level, layout);
  if (!solved) return null;
  const free = buildFixed(level).board;
  const already = new Set(walked(free, evaluate(free, level)).map((c) => `${c.x},${c.y}`));
  const cells = shuffled(rand, walked(solved.board, solved.result)).sort((a, b) => Number(already.has(`${a.x},${a.y}`)) - Number(already.has(`${b.x},${b.y}`)));
  for (const gap of [4, 3, 2]) {
    const out: XY[] = [];
    for (const c of cells) if (out.length < 3 && out.every((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) >= gap)) out.push(c);
    if (out.length === 3) return out;
  }
  return null;
}

/** 통 목표를 풀이 결과로 채우고 씨앗·par 를 달아 검증한다. 안 맞으면 null */
export function finish(rand: Rand, draft: Level, solution: Layout, needed: (level: Level) => boolean = () => true): Level | null {
  const open: Level = { ...draft, bins: emptyBins(draft.w, 99), seeds: [], budget: NO_BUDGET };
  const first = play(open, solution);
  if (!first?.result.cleared) return null;
  const level: Level = {
    ...open,
    bins: first.result.bins.map(([red, blue]) => ({ red, blue })),
    solution,
    par: solution.minos.length + solution.parts.length,
  };
  const seeds = chooseSeeds(rand, level, solution);
  if (!seeds) return null;
  level.seeds = seeds;
  if (!needed(level) || !tight(level)) return null;
  return verifyLevel(level).error ? null : level;
}

// ---------------- 길 키우기 ----------------

export interface GrowOpts {
  id: string;
  name: string;
  w: number;
  h: number;
  queue: Queue;
  tubes: readonly string[];
  empties: readonly string[];
  /** 고정 장애물 개수 */
  obstacles: number;
  /** 놓는 블록 수 [최소, 최대] */
  pieces: [number, number];
  features: readonly Feature[];
  allowed: Level['allowed'];
  /** 고양이가 받침으로도 꼭 필요해야 한다 */
  catSupport?: boolean;
}

interface Growth {
  board: Board;
  level: Level;
  minos: LevelMino[];
  parts: LevelPart[];
  result: LiveResult;
}

const signature = (r: LiveResult): string =>
  r.hams.map((h) => `${h.outcome}:${h.why}:${h.steps.map((s) => `${s.x},${s.y}`).join(' ')}`).join('|');
const count = (r: LiveResult, t: string): number => r.hams.reduce((n, h) => n + h.steps.reduce((m, s) => m + s.events.filter((e) => e.t === t).length, 0), 0);
const EVENT: Record<Exclude<Feature, 'cat'>, string> = { tramp: 'bounce', cannon: 'fire', warp: 'warp' };
const cellsAt = (m: LevelMino, cells: ShapeCell[]) => cells.map((c) => ({ x: m.x + c.x, y: m.y + c.y, cell: c.cell }));

/** 블록(과 부품)을 놓아 보고, ok 면 그대로 두고 아니면 되돌린다 */
function attempt(g: Growth, mino: LevelMino | null, parts: LevelPart[], ok: (next: LiveResult) => boolean): boolean {
  const placed = mino ? g.board.placeCells(mino.id, mino.r, srsCells(mino.id, mino.r), mino.x, mino.y) : null;
  if (mino && !placed) return false;
  const added: number[] = [];
  let good = true;
  for (const p of parts) {
    if (placeLevelPart(g.board, p)) {
      good = false;
      break;
    }
    added.push(g.board.idx(p.x, p.y));
  }
  if (good) {
    const next = evaluate(g.board, g.level);
    if (ok(next)) {
      g.result = next;
      if (mino) g.minos.push(mino);
      g.parts.push(...parts);
      return true;
    }
  }
  for (const i of added) g.board.parts.delete(i);
  if (placed) g.board.removeUid(placed.uid);
  return false;
}

function spots(g: Growth, id: string, r: number): LevelMino[] {
  return landings(g.board, id, r).map((p) => ({ id, r, x: p.x, y: p.y }));
}

/** 못 온(또는 마지막) 마리가 멈춘 곳 둘레: 다음 블록이 덮어야 할 칸들 */
function frontier(h: HamTrace, board: Board): Set<number> {
  const out = new Set<number>();
  const add = (x: number, y: number) => {
    if (board.inBounds(x, y)) out.add(board.idx(x, y));
  };
  if (h.blame) {
    add(h.blame.x, h.blame.y);
    add(h.blame.x, h.blame.y - 1);
  }
  for (const s of h.steps.slice(-3)) {
    add(s.x, s.y);
    add(s.x, s.y + 1);
  }
  // 낙하하는 길목은 어디서든 받아낼 수 있다
  for (const s of h.steps) if (s.mode !== 'roll') add(s.x, s.y);
  return out;
}

function extend(rand: Rand, g: Growth, o: GrowOpts): boolean {
  const h = g.result.hams[g.result.hams.length - 1]!;
  const near = frontier(h, g.board);
  const before = signature(g.result);
  for (let k = 0; k < 10; k++) {
    const empty = o.empties.length > 0 && rand() < 0.18;
    const id = pick(rand, empty ? o.empties : o.tubes);
    const r = ri(rand, 4);
    const shape = srsCells(id, r);
    const near2 = spots(g, id, r).filter((m) => cellsAt(m, shape).some((c) => near.has(g.board.idx(c.x, c.y))));
    for (const m of shuffled(rand, near2).slice(0, 8)) {
      const mine = new Set(cellsAt(m, shape).map((c) => `${c.x},${c.y}`));
      const used = attempt(g, m, [], (next) => {
        if (signature(next) === before || next.hams.length < g.result.hams.length) return false;
        const last = next.hams[next.hams.length - 1]!;
        if (last.why === 'loop') return false;
        // 튜브는 햄스터가 지나가야 하고, 빈 블록은 받침·가림막이 된다
        return empty || next.hams.some((t) => t.steps.some((s) => mine.has(`${s.x},${s.y}`)));
      });
      if (used) return true;
    }
  }
  return false;
}

/** 튜브 경로의 끝 칸 (부품 없음) */
function tubeEnds(board: Board): XY[] {
  const out: XY[] = [];
  for (let y = 0; y < board.h; y++)
    for (let x = 0; x < board.w; x++) {
      const c = board.at(x, y);
      if (c?.kind === 'tube' && c.end && !board.partAt(x, y)) out.push({ x, y });
    }
  return out;
}

function addFeature(rand: Rand, g: Growth, o: GrowOpts, f: Exclude<Feature, 'cat'>): boolean {
  const ev = EVENT[f];
  const done = (next: LiveResult) => count(next, ev) > 0 && next.hams[next.hams.length - 1]!.why !== 'loop' && next.home >= g.result.home;
  const onPath = new Set(g.result.hams.flatMap((h) => h.steps.map((s) => `${s.x},${s.y}`)));
  if (f === 'cannon') {
    const ends = tubeEnds(g.board).filter((c) => onPath.has(`${c.x},${c.y}`) && g.board.at(c.x, c.y)!.inner & (E | W));
    return shuffled(rand, ends).some((c) => attempt(g, null, [{ ...c, type: 'cannon' }], (n) => done(n) && n.hams.some((h) => h.steps.some((s) => s.mode === 'fly'))));
  }
  const bounced = (n: LiveResult) => done(n) && n.hams.some((h) => h.steps.some((s) => s.mode === 'jump'));
  if (f === 'tramp') {
    const falls = g.result.hams.flatMap((h) => [...h.steps.filter((s) => s.mode === 'fall'), ...(h.blame ? [h.blame] : [])]);
    // 이미 놓인 빈칸 위, 아니면 낙하 길목에 빈 블록을 놓고 그 위
    for (const c of shuffled(rand, falls).slice(0, 8)) {
      const dirs = shuffled(rand, ['left', 'right'] as const);
      if (g.board.at(c.x, c.y)?.kind === 'empty') {
        if (dirs.some((dir) => attempt(g, null, [{ x: c.x, y: c.y, type: 'tramp', dir }], bounced))) return true;
        continue;
      }
      if (!g.board.isFree(c.x, c.y) || !o.empties.length) continue;
      const id = pick(rand, o.empties);
      const r = ri(rand, 4);
      const shape = srsCells(id, r);
      for (const m of shuffled(rand, spots(g, id, r).filter((s) => cellsAt(s, shape).some((q) => q.x === c.x && q.y === c.y))).slice(0, 3))
        if (dirs.some((dir) => attempt(g, m, [{ x: c.x, y: c.y, type: 'tramp', dir }], bounced))) return true;
    }
    return false;
  }
  // 굴: 지나가는 튜브 끝 하나 + 판의 다른 끝(또는 새 튜브의 끝)
  const mouths = shuffled(rand, tubeEnds(g.board).filter((c) => onPath.has(`${c.x},${c.y}`)));
  const warp = (a: XY, b: XY, m: LevelMino | null) =>
    attempt(g, m, [{ ...a, type: 'warp', pair: 0 }, { ...b, type: 'warp', pair: 0 }], done);
  for (const a of mouths) {
    for (const b of shuffled(rand, tubeEnds(g.board))) if ((a.x !== b.x || a.y !== b.y) && warp(a, b, null)) return true;
    for (let k = 0; k < 4; k++) {
      const id = pick(rand, o.tubes);
      const r = ri(rand, 4);
      const shape = srsCells(id, r);
      for (const m of shuffled(rand, spots(g, id, r)).slice(0, 6))
        for (const c of cellsAt(m, shape)) if (c.cell.end && warp(a, { x: c.x, y: c.y }, m)) return true;
    }
  }
  return false;
}

/** 길 하나를 키워 본다. 실패하면 null (부르는 쪽이 같은 rand 로 다시 부른다) */
export function growPuzzle(rand: Rand, o: GrowOpts): Level | null {
  const cat = o.features.includes('cat');
  const queue: Queue = o.queue.map((q, i) => (cat && i === 0 ? { ...q, kind: 'brave' as HamKind } : { ...q }));
  const inletX = queue[0]!.inject === 'left' ? 0 : o.w - 1;
  const level: Level = {
    id: o.id,
    name: o.name,
    mechanic: '',
    w: o.w,
    h: o.h,
    queue,
    bins: emptyBins(o.w, 99),
    allowed: o.allowed,
    budget: NO_BUDGET,
    seeds: [],
    fixed: { minos: [], parts: [] },
  };
  if (cat) {
    // 투입구 열 가까이 떠 있어야 받침으로도 시선으로도 걸린다
    const x = inletX === 0 ? ri(rand, 3) : o.w - 2 - ri(rand, 3);
    level.cats = [{ x, y: 3 + ri(rand, o.h - 4), look: pick(rand, ['left', 'right', 'both'] as const) }];
  }
  const g: Growth = { board: buildFixed(level).board, level, minos: [], parts: [], result: undefined as unknown as LiveResult };
  let fixedCount = 0;
  for (let k = 0; k < o.obstacles * 6 && fixedCount < o.obstacles; k++) {
    const id = pick(rand, EMPTIES);
    const r = ri(rand, 4);
    const x = ri(rand, o.w);
    const y = 3 + ri(rand, o.h - 3);
    const shape = srsCells(id, r);
    // 스폰 자리(위 세 줄)와 투입구 열은 비운다
    if (shape.some((c) => y + c.y < 3 || x + c.x === inletX)) continue;
    if (!g.board.placeCells(id, r, shape, x, y)) continue;
    level.fixed!.minos.push({ id, r, x, y });
    fixedCount++;
  }
  g.result = evaluate(g.board, level);
  const pending = o.features.filter((f): f is Exclude<Feature, 'cat'> => f !== 'cat');
  const missing = () => pending.filter((f) => count(g.result, EVENT[f]) === 0);
  for (let turn = 0; turn < o.pieces[1] + 3; turn++) {
    const need = missing();
    if (g.result.cleared && !need.length && g.minos.length >= o.pieces[0]) break;
    if (need.length && g.minos.length >= 1 && (g.result.cleared || rand() < 0.6) && addFeature(rand, g, o, pick(rand, need))) continue;
    if (g.minos.length >= o.pieces[1]) continue;
    if (!extend(rand, g, o)) break;
  }
  if (!g.result.cleared || missing().length || g.minos.length < o.pieces[0]) return null;
  return finish(rand, level, { minos: g.minos, parts: g.parts }, (lv) => {
    for (const f of pending) if (solves(without(lv, f))) return false;
    if (!cat) return true;
    // 용감이가 고양이를 쫓아내야만 하고 (보통 햄스터면 막힌다), 요청하면 고양이가 받침이기도 해야 한다
    const brave = { ...lv, queue: lv.queue.map(({ color, inject }) => ({ color, inject })) };
    return !solves(brave) && (!o.catSupport || !solves(without(lv, 'cats')));
  });
}

// ---------------- 색깔 문 ----------------

/** 옛 기계 판의 갈림길 뼈대: [id, r, x, y, 늘 고정] */
const FORK: [string, number, number, number, boolean][] = [
  ['L-tube', 1, 0, 6, true],
  ['J-tube', 3, 3, 6, true],
  ['O-empty', 0, 1, 4, true],
  ['L-empty', 1, 0, 3, false],
  ['I-tube', 0, 3, 2, false],
  ['J-tube', 1, 0, 1, false],
  ['O-empty', 0, 4, 4, false],
];

const swapSides = (s: number): number => (s & ~(E | W)) | (s & E ? W : 0) | (s & W ? E : 0);
const cellKey = (c: { x: number; y: number; cell: ShapeCell['cell'] }) => `${c.x},${c.y},${c.cell.kind},${c.cell.inner}`;

/** 그 칸들을 차지하는 블록 자세 (SRS 좌표) */
function poseOf(cells: { x: number; y: number; cell: ShapeCell['cell'] }[], width: number): LevelMino {
  const want = cells.map(cellKey).sort().join(';');
  const top = Math.min(...cells.map((c) => c.y));
  for (const id of ALL_MINOS)
    for (let r = 0; r < 4; r++) {
      const shape = srsCells(id, r);
      for (let x = -3; x < width; x++)
        for (let y = top - 3; y <= top; y++)
          if (shape.map((c) => cellKey({ x: x + c.x, y: y + c.y, cell: c.cell })).sort().join(';') === want) return { id, r, x, y };
    }
  throw new Error('맞는 블록이 없다');
}

export interface SorterOpts {
  id: string;
  name: string;
  /** 플레이어가 쓸 수 있는 블록. 모자란 뼈대 블록은 고정한다 */
  minos: readonly string[];
  q: number;
}

export function sorterPuzzle(rand: Rand, o: SorterOpts): Level | null {
  const mirror = rand() < 0.5;
  const w = rand() < 0.5 ? 8 : 10;
  const dx = w === 10 ? ri(rand, 2) * 2 : 0;
  // 뼈대 좌표는 옛 판(돌린 모양의 왼쪽 위) 기준. 뒤집으면 다른 블록 id 가 된다
  const pose = (id: string, r: number, x: number, y: number) =>
    poseOf(
      rotateShape(buildShape(findDef(id)), r).map((c) => {
        const at = { x: x + dx + c.x, y: y + c.y, cell: c.cell };
        return mirror ? { x: w - 1 - at.x, y: at.y, cell: { ...c.cell, inner: swapSides(c.cell.inner) } } : at;
      }),
      w,
    );
  const fixed: LevelMino[] = [];
  const mine: LevelMino[] = [];
  for (const [id, r, x, y, always] of FORK) {
    const m = pose(id, r, x, y);
    if (always || !o.minos.includes(m.id) || rand() < 0.3) fixed.push(m);
    else mine.push(m);
  }
  const inject = mirror ? 'right' : 'left';
  const queue = randomQueue(rand, o.q, inject);
  if (new Set(queue.map((q) => q.color)).size < 2) queue[1 + ri(rand, queue.length - 1)]!.color = queue[0]!.color === 'red' ? 'blue' : 'red';
  const forkX = mirror ? w - 1 - (3 + dx) : 3 + dx;
  const sorter: LevelPart = { x: forkX, y: 6, type: 'sorter', common: 'N', start: rand() < 0.5 ? 'A' : 'B' };
  const level: Level = {
    id: o.id,
    name: o.name,
    mechanic: '',
    w,
    h: 9,
    queue,
    bins: emptyBins(w, 99),
    allowed: { minos: [...o.minos], parts: ['sorter'] },
    budget: NO_BUDGET,
    fixed: { minos: fixed, parts: [] },
  };
  // 빠진 블록이 섞여도 받침이 있는 순서를 찾는다
  const order: LevelMino[] = [];
  const board = buildFixed(level).board;
  const left = [...mine];
  while (left.length) {
    const i = left.findIndex((m) => landings(board, m.id, m.r).some((p) => p.x === m.x && p.y === m.y));
    if (i < 0) return null;
    const m = left.splice(i, 1)[0]!;
    board.placeCells(m.id, m.r, srsCells(m.id, m.r), m.x, m.y);
    order.push(m);
  }
  // 갈래는 블록을 다 놓아야 생긴다
  if (computeLinks(board).link[board.idx(forkX, 6)]! === 0) return null;
  return finish(rand, level, { minos: order, parts: [sorter] }, (lv) => !solves(without(lv, 'sorter')));
}

// ---------------- 기계 ----------------

export function machinePuzzle(rand: Rand, id: string, o: MachineOpts): Level | null {
  const old = machineOnce(rand, id, PRICES, o);
  if (!old) return null;
  const draft: Level = {
    id,
    name: o.name,
    mechanic: '',
    w: old.w,
    h: old.h,
    queue: old.queue,
    bins: old.bins,
    allowed: { minos: [...o.allowed.minos], parts: MACHINE_PARTS },
    budget: NO_BUDGET,
    fixed: old.fixed,
  };
  const level = finishLoose(rand, draft, old.solution!, old.bins);
  return level && !solves(without(level, 'gears')) ? level : null;
}

/** 빼도 되는 부품은 처음부터 판에 고정해 둔 뒤 마무리한다 (통 목표가 그대로일 때) */
function finishLoose(rand: Rand, draft: Level, solution: Layout, bins: Level['bins']): Level | null {
  const fixed: Layout = { minos: [...(draft.fixed?.minos ?? [])], parts: [...(draft.fixed?.parts ?? [])] };
  const rest: Layout = { minos: [...solution.minos], parts: [...solution.parts] };
  for (const p of solution.parts) {
    const parts = rest.parts.filter((q) => q !== p);
    const lv = { ...draft, bins, fixed };
    if (solves(lv, { minos: rest.minos, parts })) {
      rest.parts = parts;
      fixed.parts.push(p);
    }
  }
  return finish(rand, { ...draft, fixed }, rest);
}

// ---------------- 데일리 ----------------

const EASY: StackOpts = {
  name: '오늘의 쌓기',
  mechanic: '',
  tubes: TUBES,
  empties: EMPTIES,
  w: [8, 1],
  h: [8, 2],
  n: [2, 2],
  q: [2, 2],
  inlets: 1,
  allowed: { minos: ALL_MINOS, parts: [] },
  budgetMul: 2,
  smart: true,
};

function easyOnce(rand: Rand, id: string, o: StackOpts): Level | null {
  const old = stackOnce(rand, id, PRICES, o);
  if (!old) return null;
  const draft: Level = {
    id,
    name: '오늘의 쌓기',
    mechanic: '',
    w: old.w,
    h: old.h,
    queue: old.queue,
    bins: old.bins,
    allowed: { minos: ALL_MINOS, parts: [] },
    budget: NO_BUDGET,
    fixed: old.fixed,
  };
  return finishLoose(rand, draft, old.solution!, old.bins);
}

/** 한 번 시도. round 가 크면 조금 쉽게 */
type Maker = (rand: Rand, round: number) => Level | null;

function hardMaker(date: string, id: string, rand: Rand): Maker {
  const flavor = flavorOf(date);
  const name = `오늘의 ${FLAVOR_NAMES[flavor]}`;
  // 판 크기·투입구·마릿수는 퍼즐마다 한 번 정한다 (시도마다 뽑으면 쉬운 꼴만 남는다)
  const w = pick(rand, [6, 8, 8, 10]);
  const h = 8 + ri(rand, 3);
  const inject = rand() < 0.5 ? ('left' as const) : ('right' as const);
  const queue = randomQueue(rand, 2 + ri(rand, 2), inject);
  if (flavor === 'machine') {
    const o: MachineOpts = { name, name2: name, fixAll: false, twoProb: rand() < 0.35 ? 1 : 0, q: [4, 3], allowed: { minos: ALL_MINOS, parts: MACHINE_PARTS }, budgetMul: 2 };
    return (r) => machinePuzzle(r, id, o);
  }
  if (flavor === 'sorter') {
    const q = 3 + ri(rand, 3);
    return (r) => sorterPuzzle(r, { id, name, minos: ALL_MINOS, q });
  }
  const mixes: Feature[][] = shuffled(rand, [['tramp', 'cannon'], ['cannon', 'cat'], ['tramp', 'cat'], ['tramp', 'warp']]);
  const base: Omit<GrowOpts, 'features' | 'pieces' | 'allowed'> = { id, name, w, h, queue, tubes: TUBES, empties: EMPTIES, obstacles: 1 + ri(rand, 2) };
  return (r, round) => {
    const features: Feature[] = flavor === 'mix' ? mixes[round % mixes.length]! : [flavor];
    const parts = features.filter((f): f is Exclude<Feature, 'cat'> => f !== 'cat');
    return growPuzzle(r, {
      ...base,
      // 오래 못 찾으면 넓은 판으로
      w: round < 2 ? w : 8,
      features,
      pieces: [2, 4],
      catSupport: flavor === 'cat' && round < 3,
      allowed: { minos: ALL_MINOS, parts },
    });
  };
}

const ROUND = 150;

/** 그날의 퍼즐. 같은 날짜·종류면 언제 어디서나 같은 판 */
export function daily2Level(date: string, kind: DailyKind): Level {
  const id = daily2Id(date, kind);
  const rand = rngFrom(id);
  let make: Maker;
  if (kind === 'easy') {
    const o: StackOpts = { ...EASY, w: [pick(rand, [6, 8, 8]), 1], h: [8 + ri(rand, 2), 1], q: [2 + ri(rand, 2), 1] };
    make = (r, round) => easyOnce(r, id, round < 2 ? o : EASY);
  } else make = hardMaker(date, id, rand);
  for (let k = 0; k < 6000; k++) {
    const level = make(rand, Math.floor(k / ROUND));
    if (level) return level;
  }
  throw new Error(`데일리 퍼즐을 만들지 못했다: ${id}`);
}
