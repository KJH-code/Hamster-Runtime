/**
 * v2 공유. 순수 로직.
 *  - 만든 판 코드: 판(+ 직접 깬 풀이) → base64url. 링크는 #m=코드
 *  - 받은 코드는 믿지 않는다: 모양을 하나하나 확인하고, 열기 전에 verifyLevel 로 풀이를 다시 돌린다
 *  - 오늘의 퍼즐 결과 글
 */
import { MINOS } from '../data/minos';
import { HAM_KINDS, type CatLook } from './contract';
import type { DailyKind } from './daily2';
import { PART_TYPES, parseLevel, type Layout, type Level, type LevelPart } from './level';
import { boardOf, HEIGHTS, MAX_QUEUE, SEEDS, toLevel, WIDTHS, type Draft } from './maker';
import { binCount, type PartType } from './types';
import { verifyLevel } from './verify';

const VERSION = 1;
const MAX_CODE = 6000;
const LOOKS: CatLook[] = ['left', 'right', 'both'];
const MINO_IDS = MINOS.map((d) => d.id);

function toB64(s: string): string {
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  return atob(b + '='.repeat((4 - (b.length % 4)) % 4));
}

// 블록 = [번호, r, x, y], 부품 = [x, y, 종류 번호, 덧붙임]
const packPart = (p: LevelPart) => [
  p.x,
  p.y,
  PART_TYPES.indexOf(p.type),
  p.type === 'motor' || p.type === 'tramp' ? p.dir : p.type === 'warp' ? p.pair : p.common ? `${p.common}${p.start ?? 'A'}` : 0,
];
const packLayout = (l: Layout) => [l.minos.map((m) => [MINO_IDS.indexOf(m.id), m.r, m.x, m.y]), l.parts.map(packPart)];

export function encodeMade(d: Draft): string {
  return toB64(
    JSON.stringify([
      VERSION,
      d.w,
      d.h,
      d.queue.map((q) => [q.color === 'red' ? 0 : 1, q.inject === 'left' ? 0 : 1, HAM_KINDS.indexOf(q.kind ?? 'normal')]),
      d.bins.map((b) => [b.red, b.blue]),
      d.cats.map((c) => [c.x, c.y, LOOKS.indexOf(c.look)]),
      d.seeds.map((s) => [s.x, s.y]),
      packLayout({ minos: d.minos, parts: d.parts }),
      [d.allowed.minos.map((id) => MINO_IDS.indexOf(id)), d.allowed.parts.map((t) => PART_TYPES.indexOf(t))],
      d.solution ? packLayout(d.solution) : 0,
    ]),
  );
}

function bad(): never {
  throw new Error('코드가 깨졌어요');
}
const int = (v: unknown, min: number, max: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : bad());
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) && v.length <= max ? v : bad());
const tuple = (v: unknown, n: number): unknown[] => (Array.isArray(v) && v.length === n ? v : bad());
const oneOf = <T>(xs: readonly T[], i: unknown): T => xs[int(i, 0, xs.length - 1)]!;

function unpackPart(v: unknown, w: number, h: number): LevelPart {
  const [x, y, t, extra] = tuple(v, 4);
  const type: PartType = oneOf(PART_TYPES, t);
  const p: LevelPart = { x: int(x, 0, w - 1), y: int(y, 0, h - 1), type };
  if (type === 'motor') p.dir = extra === 'ccw' ? 'ccw' : extra === 'cw' ? 'cw' : bad();
  if (type === 'tramp') p.dir = extra === 'left' ? 'left' : extra === 'right' ? 'right' : bad();
  if (type === 'warp') p.pair = int(extra, 0, 1);
  if (type === 'switch' || type === 'sorter') {
    const m = typeof extra === 'string' ? /^([NESW])([AB])$/.exec(extra) : null;
    if (!m) bad();
    p.common = m![1] as LevelPart['common'];
    p.start = m![2] as 'A' | 'B';
  }
  return p;
}
function unpackLayout(v: unknown, w: number, h: number): Layout {
  const [minos, parts] = tuple(v, 2);
  return {
    // 편집기에는 개수 제한이 없다. 상한 = 판에 들어가는 만큼
    minos: list(minos, Math.floor((w * h) / 4)).map((m) => {
      const [id, r, x, y] = tuple(m, 4);
      return { id: oneOf(MINO_IDS, id), r: int(r, 0, 3), x: int(x, -3, w), y: int(y, -3, h) };
    }),
    parts: list(parts, w * h).map((p) => unpackPart(p, w, h)),
  };
}

/** 코드 → 초안. 깨졌거나 규칙에 어긋나면 throw */
export function decodeMade(code: string): Draft {
  if (code.length > MAX_CODE || !/^[A-Za-z0-9_-]+$/.test(code)) bad();
  let raw: unknown;
  try {
    raw = JSON.parse(fromB64(code));
  } catch {
    bad();
  }
  const [v, rw, rh, queue, bins, cats, seeds, fixed, allowed, solution] = tuple(raw, 10);
  if (v !== VERSION) bad();
  const w = oneOf(WIDTHS, (WIDTHS as readonly unknown[]).indexOf(rw));
  const h = oneOf(HEIGHTS, (HEIGHTS as readonly unknown[]).indexOf(rh));
  const [am, ap] = tuple(allowed, 2);
  const board = unpackLayout(fixed, w, h);
  const d: Draft = {
    w,
    h,
    queue: list(queue, MAX_QUEUE).map((q) => {
      const [color, inject, kind] = tuple(q, 3);
      const k = oneOf(HAM_KINDS, kind);
      return { color: oneOf(['red', 'blue'] as const, color), inject: oneOf(['left', 'right'] as const, inject), ...(k === 'normal' ? {} : { kind: k }) };
    }),
    bins: tuple(bins, binCount(w)).map((b) => {
      const [red, blue] = tuple(b, 2);
      return { red: int(red, 0, MAX_QUEUE), blue: int(blue, 0, MAX_QUEUE) };
    }),
    cats: list(cats, Math.floor(w / 2) * h).map((c) => {
      const [x, y, look] = tuple(c, 3);
      return { x: int(x, 0, w - 2), y: int(y, 0, h - 1), look: oneOf(LOOKS, look) };
    }),
    seeds: list(seeds, SEEDS).map((s) => {
      const [x, y] = tuple(s, 2);
      return { x: int(x, 0, w - 1), y: int(y, 0, h - 1) };
    }),
    minos: board.minos,
    parts: board.parts,
    allowed: {
      minos: [...new Set(list(am, MINO_IDS.length).map((i) => oneOf(MINO_IDS, i)))],
      parts: [...new Set(list(ap, PART_TYPES.length).map((i) => oneOf(PART_TYPES, i)))],
    },
  };
  if (!d.queue.length) bad();
  if (new Set(d.seeds.map((s) => `${s.x},${s.y}`)).size !== d.seeds.length) bad();
  if (new Set(d.cats.flatMap((c) => [`${c.x},${c.y}`, `${c.x + 1},${c.y}`])).size !== d.cats.length * 2) bad();
  if (solution !== 0) d.solution = unpackLayout(solution, w, h);
  try {
    boardOf(d);
  } catch {
    bad();
  }
  return d;
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** 받은 코드 → 풀 수 있다고 확인된 판. 아니면 throw */
export function openMade(code: string): Level {
  const d = decodeMade(code);
  if (!d.solution) bad();
  const level = toLevel(d, `made-${hash(code)}`, '친구가 만든 판');
  let checked: Level;
  try {
    checked = parseLevel(JSON.parse(JSON.stringify(level)));
  } catch {
    bad();
  }
  if (verifyLevel(checked!).error) throw new Error('풀 수 없는 판이에요');
  return level;
}

export function madeFromHash(h: string): string | null {
  return /^#m=([A-Za-z0-9_-]+)$/.exec(h)?.[1] ?? null;
}

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function dailyText(date: string, kind: DailyKind, r: { pieces: number; ms: number; seeds: number; crown: boolean }, url: string): string {
  return [
    `Hamster Runtime 오늘의 퍼즐 ${date} ${kind === 'easy' ? '쉬움' : '어려움'}`,
    `블록·부품 ${r.pieces}개${r.crown ? ' (왕관)' : ''} · 씨앗 ${r.seeds}/3 · ${clock(r.ms)}`,
    url,
  ].join('\n');
}
