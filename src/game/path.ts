/**
 * 햄스터가 지나가는 길의 모양. 순수 함수. 좌표는 칸 단위 (칸 (0,0) 의 가운데 = 0.5, 0.5).
 * pos = 단계 번호 + 다음 단계까지의 비율. 튜브의 굽은 곳은 반지름 0.5 의 원호.
 */
import type { HamTrace, LiveEvent, LiveStep } from '../core/contract';
import { E, N, opposite, S, sideDelta, W, type Sides } from '../core/types';

export interface PathPoint {
  x: number;
  y: number;
  /** 진행 방향 (단위 벡터) */
  tx: number;
  ty: number;
  /** 굴을 지날 때 작아진다 */
  scale: number;
  /** 튜브 안인가 (유리 뒤에 그린다) */
  inside: boolean;
}

/** a 에서 b 로 가는 변. 이웃이 아니면 0 */
export function sideTo(a: { x: number; y: number }, b: { x: number; y: number }): Sides {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return 0;
  return dx === 1 ? E : dx === -1 ? W : dy === 1 ? S : N;
}

/** 칸 하나를 in 변에서 out 변으로 지나는 길. t = 0~1, 칸 가운데 기준 */
export function crossCell(inS: Sides, outS: Sides, t: number): { x: number; y: number; tx: number; ty: number } {
  const [ix, iy] = sideDelta(inS).map((v) => v / 2) as [number, number];
  const [ox, oy] = sideDelta(outS).map((v) => v / 2) as [number, number];
  if (inS === outS) {
    const k = Math.abs(1 - 2 * t);
    const d = t < 0.5 ? -2 : 2;
    return { x: ix * k, y: iy * k, tx: ix * d, ty: iy * d };
  }
  if (opposite(inS) === outS) return { x: ix + (ox - ix) * t, y: iy + (oy - iy) * t, tx: ox * 2, ty: oy * 2 };
  const a = (t * Math.PI) / 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: ix + ox - ox * c - ix * s, y: iy + oy - oy * c - iy * s, tx: 2 * (ox * s - ix * c), ty: 2 * (oy * s - iy * c) };
}

const has = (s: LiveStep, t: LiveEvent['t']) => s.events.some((e) => e.t === t);

export type SegKind = 'roll' | 'fall' | 'fire' | 'fly' | 'bounce' | 'jump' | 'warp' | 'home';
/** i 번째 단계로 들어가는 구간의 종류 */
export function segKind(steps: readonly LiveStep[], i: number, h: number): SegKind {
  const s = steps[i]!;
  if (has(s, 'warp')) return 'warp';
  if (has(s, 'fire')) return 'fire';
  if (s.mode === 'jump') return has(s, 'bounce') ? 'bounce' : 'jump';
  if (s.y >= h) return 'home';
  return s.mode;
}

/** 그 구간에 드는 시간 (보통 한 칸 = 1). 낙하는 이어질수록 빨라진다 */
export function segCost(steps: readonly LiveStep[], i: number, h: number): number {
  const k = segKind(steps, i, h);
  if (k === 'bounce') return 2.4;
  if (k === 'jump') return 1.4;
  if (k === 'warp') return 2.2;
  if (k === 'fire') return 1.9;
  if (k === 'fly') return 0.75;
  if (k === 'roll') return 1;
  let n = 0;
  for (let j = i - 1; j > 0 && steps[j]!.mode === 'fall'; j--) n++;
  return Math.max(0.5, 1.15 - 0.16 * n);
}

/** 이벤트가 보이기 시작하는 위치 */
export function eventPos(e: LiveEvent, i: number): number {
  switch (e.t) {
    case 'bounce':
      return i - 0.8;
    case 'fire':
      return i - 0.75;
    case 'warp':
    case 'pop':
    case 'shoo':
      return i - 0.5;
    default:
      return i;
  }
}

/** 기다릴 때 서는 단계 / 집에 간 단계 */
export const goalOf = (t: HamTrace): number => (t.outcome === 'home' ? t.steps.length - 1 : t.waitAt);

export function pathAt(steps: readonly LiveStep[], pos: number, h: number): PathPoint {
  const p = Math.min(Math.max(pos, 0), steps.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = steps[i]!;
  const b = steps[i + 1];
  const ax = a.x + 0.5;
  const ay = a.y + 0.5;
  const tube = (s: LiveStep) => s.mode === 'roll';
  if (b && f > 0) {
    const k = segKind(steps, i + 1, h);
    const bx = b.x + 0.5;
    const by = b.y + 0.5;
    if (k === 'warp') {
      const from = f < 0.5;
      const near = from ? a : b;
      const s = Math.abs(1 - 2 * f);
      const side = sideDelta(from ? opposite(a.entry) : b.entry);
      const r = (1 - s) * 0.35;
      return { x: near.x + 0.5 + side[0] * r, y: near.y + 0.5 + side[1] * r, tx: side[0] * (from ? 1 : -1), ty: side[1] * (from ? 1 : -1), scale: Math.max(0.05, s), inside: true };
    }
    if (k === 'bounce') {
      const d = Math.sign(bx - ax);
      const dip = 0.34;
      if (f < 0.2) return { x: ax, y: ay + dip * Math.sin((f / 0.2) * (Math.PI / 2)), tx: 0, ty: 1, scale: 1, inside: false };
      const g = (f - 0.2) / 0.8;
      const up = 1 - (1 - g) * (1 - g);
      return { x: ax + d * g, y: ay + dip + (by - ay - dip) * up, tx: d * 0.6, ty: -0.8 * (1 - g), scale: 1, inside: false };
    }
    if (k === 'jump') return { x: ax + (bx - ax) * f, y: ay - 0.28 * Math.sin(Math.PI * f), tx: Math.sign(bx - ax), ty: 0.5 * (f - 0.5), scale: 1, inside: false };
    if (k === 'fire') {
      // 포신 안으로 움찔했다가 튀어 나간다
      const g = f < 0.3 ? -0.18 * Math.sin((f / 0.3) * Math.PI) : ((f - 0.3) / 0.7) ** 0.8;
      return { x: ax + (bx - ax) * g, y: ay + (by - ay) * g, tx: Math.sign(bx - ax), ty: 0, scale: 1, inside: f < 0.5 };
    }
  }
  const second = f < 0.5; // 지금 칸의 뒤쪽 절반
  const j = second ? i : i + 1;
  const s = steps[j]!;
  const prev = steps[j - 1];
  const next = steps[j + 1];
  let inS = s.mode === 'roll' ? s.entry : prev ? sideTo(s, prev) : N;
  let outS = next ? sideTo(s, next) : 0;
  if (!inS) inS = outS ? opposite(outS) : N;
  if (!outS || outS === inS) outS = opposite(inS);
  const c = crossCell(inS, outS, second ? 0.5 + f : f - 0.5);
  const len = Math.hypot(c.tx, c.ty) || 1;
  return { x: s.x + 0.5 + c.x, y: s.y + 0.5 + c.y, tx: c.tx / len, ty: c.ty / len, scale: 1, inside: tube(s) };
}

/** 그 위치에서 보는 쪽: 마지막으로 옆으로 간 방향, 없으면 앞으로 갈 방향 */
export function facingAt(steps: readonly LiveStep[], pos: number): 1 | -1 {
  const i = Math.min(Math.ceil(pos), steps.length - 1);
  for (let k = i; k > 0; k--) {
    const d = steps[k]!.x - steps[k - 1]!.x;
    if (d && !has(steps[k]!, 'warp')) return d > 0 ? 1 : -1;
  }
  for (let k = i + 1; k < steps.length; k++) {
    const d = steps[k]!.x - steps[k - 1]!.x;
    if (d) return d > 0 ? 1 : -1;
  }
  return 1;
}
