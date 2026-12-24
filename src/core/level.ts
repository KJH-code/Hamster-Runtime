/**
 * 레벨 형식 · JSON 불러오기/저장 · 판정. 순수 로직.
 *
 * 레벨 = 판 크기, 대기열(고정 순서), 통별 색 마릿수 조건, 사용 가능한 미노·부품 종류, 예산,
 *        (선택) 고정 미노·부품, (선택) 참조 풀이.
 * 클리어 = 대기열을 끝까지 돌린 뒤 모든 통의 색별 마릿수가 조건과 같고, 총 가격 ≤ 예산.
 * v2 레벨(docs/V2.md 7절)은 씨앗·고양이·supply·par 를 더 갖고 예산이 없다. 판정은 live.ts, 풀이 검증은 verify.ts.
 * 미노 좌표는 중력 모드(SRS) 자세 {r, x, y} — stack.ts 의 cellsOf 기준.
 */
import { MINOS, type MinoDef } from '../data/minos';
import type { PriceTable } from '../data/prices';
import { Board, findDef } from './board';
import { HAM_KINDS, type Cat, type HamKind, type XY } from './contract';
import { QueueRun, type QueueItem, type Tally } from './hamster';
import { computeLinks } from './links';
import { isJunctionPart, PART_NAMES, partRuleError, validCommon, WARP_PAIRS, warpCount } from './parts';
import { totalPrice, type Fixed } from './price';
import { srsPiece } from './srs';
import { Stack } from './stack';
import { binCount, E, N, S, SWITCH_STATES, W, type Part, type PartType, type Sides, type SwitchState } from './types';

export type ColorName = 'red' | 'blue';
export type SideName = 'N' | 'E' | 'S' | 'W';
export const PART_TYPES: readonly PartType[] = ['sensor', 'gear', 'motor', 'switch', 'plug', 'tramp', 'cannon', 'warp', 'sorter'];

export interface LevelMino {
  id: string;
  r: number;
  x: number;
  y: number;
}
export interface LevelPart {
  x: number;
  y: number;
  type: PartType;
  /** motor: cw·ccw, tramp: left·right */
  dir?: 'cw' | 'ccw' | 'left' | 'right';
  /** switch·sorter: 공통 갈래 */
  common?: SideName;
  /** switch·sorter: 시작 상태 */
  start?: SwitchState;
  /** warp: 짝 번호 */
  pair?: number;
}
export interface Layout {
  /** 떨어뜨리는 순서 (고정 미노는 순서 무관, 중력 검사 없음) */
  minos: LevelMino[];
  parts: LevelPart[];
}
export interface BinGoal {
  red: number;
  blue: number;
}
export interface Level {
  id: string;
  name: string;
  /** 이 레벨의 핵심 메커니즘 한 줄 (풀이 방법은 적지 않는다) */
  mechanic: string;
  w: number;
  h: number;
  /** kind 생략 = normal */
  queue: { color: ColorName; inject: 'left' | 'right'; kind?: HamKind }[];
  /** 통마다 하나 (길이 = 통 개수) */
  bins: BinGoal[];
  allowed: { minos: string[]; parts: PartType[] };
  /** v2 레벨은 예산이 없다 → NO_BUDGET */
  budget: number;
  /** v2: 해바라기씨 (정확히 3개) */
  seeds?: XY[];
  /** v2: 고양이. 생략 = 없음 */
  cats?: Cat[];
  /** v2: 종류(미노 id·부품)별 개수 제한. 적히지 않은 종류는 무제한 */
  supply?: Record<string, number>;
  /** v2: 왕관 기준 = 참조 풀이의 블록+부품 개수 */
  par?: number;
  fixed?: Layout;
  solution?: Layout;
  /** v2: 처음 나오는 요소 (안내용) */
  intro?: string;
}

/** budget 을 적지 않은 레벨의 예산 */
export const NO_BUDGET = 1_000_000;

export const BUDGET_MARGIN_PERCENT = 100;
/** 예산 = 참조 풀이 가격 × 2 (올림) */
export function budgetFromReference(price: number, marginPercent = BUDGET_MARGIN_PERCENT): number {
  return Math.ceil((price * (100 + marginPercent)) / 100);
}
export function overBudget(price: number, budget: number): boolean {
  return price > budget;
}

const SIDE_OF: Record<SideName, Sides> = { N, E, S, W };
export function sideName(s: Sides): SideName {
  return s === N ? 'N' : s === E ? 'E' : s === S ? 'S' : 'W';
}

export function queueItems(level: Level): QueueItem[] {
  return level.queue.map((q) => ({ color: q.color === 'red' ? 0 : 1, inject: q.inject }));
}

// ---------------- JSON ----------------

function fail(msg: string): never {
  throw new Error(`레벨 JSON: ${msg}`);
}
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(`${what} 는 객체여야 한다`);
  return v as Record<string, unknown>;
}
function arr(v: unknown, what: string): unknown[] {
  if (!Array.isArray(v)) fail(`${what} 는 배열이어야 한다`);
  return v;
}
function str(v: unknown, what: string): string {
  if (typeof v !== 'string') fail(`${what} 는 문자열이어야 한다`);
  return v;
}
function int(v: unknown, what: string, min = 0): number {
  if (!isInt(v) || v < min) fail(`${what} 는 ${min} 이상의 정수여야 한다`);
  return v;
}

function parseMino(v: unknown, what: string): LevelMino {
  const o = obj(v, what);
  return { id: str(o.id, `${what}.id`), r: int(o.r, `${what}.r`) % 4, x: int(o.x, `${what}.x`, -3), y: int(o.y, `${what}.y`, -3) };
}
function parsePart(v: unknown, what: string): LevelPart {
  const o = obj(v, what);
  const type = str(o.type, `${what}.type`) as PartType;
  if (!PART_TYPES.includes(type)) fail(`${what}.type 알 수 없음: ${type}`);
  const p: LevelPart = { x: int(o.x, `${what}.x`), y: int(o.y, `${what}.y`), type };
  if (type === 'motor') {
    if (o.dir !== 'cw' && o.dir !== 'ccw') fail(`${what}.dir 는 "cw" 또는 "ccw"`);
    p.dir = o.dir;
  }
  if (type === 'tramp') {
    if (o.dir !== 'left' && o.dir !== 'right') fail(`${what}.dir 는 "left" 또는 "right"`);
    p.dir = o.dir;
  }
  if (type === 'warp') {
    if (!WARP_PAIRS.includes(o.pair as number)) fail(`${what}.pair 는 0 또는 1`);
    p.pair = o.pair as number;
  }
  if (isJunctionPart(type)) {
    if (typeof o.common !== 'string' || !(o.common in SIDE_OF)) fail(`${what}.common 는 "N" "E" "S" "W" 중 하나`);
    p.common = o.common as SideName;
    const st = o.start ?? 'A';
    if (!SWITCH_STATES.includes(st as SwitchState)) fail(`${what}.start 는 "A" 또는 "B"`);
    p.start = st as SwitchState;
  }
  return p;
}
function parseLayout(v: unknown, what: string): Layout {
  const o = obj(v, what);
  return {
    minos: arr(o.minos ?? [], `${what}.minos`).map((m, i) => parseMino(m, `${what}.minos[${i}]`)),
    parts: arr(o.parts ?? [], `${what}.parts`).map((p, i) => parsePart(p, `${what}.parts[${i}]`)),
  };
}

const SEED_COUNT = 3;
function parseSeeds(v: unknown, w: number, h: number): XY[] {
  const seeds = arr(v, 'seeds').map((s, i) => {
    const o = obj(s, `seeds[${i}]`);
    const p = { x: int(o.x, `seeds[${i}].x`), y: int(o.y, `seeds[${i}].y`) };
    if (p.x >= w || p.y >= h) fail(`seeds[${i}] 가 판 밖이다`);
    return p;
  });
  if (seeds.length !== SEED_COUNT) fail(`seeds 는 정확히 ${SEED_COUNT}개`);
  if (new Set(seeds.map((s) => s.y * w + s.x)).size !== seeds.length) fail('seeds 가 겹친다');
  return seeds;
}
function parseCats(v: unknown, w: number, h: number): Cat[] {
  const taken = new Set<number>();
  return arr(v, 'cats').map((c, i) => {
    const o = obj(c, `cats[${i}]`);
    const x = int(o.x, `cats[${i}].x`);
    const y = int(o.y, `cats[${i}].y`);
    if (x + 1 >= w || y >= h) fail(`cats[${i}] 가 판 밖이다 (가로 2칸)`);
    if (o.look !== 'left' && o.look !== 'right' && o.look !== 'both') fail(`cats[${i}].look 는 "left" "right" "both" 중 하나`);
    for (const k of [y * w + x, y * w + x + 1]) {
      if (taken.has(k)) fail(`cats[${i}] 가 다른 고양이와 겹친다`);
      taken.add(k);
    }
    return { x, y, look: o.look };
  });
}

/** JSON 문자열 또는 이미 파싱된 값 → 검증된 Level. 틀리면 이유와 함께 throw */
export function parseLevel(input: string | unknown): Level {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      fail(`문법 오류 (${(e as Error).message})`);
    }
  }
  const o = obj(raw, '레벨');
  const w = int(o.w, 'w', 2);
  const h = int(o.h, 'h', 2);
  const queue = arr(o.queue, 'queue').map((q, i) => {
    const qo = obj(q, `queue[${i}]`);
    if (qo.color !== 'red' && qo.color !== 'blue') fail(`queue[${i}].color 는 "red" 또는 "blue"`);
    if (qo.inject !== 'left' && qo.inject !== 'right') fail(`queue[${i}].inject 는 "left" 또는 "right"`);
    const item: Level['queue'][number] = { color: qo.color, inject: qo.inject };
    if (qo.kind !== undefined) {
      if (!HAM_KINDS.includes(qo.kind as HamKind)) fail(`queue[${i}].kind 알 수 없음: ${String(qo.kind)}`);
      item.kind = qo.kind as HamKind;
    }
    return item;
  });
  if (queue.length === 0) fail('queue 가 비어 있다');
  const bins = arr(o.bins, 'bins').map((b, i) => {
    const bo = obj(b, `bins[${i}]`);
    return { red: int(bo.red, `bins[${i}].red`), blue: int(bo.blue, `bins[${i}].blue`) };
  });
  if (bins.length !== binCount(w)) fail(`bins 는 통 개수(${binCount(w)})만큼`);
  const al = obj(o.allowed, 'allowed');
  const allowed = {
    minos: arr(al.minos, 'allowed.minos').map((m, i) => str(m, `allowed.minos[${i}]`)),
    parts: arr(al.parts, 'allowed.parts').map((p, i) => {
      const t = str(p, `allowed.parts[${i}]`) as PartType;
      if (!PART_TYPES.includes(t)) fail(`allowed.parts 알 수 없음: ${t}`);
      return t;
    }),
  };
  const level: Level = {
    id: str(o.id, 'id'),
    name: str(o.name, 'name'),
    mechanic: str(o.mechanic ?? '', 'mechanic'),
    w,
    h,
    queue,
    bins,
    allowed,
    budget: o.budget === undefined ? NO_BUDGET : int(o.budget, 'budget'),
  };
  if (o.seeds !== undefined) level.seeds = parseSeeds(o.seeds, w, h);
  if (o.cats !== undefined) level.cats = parseCats(o.cats, w, h);
  if (o.supply !== undefined)
    level.supply = Object.fromEntries(Object.entries(obj(o.supply, 'supply')).map(([k, n]) => [k, int(n, `supply.${k}`)]));
  if (o.par !== undefined) level.par = int(o.par, 'par');
  if (o.fixed !== undefined) level.fixed = parseLayout(o.fixed, 'fixed');
  if (o.solution !== undefined) level.solution = parseLayout(o.solution, 'solution');
  if (o.intro !== undefined) level.intro = str(o.intro, 'intro');
  return level;
}

/** Level → JSON 문자열 (사람이 읽기 좋게) */
export function serializeLevel(level: Level): string {
  const out: Record<string, unknown> = {
    id: level.id,
    name: level.name,
    mechanic: level.mechanic,
    w: level.w,
    h: level.h,
    queue: level.queue,
    bins: level.bins,
    seeds: level.seeds,
    cats: level.cats,
    allowed: level.allowed,
    supply: level.supply,
    par: level.par,
    budget: level.budget,
  };
  // undefined 인 필드는 JSON 에 나오지 않는다
  if (level.budget === NO_BUDGET) {
    delete out.budget;
    if (!level.mechanic) delete out.mechanic;
  }
  if (level.fixed) out.fixed = level.fixed;
  if (level.solution) out.solution = level.solution;
  if (level.intro !== undefined) out.intro = level.intro;
  return compactJson(out) + '\n';
}

/** 들여쓴 JSON 이되, 안에 객체·배열이 없는 작은 객체·배열은 한 줄로 */
function compactJson(v: unknown): string {
  return JSON.stringify(v, null, 2)
    .replace(/\{\n\s+([^{}[\]]*?)\n\s+\}/g, (_, body: string) => `{ ${body.split(/,\n\s+/).join(', ')} }`)
    .replace(/\[\n\s+([^{}[\]]*?)\n\s+\]/g, (_, body: string) => `[${body.split(/,\n\s+/).join(', ')}]`);
}

// ---------------- 판 만들기 ----------------

export function toPart(lp: LevelPart, board: Board): Part {
  const p: Part = { type: lp.type };
  if (lp.type === 'motor') p.dir = lp.dir === 'ccw' ? -1 : 1;
  if (lp.type === 'tramp') p.dir = lp.dir === 'left' ? -1 : 1;
  if (lp.type === 'warp') p.pair = lp.pair ?? 0;
  if (isJunctionPart(lp.type)) {
    p.arms = computeLinks(board).link[board.idx(lp.x, lp.y)]!;
    p.common = SIDE_OF[lp.common!];
    p.start = lp.start ?? 'A';
  }
  return p;
}
export function fromPart(x: number, y: number, p: Part): LevelPart {
  const lp: LevelPart = { x, y, type: p.type };
  if (p.type === 'motor') lp.dir = p.dir === -1 ? 'ccw' : 'cw';
  if (p.type === 'tramp') lp.dir = p.dir === -1 ? 'left' : 'right';
  if (p.type === 'warp') lp.pair = p.pair ?? 0;
  if (isJunctionPart(p.type)) {
    lp.common = sideName(p.common!);
    lp.start = p.start ?? 'A';
  }
  return lp;
}

/** 부품 하나를 규칙대로 놓는다. 실패하면 이유 */
export function placeLevelPart(board: Board, lp: LevelPart): string | null {
  const err = partRuleError(board, lp.x, lp.y, lp.type);
  if (err) return `(${lp.x},${lp.y}) ${err}`;
  const p = toPart(lp, board);
  if (p.type === 'warp' && warpCount(board, p.pair!) >= 2) return `(${lp.x},${lp.y}) 짝 ${p.pair} 의 굴은 이미 둘이다`;
  if (isJunctionPart(p.type)) {
    if (!validCommon(p.arms!, p.common!))
      return `(${lp.x},${lp.y}) ${PART_NAMES[p.type]} 공통 갈래 ${lp.common} 는 쓸 수 없다 (양옆 직각 갈래가 둘 다 있어야 한다)`;
  }
  board.parts.set(board.idx(lp.x, lp.y), p);
  return null;
}

/** 스위치·색깔 문이 놓인 분기점의 갈래가 바뀌었으면 이유 */
export function brokenSwitch(board: Board): string | null {
  const links = computeLinks(board);
  for (const [i, p] of board.parts)
    if (isJunctionPart(p.type) && links.link[i] !== p.arms) return `${PART_NAMES[p.type]}${p.type === 'switch' ? '가' : '이'} 놓인 분기점의 갈래가 바뀐다`;
  return null;
}

export function srsCells(defId: string, r: number, defs: MinoDef[] = MINOS) {
  return srsPiece(findDef(defId, defs)).states[((r % 4) + 4) % 4]!;
}

export interface Built {
  board: Board;
  fixed: Fixed;
}

/** 고정 미노·부품만 놓인 판. 고양이 칸은 막아 둔다 */
export function buildFixed(level: Level, defs: MinoDef[] = MINOS): Built {
  const board = new Board(level.w, level.h);
  for (const c of level.cats ?? []) for (const x of [c.x, c.x + 1]) board.blocked.add(board.idx(x, c.y));
  const fixed: Fixed = { minos: new Set(), parts: new Set() };
  for (const m of level.fixed?.minos ?? []) {
    const p = board.placeCells(m.id, m.r, srsCells(m.id, m.r, defs), m.x, m.y);
    if (!p) throw new Error(`고정 미노 ${m.id} (${m.x},${m.y}) 를 놓을 수 없다`);
    fixed.minos.add(p.uid);
  }
  for (const lp of level.fixed?.parts ?? []) {
    const err = placeLevelPart(board, lp);
    if (err) throw new Error(`고정 부품: ${err}`);
    fixed.parts.add(board.idx(lp.x, lp.y));
  }
  return { board, fixed };
}

/**
 * 고정 판 위에 풀이를 놓는다. 미노는 적힌 순서대로 스폰에서 실제 조작(좌우·드롭·SRS 회전)으로
 * 도달할 수 있는 고정 자세여야 한다. 그다음 부품을 적힌 순서대로 규칙에 맞게 놓는다.
 * 사용 가능 종류에 없는 것을 쓰면 실패.
 */
export function applyLayout(level: Level, built: Built, layout: Layout, defs: MinoDef[] = MINOS): string | null {
  const { board } = built;
  const stack = new Stack(board, {}, defs);
  for (const [k, m] of layout.minos.entries()) {
    if (!level.allowed.minos.includes(m.id)) return `미노 ${m.id} 는 이 레벨에서 쓸 수 없다`;
    const ok = stack.reachableLocks(m.id).some((p) => p.r === m.r && p.x === m.x && p.y === m.y);
    if (!ok) return `${k + 1}번째 미노 ${m.id} r${m.r} (${m.x},${m.y}) 에 중력으로 도달할 수 없다`;
    board.placeCells(m.id, m.r, srsCells(m.id, m.r, defs), m.x, m.y);
    const broken = brokenSwitch(board);
    if (broken) return `${k + 1}번째 미노: ${broken}`;
  }
  for (const lp of layout.parts) {
    if (!level.allowed.parts.includes(lp.type)) return `부품 ${lp.type} 는 이 레벨에서 쓸 수 없다`;
    const err = placeLevelPart(board, lp);
    if (err) return err;
    const broken = brokenSwitch(board);
    if (broken) return broken;
  }
  return null;
}

// ---------------- 판정 ----------------

export interface Judgement {
  /** 대기열을 끝까지 돌렸는가 (루프면 false) */
  finished: boolean;
  loop: boolean;
  tally: Tally;
  /** 통별 조건 일치 */
  binsOk: boolean[];
  price: number;
  overBudget: boolean;
  clear: boolean;
}

/** 통 조건: 모든 통에서 빨강·파랑 마릿수가 정확히 같다 */
export function binsMatch(tally: Tally, goals: BinGoal[]): boolean[] {
  return goals.map((g, i) => {
    const b = tally.bins[i] ?? [0, 0];
    return b[0] === g.red && b[1] === g.blue;
  });
}

export function judge(level: Level, run: QueueRun, price: number): Judgement {
  const finished = run.done && !run.loop;
  const binsOk = binsMatch(run.tally, level.bins);
  const over = overBudget(price, level.budget);
  return {
    finished,
    loop: run.loop,
    tally: run.tally,
    binsOk,
    price,
    overBudget: over,
    clear: finished && binsOk.every(Boolean) && !over,
  };
}

/** 판을 대기열 끝까지 돌리고 판정 */
export function runAndJudge(level: Level, built: Built, prices: PriceTable): Judgement {
  const run = new QueueRun(built.board, queueItems(level));
  run.runAll();
  return judge(level, run, totalPrice(built.board, prices, built.fixed));
}

/** 풀이 검증: 놓을 수 있는가 + 클리어하는가. error 가 있으면 놓기부터 실패 */
export function verifyLayout(
  level: Level,
  layout: Layout,
  prices: PriceTable,
  defs: MinoDef[] = MINOS,
): { error: string | null; judgement: Judgement | null } {
  let built: Built;
  try {
    built = buildFixed(level, defs);
  } catch (e) {
    return { error: (e as Error).message, judgement: null };
  }
  const error = applyLayout(level, built, layout, defs);
  if (error) return { error, judgement: null };
  return { error: null, judgement: runAndJudge(level, built, prices) };
}
