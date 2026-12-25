/**
 * 끝없는 굴 (v2 로그라이크). 순수 로직: 런 상태, 층 생성, 돈·목숨·보상. 화면은 shell/modes/rogue.ts.
 * 옛 core/rogue.ts 의 뼈대를 그대로 잇는다.
 *  - 덱: 가진 블록·부품 종류만. 시작 = I·L·J 튜브 + O 빈. 목숨 3, 층 포기 = 목숨 -1 하고 다음 층
 *  - 돈: 이번 층 돈 = 층 예산(참조 풀이 값 × 배율, 올림) + 지갑. 깨면 남은 돈이 지갑으로, 씨앗 하나당 +1
 *  - 보상: 층을 깨면 3개(블록 / 부품 / 유물) 중 하나
 *  - 4층부터 고양이(용감이)·뚱이·꼬맹이가 가끔. 그 규칙이 실제로 쓰이는 판만 나온다
 * 같은 씨앗 + 같은 선택이면 같은 런.
 */
import { MINOS } from '../data/minos';
import { PRICES, type PriceTable } from '../data/prices';
import { RELICS2, type Relic } from '../data/relics2';
import { rngFrom } from './daily';
import { finish, growPuzzle, machinePuzzle, play, randomQueue, solves, sorterPuzzle, without, type Feature, type Rand } from './daily2';
import { buildFixed, PART_TYPES, type Layout, type Level, type LevelPart } from './level';
import { budgetMul } from './rogue';
import type { PartType } from './types';

export { budgetMul, weeklySeed } from './rogue';

export const START_MINOS = ['I-tube', 'L-tube', 'J-tube', 'O-empty'];
/** 이자 상한. 없으면 층마다 불어나 돈이 뜻을 잃는다 */
export const INTEREST_CAP = 5;
export const START_LIVES = 3;
const MACHINE_PARTS: PartType[] = ['switch', 'sensor', 'motor', 'gear'];
/** 보상으로 나오는 부품 */
export const REWARD_PARTS: PartType[] = ['plug', 'switch', 'sensor', 'motor', 'gear', 'tramp', 'cannon', 'warp', 'sorter'];

export type Reward = { kind: 'mino'; id: string } | { kind: 'part'; type: PartType } | { kind: 'relic'; id: string };

export interface RunState {
  v: 2;
  seed: string;
  /** 1층부터 */
  floor: number;
  lives: number;
  wallet: number;
  minos: string[];
  parts: PartType[];
  relics: string[];
  /** play = 층 풀기 전, reward = 보상 고르기, over = 끝 */
  phase: 'play' | 'reward' | 'over';
  offer: Reward[];
  /** 깬 층 수 */
  cleared: number;
}

export function newRun(seed: string): RunState {
  return { v: 2, seed, floor: 1, lives: START_LIVES, wallet: 0, minos: [...START_MINOS], parts: [], relics: [], phase: 'play', offer: [], cleared: 0 };
}

export const relic = (id: string): Relic | undefined => RELICS2.find((r) => r.id === id);
const relicsOf = (st: RunState): Relic[] => st.relics.flatMap((id) => relic(id) ?? []);

/** 유물로 바뀐 가격 (블록 id 또는 부품) */
export function priceOf(st: RunState, base: PriceTable = PRICES): (id: string) => number {
  return (id) => {
    let p = base.minos[id] ?? base.parts[id as PartType] ?? 0;
    for (const r of relicsOf(st)) {
      const e = r.price;
      if (e && (e.target === 'empty' ? id.endsWith('empty') : e.target === id)) p += e.delta;
    }
    return Math.max(0, p);
  };
}

export function layoutPrice(layout: Layout, price: (id: string) => number): number {
  return layout.minos.reduce((n, m) => n + price(m.id), 0) + layout.parts.reduce((n, p) => n + price(p.type), 0);
}

// ---------------- 층 ----------------

export type FloorKind = 'plain' | 'machine' | 'sorter';

export interface Floor {
  level: Level;
  /** 층 예산 (지갑 제외) */
  budget: number;
  /** 이번 층에서 쓸 수 있는 돈 */
  money: number;
}

/** 뚱이: 지나는 튜브 끝에 고정 마개를 달아 본다. 보통 햄스터면 막혀야 한다 */
function withBig(rand: Rand, level: Level): Level | null {
  const solved = play(level, level.solution!)!;
  const who = Math.floor(rand() * level.queue.length);
  const queue = level.queue.map((q, i) => (i === who ? { ...q, kind: 'big' as const } : q));
  const seen = new Set(solved.result.hams[who]!.steps.filter((s) => s.mode === 'roll').map((s) => `${s.x},${s.y}`));
  for (const key of seen) {
    const [x, y] = key.split(',').map(Number) as [number, number];
    const cell = solved.board.at(x, y);
    if (!cell?.end || solved.board.partAt(x, y)) continue;
    const plug: LevelPart = { x, y, type: 'plug' };
    // 마개는 내가 놓은 블록 위일 수 있으므로, 그 블록까지 고정으로 옮긴다
    const at = level.solution!.minos.findIndex((m) => buildsOn(level, m, x, y));
    if (at < 0 || level.solution!.minos.length < 2) continue;
    const fixed = { minos: [...level.fixed!.minos, level.solution!.minos[at]!], parts: [...level.fixed!.parts, plug] };
    const rest = { minos: level.solution!.minos.filter((_, i) => i !== at), parts: level.solution!.parts };
    const next = finish(rand, { ...level, queue, fixed }, rest, (lv) => !solves(without(lv, 'kinds')));
    if (next) return next;
  }
  return null;
}
function buildsOn(level: Level, m: Layout['minos'][number], x: number, y: number): boolean {
  const board = buildFixed({ ...level, cats: [], fixed: { minos: [m], parts: [] } }).board;
  return board.at(x, y) !== null;
}

/** 꼬맹이: 센서를 안 밟아야 풀리는 차례를 찾는다 */
function withTiny(rand: Rand, level: Level): Level | null {
  for (let who = 0; who < level.queue.length; who++) {
    const queue = level.queue.map((q, i) => (i === who ? { ...q, kind: 'tiny' as const } : q));
    const next = finish(rand, { ...level, queue }, level.solution!, (lv) => !solves(without(lv, 'kinds')));
    if (next) return next;
  }
  return null;
}

const ROUND = 100;

/** 이번 층 판. 씨앗·층·덱이 같으면 늘 같다 */
export function floorLevel(st: RunState): Floor {
  const f = st.floor;
  const id = `rogue2-${st.seed}-${f}`;
  const rand = rngFrom(`${id}-${st.minos.join(',')}-${st.parts.join(',')}`);
  const tubes = st.minos.filter((m) => m.includes('tube'));
  const empties = st.minos.filter((m) => m.endsWith('empty'));
  const allowed = { minos: [...st.minos], parts: [...st.parts] };
  const name = `${f}층`;

  // 층의 꼴은 층마다 한 번만 정한다 (시도마다 뽑으면 쉬운 꼴만 남는다)
  const kind: FloorKind =
    f % 3 === 0 && MACHINE_PARTS.every((t) => st.parts.includes(t)) ? 'machine' : st.parts.includes('sorter') && rand() < 0.3 ? 'sorter' : 'plain';
  const owned = (['tramp', 'cannon', 'warp'] as const).filter((p) => st.parts.includes(p));
  const features: Feature[] = owned.length && rand() < 0.6 ? [owned[Math.floor(rand() * owned.length)]!] : [];
  const cat = f >= 4 && rand() < 0.25;
  if (cat) features.push('cat');
  const special = f >= 4 && !cat && rand() < 0.3;
  const two = f >= 6 && rand() < 0.4;
  const w = f < 3 ? 6 : f < 7 ? 8 : rand() < 0.5 ? 8 : 10;
  const h = Math.min(10, 7 + Math.floor(f / 3));
  const n = 2 + Math.min(2, Math.floor(f / 5));
  const inject = rand() < 0.5 ? ('left' as const) : ('right' as const);
  const other = inject === 'left' ? ('right' as const) : ('left' as const);
  const queue = randomQueue(rand, n, inject);
  const obstacles = 1 + Math.floor(rand() * 2);
  const least = Math.min(3, 2 + Math.floor(f / 6));
  const q = 3 + Math.min(3, Math.floor(f / 6));

  let level: Level | null = null;
  for (let k = 0; k < 4000 && !level; k++) {
    // 오래 못 찾으면 한 단계씩 쉽게
    const ease = Math.floor(k / ROUND);
    if (kind === 'machine' && ease < 3)
      level = machinePuzzle(rand, id, { name, name2: name, fixAll: true, twoProb: f >= 9 ? 0.5 : 0.2, q: [4 + Math.min(2, Math.floor(f / 6)), 3], allowed, budgetMul: 2 });
    else if (kind === 'sorter' && ease < 3) level = sorterPuzzle(rand, { id, name, minos: st.minos, q });
    else {
      level = growPuzzle(rand, {
        id,
        name,
        w: ease >= 3 ? 8 : w,
        h: ease >= 3 ? 9 : h,
        queue: two && ease < 2 ? queue.map((c, i) => ({ ...c, inject: i % 2 ? other : inject })) : queue,
        tubes,
        empties,
        obstacles: ease >= 4 ? 1 : obstacles,
        pieces: [Math.max(1, least - Math.floor(ease / 2)), Math.min(5, 3 + Math.floor(f / 4))],
        features: ease < 3 ? features : [],
        allowed,
      });
    }
    if (level && special && ease < 1) {
      // 기계 층은 꼬맹이, 나머지는 뚱이
      level = kind === 'machine' ? withTiny(rand, level) : withBig(rand, level);
    }
    if (level && kind !== 'machine') level = { ...level, allowed };
  }
  if (!level) throw new Error(`${f}층을 만들지 못했다`);
  const budget = Math.ceil(layoutPrice(level.solution!, priceOf(st)) * budgetMul(f));
  return { level, budget, money: budget + st.wallet };
}

// ---------------- 진행 ----------------

/** 보상 세 개: 블록 / 부품 / 유물 (없으면 다른 종류로 채움). 층마다 정해진 씨앗 */
export function drawRewards(st: RunState): Reward[] {
  const rand = rngFrom(`rogue2-${st.seed}-reward-${st.floor}`);
  const take = <T>(xs: T[]): T | undefined => (xs.length ? xs.splice(Math.floor(rand() * xs.length), 1)[0] : undefined);
  const minos = MINOS.map((d) => d.id).filter((id) => !st.minos.includes(id));
  const parts = REWARD_PARTS.filter((t) => !st.parts.includes(t));
  const relics = RELICS2.map((r) => r.id).filter((id) => !st.relics.includes(id));
  const out: Reward[] = [];
  const m = take(minos);
  if (m) out.push({ kind: 'mino', id: m });
  const p = take(parts);
  if (p) out.push({ kind: 'part', type: p });
  const r = take(relics);
  if (r) out.push({ kind: 'relic', id: r });
  while (out.length < 3) {
    const more = take(minos);
    if (more) out.push({ kind: 'mino', id: more });
    else {
      const extra = take(relics);
      if (!extra) break;
      out.push({ kind: 'relic', id: extra });
    }
  }
  return out;
}

/** 층을 깨고 지갑에 남는 돈 */
export function walletAfter(st: RunState, money: number, spent: number, seeds: number): number {
  const rs = relicsOf(st);
  let wallet = Math.max(0, money - spent) + seeds * (1 + rs.reduce((n, r) => n + (r.seedBonus ?? 0), 0));
  for (const r of rs) if (r.interest) wallet += Math.min(INTEREST_CAP, Math.ceil((wallet * r.interest) / 100));
  return wallet + rs.reduce((n, r) => n + (r.stipend ?? 0), 0);
}

/** 고를 보상이 남지 않았으면(블록·부품·유물을 다 모았으면) 바로 다음 층이다 */
export function clearFloor(st: RunState, money: number, spent: number, seeds: number): RunState {
  const offer = drawRewards(st);
  return { ...st, wallet: walletAfter(st, money, spent, seeds), floor: st.floor + 1, cleared: st.cleared + 1, phase: offer.length ? 'reward' : 'play', offer };
}

/** 층 포기: 목숨 -1, 다음 층 (지갑은 그대로) */
export function skipFloor(st: RunState): RunState {
  const lives = st.lives - 1;
  return { ...st, lives, floor: st.floor + 1, phase: lives <= 0 ? 'over' : 'play', offer: [] };
}

export function quitRun(st: RunState): RunState {
  return { ...st, phase: 'over', offer: [] };
}

export function pickReward(st: RunState, i: number): RunState {
  const r = st.offer[i];
  const next: RunState = { ...st, minos: [...st.minos], parts: [...st.parts], relics: [...st.relics], phase: 'play', offer: [] };
  if (!r) return next;
  if (r.kind === 'mino') next.minos.push(r.id);
  if (r.kind === 'part') next.parts.push(r.type);
  if (r.kind === 'relic') {
    next.relics.push(r.id);
    next.lives += relic(r.id)?.life ?? 0;
    next.wallet += relic(r.id)?.cash ?? 0;
  }
  return next;
}

/** 끝났을 때 옷장 지갑에 주는 씨앗 */
export function seedReward(st: RunState): number {
  return Math.floor(st.cleared / 3);
}

// ---------------- 저장 ----------------

export interface RogueSave {
  run: RunState | null;
  /** 가장 많이 깬 층 수 */
  best: number;
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1e6;
const isMino = (v: unknown): boolean => MINOS.some((d) => d.id === v);
const isPart = (v: unknown): boolean => PART_TYPES.includes(v as PartType);
const isReward = (v: unknown): boolean => {
  const r = v as { kind?: unknown; id?: unknown; type?: unknown } | null;
  if (!r) return false;
  if (r.kind === 'mino') return isMino(r.id);
  if (r.kind === 'part') return isPart(r.type);
  return r.kind === 'relic' && !!relic(r.id as string);
};

/** 저장된 런 읽기 (깨졌으면 null) */
export function parseRun(raw: unknown): RunState | null {
  const r = raw as Partial<RunState> | null;
  if (!r || r.v !== 2 || typeof r.seed !== 'string' || !r.seed) return null;
  if (!isCount(r.floor) || r.floor < 1 || !isCount(r.lives) || !isCount(r.wallet) || !isCount(r.cleared)) return null;
  if (!Array.isArray(r.minos) || !r.minos.every(isMino) || !r.minos.some((m) => m.includes('tube'))) return null;
  if (!Array.isArray(r.parts) || !r.parts.every(isPart)) return null;
  if (!Array.isArray(r.relics) || !r.relics.every((id) => !!relic(id))) return null;
  if (!Array.isArray(r.offer) || !r.offer.every(isReward)) return null;
  if (r.phase !== 'play' && r.phase !== 'reward' && r.phase !== 'over') return null;
  // 고를 것이 없는 보상 화면에는 갇힌다
  const phase = r.phase === 'reward' && !r.offer.length ? 'play' : r.phase;
  if (phase === 'play' && r.lives < 1) return null;
  return { ...(r as RunState), phase };
}

export function parseRogue(raw: unknown): RogueSave {
  const o = (typeof raw === 'object' && raw ? raw : {}) as { run?: unknown; best?: unknown };
  return { run: parseRun(o.run), best: isCount(o.best) ? o.best : 0 };
}
