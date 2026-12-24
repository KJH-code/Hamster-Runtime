/**
 * 손에 든 블록이 갈 수 있는 자세. 순수 로직 — 포인터로 끌기, 키보드 이동·회전, 풀이 검증이 같이 쓴다.
 *  - 상하좌우 한 칸씩 움직이고 다른 블록·고양이를 뚫고 지나가지 않는다 (처마 밑으로 밀어 넣기는 된다)
 *  - 판 위(y<0)는 빈 공간. 거기 걸친 채로 있을 수는 있지만 놓을 수는 없다
 *  - 블록 전체가 판 바로 위 한 줄(y=-1)까지 올라갈 수 있다. 그 위는 더 갈 필요가 없어 막는다
 */
import { MINOS, type MinoDef } from '../data/minos';
import { findDef, type Board } from './board';
import type { XY } from './contract';
import { kicks, srsPiece } from './srs';
import type { ShapeCell } from './types';

export interface Pose {
  r: number;
  x: number;
  y: number;
}

/** 회전 r 의 칸들 (자세의 x,y 기준 상대 좌표) */
export function poseCells(defId: string, r: number, defs: MinoDef[] = MINOS): ShapeCell[] {
  return srsPiece(findDef(defId, defs)).states[((r % 4) + 4) % 4]!;
}

/** 칸들을 둘러싼 상자 (끝 칸 포함) */
function bounds(cells: ShapeCell[]) {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** 그 자세로 떠 있을 수 있는가 */
export function fits(board: Board, defId: string, p: Pose, defs: MinoDef[] = MINOS): boolean {
  return poseCells(defId, p.r, defs).every((c) => {
    const x = p.x + c.x;
    const y = p.y + c.y;
    return x >= 0 && x < board.w && y < board.h && (y < 0 || board.isFree(x, y));
  });
}

/** 모든 칸이 판 안인가 (판 위로 삐져나오지 않았는가) */
export function insideBoard(defId: string, p: Pose, defs: MinoDef[] = MINOS): boolean {
  return p.y + bounds(poseCells(defId, p.r, defs)).top >= 0;
}

/** (dx,dy) 만큼 한 칸씩 움직인다 (가로 먼저). 중간에 막히면 null */
export function shift(board: Board, defId: string, from: Pose, dx: number, dy: number, defs: MinoDef[] = MINOS): Pose | null {
  const { bottom } = bounds(poseCells(defId, from.r, defs));
  let p = from;
  for (let k = 0; k < Math.abs(dx) + Math.abs(dy); k++) {
    p = k < Math.abs(dx) ? { ...p, x: p.x + Math.sign(dx) } : { ...p, y: p.y + Math.sign(dy) };
    if (p.y + bottom < -1 || !fits(board, defId, p, defs)) return null;
  }
  return p;
}

const STEPS = [[0, 1], [-1, 0], [1, 0], [0, -1]] as const;

/** 같은 회전으로 갈 수 있는 자세 전부 (지금 자세 포함, 가까운 순서). 지금 자세가 막혀 있으면 빈 목록 */
export function reachable(board: Board, defId: string, pose: Pose, defs: MinoDef[] = MINOS): Pose[] {
  if (!fits(board, defId, pose, defs)) return [];
  const key = (p: Pose) => `${p.x},${p.y}`;
  const seen = new Set([key(pose)]);
  const out: Pose[] = [{ r: pose.r, x: pose.x, y: pose.y }];
  for (let k = 0; k < out.length; k++)
    for (const [dx, dy] of STEPS) {
      const p = shift(board, defId, out[k]!, dx, dy, defs);
      if (!p || seen.has(key(p))) continue;
      seen.add(key(p));
      out.push(p);
    }
  return out;
}

/** 블록을 둘러싼 상자의 한가운데 (칸 단위. 칸 (x,y) 는 x~x+1, y~y+1 을 차지한다) */
export function poseCenter(defId: string, p: Pose, defs: MinoDef[] = MINOS): XY {
  const b = bounds(poseCells(defId, p.r, defs));
  return { x: p.x + (b.left + b.right + 1) / 2, y: p.y + (b.top + b.bottom + 1) / 2 };
}

/** 갈 수 있는 자세 중 한가운데가 (px,py) 에 가장 가까운 것. 거리가 같으면 덜 움직이는 쪽 */
export function nearest(board: Board, defId: string, pose: Pose, px: number, py: number, defs: MinoDef[] = MINOS): Pose | null {
  let best: Pose | null = null;
  let bestD = Infinity;
  for (const p of reachable(board, defId, pose, defs)) {
    const c = poseCenter(defId, p, defs);
    const d = (c.x - px) ** 2 + (c.y - py) ** 2;
    if (d < bestD - 1e-9) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/** SRS 회전 시도. dir: 1 = 시계, -1 = 반시계. 안 되면 null */
export function rotated(board: Board, defId: string, pose: Pose, dir: 1 | -1, defs: MinoDef[] = MINOS): Pose | null {
  const to = (pose.r + dir + 4) % 4;
  for (const [kx, ky] of kicks(findDef(defId, defs).piece, pose.r, to)) {
    const p = { r: to, x: pose.x + kx, y: pose.y + ky };
    if (!fits(board, defId, p, defs)) continue;
    // 판 위로 너무 올라갔으면 이동할 수 있는 가장 높은 줄로 (거기는 늘 비어 있다)
    const highest = -1 - bounds(poseCells(defId, to, defs)).bottom;
    return { ...p, y: Math.max(p.y, highest) };
  }
  return null;
}

/** 처음 집었을 때의 자세: 가운데, 판 위에서 맨 윗줄까지 내려온 곳. 막혀 있으면 그 위에서 멈춘다. 판보다 넓으면 null */
export function topPose(board: Board, defId: string, r = 0, defs: MinoDef[] = MINOS): Pose | null {
  const rot = ((r % 4) + 4) % 4;
  const b = bounds(poseCells(defId, rot, defs));
  if (b.right - b.left >= board.w) return null;
  const middle = Math.floor((board.w - srsPiece(findDef(defId, defs)).n) / 2);
  const x = Math.min(Math.max(middle, -b.left), board.w - 1 - b.right);
  let p: Pose = { r: rot, x: x || 0, y: -1 - b.bottom };
  while (p.y < -b.top) {
    const q = { ...p, y: p.y + 1 || 0 };
    if (!fits(board, defId, q, defs)) break;
    p = q;
  }
  return p;
}

/** 곧장 아래로 떨어뜨린 자세 */
export function dropped(board: Board, defId: string, pose: Pose, defs: MinoDef[] = MINOS): Pose {
  let p: Pose = { r: pose.r, x: pose.x, y: pose.y };
  for (;;) {
    const q = { ...p, y: p.y + 1 };
    if (!fits(board, defId, q, defs)) return p;
    p = q;
  }
}

/** 판 위에서 회전 r 로 끌어와 놓을 수 있는 자세 전부 (받침이 있고 판 안) */
export function landings(board: Board, defId: string, r: number, defs: MinoDef[] = MINOS): Pose[] {
  const top = topPose(board, defId, r, defs);
  if (!top) return [];
  return reachable(board, defId, top, defs).filter(
    (p) => insideBoard(defId, p, defs) && !fits(board, defId, { ...p, y: p.y + 1 }, defs),
  );
}
