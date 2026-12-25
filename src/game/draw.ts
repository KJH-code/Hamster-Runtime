/**
 * 판 그리기. Scene 은 판 하나를 캔버스의 정해진 자리에 그린다 (본판과 시연 창이 같이 쓴다).
 * 좌표는 CSS px, ctx 에는 이미 dpr 배율이 걸려 있다. 안 변하는 층은 오프스크린에 캐시한다.
 */
import { art, type HatId, type Skin } from '../art/names';
import type { Board, Placed } from '../core/board';
import { findDef } from '../core/board';
import type { Cat, HamTrace, WaitWhy, XY } from '../core/contract';
import type { Level } from '../core/level';
import { catSight } from '../core/live';
import { computeLinks, type Links } from '../core/links';
import { switchArms } from '../core/parts';
import { poseCells } from '../core/reach';
import { E, N, opposite, S, sideDelta, SIDE_LIST, W, type Part, type PartType, type Sides } from '../core/types';
import { facingAt, goalOf, pathAt } from './path';
import type { Actor } from './runner';
import { toneOf, type Sprites, type Turn } from './sprites';
import type { WorldView } from './world';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const SIDE_NAME: Record<number, 'N' | 'E' | 'S' | 'W'> = { [N]: 'N', [E]: 'E', [S]: 'S', [W]: 'W' };
export const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/** 놓을 때 찌그러짐: 0→1 사이의 진행에 따른 세로 배율 */
export function squash(ms: number): { sx: number; sy: number } {
  if (ms < 0 || ms > 170) return { sx: 1, sy: 1 };
  const k = ms < 30 ? ms / 30 : Math.cos(((ms - 30) / 140) * Math.PI * 1.5) * (1 - (ms - 30) / 140);
  return { sx: 1 + 0.08 * k, sy: 1 - 0.1 * k };
}

export interface Look {
  hat: HatId | null;
  skin: Skin;
}
export interface HeldView {
  defId: string;
  r: number;
  /** 블록 상자의 한가운데 (칸 단위) */
  x: number;
  y: number;
  rot: number;
  /** 0 = 판에 붙음, 1 = 들림 */
  lift: number;
}
export interface PartView {
  type: PartType;
  part: Part;
  x: number;
  y: number;
}
export interface Frame {
  now: number;
  calm: boolean;
  world: WorldView;
  actors: readonly Actor[];
  /** 앞 마리가 달리는 중인가 */
  running: boolean;
  rewinding: boolean;
  /** 모두 집에 갔다 (춤) → 시작 시각 */
  partyAt: number | null;
  held?: HeldView | null;
  ghost?: { defId: string; r: number; x: number; y: number; ok: boolean } | null;
  trail?: HamTrace | null;
  hintMino?: { defId: string; r: number; x: number; y: number } | null;
  hintPart?: PartView | null;
  /** 놓을 수 있는 칸 */
  spots?: readonly XY[] | null;
  /** 키보드 커서 */
  cursorUid?: number | null;
  cursorCell?: XY | null;
  partHeld?: PartView | null;
  /** 끌고 있는 부품이 원래 있던 칸 (감춘다) */
  hidePart?: number | null;
  /** 이번 판에서 이미 먹어 본 씨앗 (흐리게) */
  eaten?: readonly number[];
}

/** 블록 하나의 움직임 */
interface BlockAnim {
  t0: number;
  /** 떨어진 거리 (칸) */
  from: number;
  kind: 'drop' | 'wobble' | 'shake';
  power: number;
}
const DROP_MS = 60;
const ANIM_MS: Record<BlockAnim['kind'], number> = { drop: DROP_MS + 170, wobble: 190, shake: 600 };

export function bounds(cells: readonly { x: number; y: number }[]) {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 };
}
/** 튜브 끝이 뚫린 쪽까지 이은 갈래 */
const endMask = (inner: Sides, end: boolean): Sides => (end ? inner | opposite(inner) : inner);

function newCanvas(w: number, h: number): { cv: HTMLCanvasElement; ctx: Ctx } {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w));
  cv.height = Math.max(1, Math.ceil(h));
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  return { cv, ctx };
}

/** 왼쪽, 위, 오른쪽, 아래 (CSS px) */
type Box = readonly [number, number, number, number];

const PAD = 0.35;
/** 블록 그림 (몸체 + 튜브). 겹친 반투명이 진해지지 않게 한 장으로 만들어 둔다 */
export class Pieces {
  private readonly cache = new Map<string, HTMLCanvasElement>();
  readonly sprites: Sprites;
  readonly skin: Skin;
  constructor(sprites: Sprites, skin: Skin) {
    this.sprites = sprites;
    this.skin = skin;
  }
  body(ctx: Ctx, defId: string, r: number, x: number, y: number, c: number, fixed = false): void {
    const { piece } = findDef(defId);
    const cells = poseCells(defId, r);
    const b = bounds(cells);
    const own = art.block(this.skin, piece, r);
    const name = fixed ? art.fixed(piece, r) : this.sprites.has(own) ? own : art.block('wood', piece, r);
    if (this.sprites.has(name)) return this.sprites.draw(ctx, name, x + b.x * c, y + b.y * c, c);
    ctx.fillStyle = toneOf(piece, fixed);
    ctx.beginPath();
    for (const q of cells) ctx.rect(x + q.x * c + 0.5, y + q.y * c + 0.5, c - 1, c - 1);
    ctx.fill();
    ctx.strokeStyle = 'rgb(60 40 10 / 0.35)';
    ctx.lineWidth = c * 0.04;
    outline(ctx, cells, x, y, c, 0.02);
    ctx.stroke();
  }
  /** 가운데가 (cx, cy) 인 블록 */
  draw(ctx: Ctx, defId: string, r: number, cx: number, cy: number, c: number, dpr: number, t: Turn & { shadow?: number } = {}): void {
    // 칸과 여백이 정수 px 여야 튜브 칸 사이에 실금이 없다
    const px = Math.max(1, Math.round(c * dpr));
    const pad = Math.ceil(PAD * px) / px;
    const key = `${defId},${r},${px}`;
    const b = bounds(poseCells(defId, r));
    let cv = this.cache.get(key);
    if (!cv) {
      if (this.cache.size > 160) this.cache.clear();
      const n = newCanvas((b.w + pad * 2) * px, (b.h + pad * 2) * px);
      cv = n.cv;
      this.sprites.still(() => this.paint(n.ctx, defId, r, (pad - b.x) * px, (pad - b.y) * px, px));
      this.cache.set(key, cv);
    }
    ctx.save();
    ctx.translate(cx, cy);
    if (t.shadow) {
      ctx.save();
      ctx.translate(c * 0.16 * t.shadow, c * 0.3 * t.shadow);
      ctx.rotate(t.rot ?? 0);
      ctx.globalAlpha *= 0.42;
      const m = PAD * 2;
      ctx.drawImage(this.shade(key, defId, r, b, px), (-b.w / 2 - m) * c, (-b.h / 2 - m) * c, (b.w + m * 2) * c, (b.h + m * 2) * c);
      ctx.restore();
    }
    if (t.rot) ctx.rotate(t.rot);
    ctx.scale(t.sx ?? 1, t.sy ?? 1);
    if (t.alpha !== undefined) ctx.globalAlpha *= t.alpha;
    ctx.drawImage(cv, (-b.w / 2 - pad) * c, (-b.h / 2 - pad) * c, (cv.width / px) * c, (cv.height / px) * c);
    ctx.restore();
  }
  /** 블록 모양의 부드러운 그림자 */
  private shade(key: string, defId: string, r: number, b: ReturnType<typeof bounds>, px: number): HTMLCanvasElement {
    const old = this.cache.get(`~${key}`);
    if (old) return old;
    const m = PAD * 2;
    const { cv, ctx } = newCanvas((b.w + m * 2) * px, (b.h + m * 2) * px);
    ctx.shadowColor = '#0a1230';
    ctx.shadowBlur = px * 0.42;
    ctx.shadowOffsetX = 9999;
    ctx.beginPath();
    for (const q of poseCells(defId, r)) ctx.rect((q.x - b.x + m) * px - 9999, (q.y - b.y + m) * px, px, px);
    ctx.fill();
    this.cache.set(`~${key}`, cv);
    return cv;
  }
  private paint(ctx: Ctx, defId: string, r: number, x: number, y: number, c: number): void {
    this.body(ctx, defId, r, x, y, c);
    const tubes = poseCells(defId, r).filter((q) => q.cell.kind === 'tube');
    for (const layer of [art.tubeBack, art.tubeFront])
      for (const q of tubes) this.sprites.draw(ctx, layer(endMask(q.cell.inner, q.cell.end)), x + q.x * c, y + q.y * c, c);
    for (const q of tubes) {
      if (!q.cell.end) continue;
      const side = opposite(q.cell.inner);
      const [dx, dy] = sideDelta(side);
      this.sprites.draw(ctx, art.open(SIDE_NAME[side]!), x + (q.x + 0.5 + dx / 2) * c, y + (q.y + 0.5 + dy / 2) * c, c);
    }
  }
}

/** 칸들의 바깥 테두리를 한 경로로 */
export function outline(ctx: Ctx, cells: readonly XY[], x: number, y: number, c: number, inset = 0): void {
  const has = new Set(cells.map((q) => `${q.x},${q.y}`));
  const at = (dx: number, dy: number, q: XY) => has.has(`${q.x + dx},${q.y + dy}`);
  ctx.beginPath();
  const i = inset * c;
  for (const q of cells) {
    const l = x + q.x * c;
    const t = y + q.y * c;
    const [n, e, s, w] = [at(0, -1, q), at(1, 0, q), at(0, 1, q), at(-1, 0, q)];
    const x0 = w ? l : l + i;
    const x1 = e ? l + c : l + c - i;
    const y0 = n ? t : t + i;
    const y1 = s ? t + c : t + c - i;
    if (!n) ctx.moveTo(x0, t + i), ctx.lineTo(x1, t + i);
    if (!e) ctx.moveTo(l + c - i, y0), ctx.lineTo(l + c - i, y1);
    if (!s) ctx.moveTo(x1, t + c - i), ctx.lineTo(x0, t + c - i);
    if (!w) ctx.moveTo(l + i, y1), ctx.lineTo(l + i, y0);
  }
}

/** 트레이 칸에 부품을 보기 좋은 크기로. 그림마다 크기가 달라 실제 그림 상자에 맞춘다 */
export function drawPartIcon(ctx: Ctx, sp: Sprites, part: Part, s: number): void {
  const [name, turn]: [string | null, Turn] =
    part.type === 'sensor' ? [art.sensor(false), {}]
    : part.type === 'plug' ? [art.plug('E'), { rot: -0.35 }]
    : part.type === 'warp' ? [art.warp(part.pair ?? 0, 'E'), { rot: -0.35 }]
    : part.type === 'cannon' ? [art.cannon(), {}]
    : part.type === 'tramp' ? [art.tramp(0), { flip: part.dir === -1 }]
    : [null, {}];
  const q = name && sp.size(name);
  if (!name || !q) return drawPart(ctx, sp, part, s / 2, s / 2, s * 0.8);
  const c = Math.min(s * 1.15, (s * 0.84 * 128) / Math.max(q.w, q.h));
  const k = c / 128;
  ctx.save();
  ctx.translate(s / 2, s / 2);
  if (turn.rot) ctx.rotate(turn.rot);
  if (turn.flip) ctx.scale(-1, 1);
  sp.draw(ctx, name, (q.ox - q.w / 2) * k, (q.oy - q.h / 2) * k, c);
  ctx.restore();
}
/** 부품 하나 (트레이·끌기·고스트용. 판 위의 것은 Scene 이 움직임과 함께 그린다) */
export function drawPart(ctx: Ctx, sp: Sprites, part: Part, cx: number, cy: number, c: number, side: Sides = 0): void {
  switch (part.type) {
    case 'gear':
      return sp.mid(ctx, art.gear(0), cx, cy, c);
    case 'motor':
      return sp.mid(ctx, art.motor(part.dir ?? 1, 0), cx, cy, c);
    case 'sensor':
      return sp.mid(ctx, art.sensor(false), cx, cy - (side ? 0 : c * 0.36), c);
    case 'tramp':
      return sp.mid(ctx, art.tramp(0), cx, cy, c, { flip: part.dir === -1 });
    case 'cannon':
      return sp.mid(ctx, art.cannon(), cx, cy, c, { flip: side === W });
    case 'plug': {
      const s = side || E;
      const [dx, dy] = side ? sideDelta(s) : [0, 0];
      return sp.at(ctx, art.plug(SIDE_NAME[s]!), cx + (dx * c) / 2, cy + (dy * c) / 2, c);
    }
    case 'warp': {
      const s = side || E;
      const [dx, dy] = side ? [0, 0] : [-0.36, 0];
      return sp.mid(ctx, art.warp(part.pair ?? 0, SIDE_NAME[s]!), cx + dx * c, cy + dy * c, c);
    }
    case 'switch':
      sp.mid(ctx, art.elbow(), cx, cy, c, { rot: elbowTurn(part) });
      return;
    case 'sorter': {
      if (part.arms && part.common) return doors(ctx, sp, part, cx, cy, c);
      sp.mid(ctx, art.door(0, 'h'), cx - c * 0.2, cy, c);
      sp.mid(ctx, art.door(1, 'h'), cx + c * 0.2, cy, c);
    }
  }
}
function doors(ctx: Ctx, sp: Sprites, part: Part, cx: number, cy: number, c: number): void {
  const arms = switchArms(part.arms!, part.common!);
  arms.forEach((s, k) => {
    const [dx, dy] = sideDelta(s);
    const color = ((k === 0) === ((part.start ?? 'A') === 'A') ? 0 : 1) as 0 | 1;
    sp.mid(ctx, art.door(color, s & (E | W) ? 'h' : 'v'), cx + dx * c * 0.34, cy + dy * c * 0.34, c);
  });
}
/** ㄱ자 관 그림(위-오른쪽)을 공통 갈래와 열린 갈래에 맞게 돌리는 각도 */
function elbowTurn(part: Part, state = part.start ?? 'A'): number {
  const quarter = [N, E, S, W].indexOf(part.common ?? N);
  return ((quarter - (state === 'A' ? 1 : 0)) * Math.PI) / 2;
}

/** 햄스터마다 남기는 보기용 값 */
interface HamLook {
  angle: number;
  cheek: number;
  stopAt: number;
  dist: number;
  last: number;
}

export class Scene {
  readonly level: Level;
  readonly board: Board;
  readonly pieces: Pieces;
  readonly sprites: Sprites;
  look: Look;
  /** 칸 (0,0) 의 왼쪽 위와 칸 크기 */
  x = 0;
  y = 0;
  c = 32;
  dpr = 1;
  post = 0.6;
  bar = 0.6;
  /** 말풍선이 넘지 않을 윗선 (px) */
  top = 0;
  /** 집·틀을 그리는가 (시연 창은 집만) */
  frame = true;
  readonly fixedUids: ReadonlySet<number>;
  private links: Links;
  private linkKey = '';
  private version = 0;
  private readonly anims = new Map<number, BlockAnim>();
  private readonly layers = new Map<string, { key: string; cv: HTMLCanvasElement }>();
  private readonly gearTurn = new Map<number, number>();
  private readonly elbow = new Map<number, number>();
  private readonly trampAt = new Map<number, number>();
  private readonly cannonAt = new Map<number, number>();
  private readonly roofAt = new Map<number, number>();
  private readonly catRun = new Map<number, number>();
  private readonly partShake = new Map<number, number>();
  private readonly hams = new WeakMap<Actor, HamLook>();
  private readonly trails = new WeakMap<HamTrace, { x: number; y: number; a: number }[]>();
  private lastNow = 0;

  constructor(level: Level, board: Board, pieces: Pieces, look: Look, fixed: ReadonlySet<number>) {
    this.level = level;
    this.board = board;
    this.pieces = pieces;
    this.sprites = pieces.sprites;
    this.look = look;
    this.fixedUids = fixed;
    this.links = computeLinks(board);
  }
  place(x: number, y: number, c: number, dpr: number): void {
    this.x = x;
    this.y = y;
    this.c = c;
    this.dpr = dpr;
    this.layers.clear();
  }
  px = (x: number): number => this.x + x * this.c;
  py = (y: number): number => this.y + y * this.c;

  // ---------- 바깥에서 알려 주는 일 ----------
  /** 판이 바뀌었다 */
  changed(): void {
    this.version++;
  }
  /** 블록이 y 로 from 칸 위에서 떨어져 놓인다 */
  dropBlock(uid: number, from: number, now: number): void {
    this.anims.set(uid, { t0: now, from, kind: 'drop', power: 1 });
  }
  wobble(uid: number, now: number, power = 1): void {
    if (this.anims.get(uid)?.kind !== 'drop') this.anims.set(uid, { t0: now, from: 0, kind: 'wobble', power });
  }
  shake(uid: number, now: number): void {
    this.anims.set(uid, { t0: now, from: 0, kind: 'shake', power: 1 });
  }
  shakePart(i: number, now: number): void {
    this.partShake.set(i, now);
  }
  bounceTramp(x: number, y: number, now: number): void {
    this.trampAt.set(this.board.idx(x, y), now);
  }
  fireCannon(x: number, y: number, now: number): void {
    this.cannonAt.set(this.board.idx(x, y), now);
  }
  bumpRoof(bin: number, now: number): void {
    this.roofAt.set(bin, now);
  }
  puffCheeks(a: Actor): void {
    this.hamLook(a).cheek = 1;
  }
  /** 이음매 (두 블록이 이어진 변) 목록. key 로 비교한다 */
  joints(): { key: string; x: number; y: number }[] {
    const out: { key: string; x: number; y: number }[] = [];
    this.eachJoint(computeLinks(this.board), (i, side, x, y) => out.push({ key: `${i},${side}`, x, y }));
    return out;
  }
  private eachJoint(l: Links, f: (i: number, side: Sides, x: number, y: number, j: number) => void): void {
    const b = this.board;
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const i = b.idx(x, y);
        for (const s of [E, S]) {
          if (!(l.link[i]! & s)) continue;
          const j = s === E ? i + 1 : i + b.w;
          if (b.owner[j] === b.owner[i]) continue;
          f(i, s, x + (s === E ? 1 : 0.5), y + (s === S ? 1 : 0.5), j);
        }
      }
  }
  hamPos(a: Actor): { x: number; y: number } {
    if (this.isHome(a)) return this.homeSpot(a);
    return pathAt(a.trace.steps, a.pos, this.board.h);
  }
  isHome(a: Actor): boolean {
    return a.back === null && a.trace.outcome === 'home' && a.pos >= goalOf(a.trace);
  }

  // ---------- 그리기 ----------
  draw(ctx: Ctx, f: Frame): void {
    this.live(ctx, () => this.paint(ctx, f));
  }
  /** 매 프레임 그리는 일은 이 안에서: 미리 줄여 둔 그림을 가볍게 얹는다 */
  live(ctx: Ctx, paint: () => void): void {
    ctx.imageSmoothingQuality = 'low';
    this.sprites.live = { cell: this.c * this.dpr, dpr: this.dpr };
    paint();
    this.sprites.live = null;
  }
  private paint(ctx: Ctx, f: Frame): void {
    const { c, x, y, post } = this;
    const right = this.px(this.board.w);
    const floor = this.py(this.board.h);
    const board: Box = [x - c * 0.6, y - c * 1.2, right + c * 0.6, floor + c * 0.6];
    const dt = Math.min(0.1, Math.max(0, (f.now - this.lastNow) / 1000));
    this.lastNow = f.now;
    for (const [uid, a] of this.anims) if (f.now - a.t0 > ANIM_MS[a.kind]) this.anims.delete(uid);
    const linkKey = `${this.version}|${[...f.world.popped]}`;
    if (linkKey !== this.linkKey) {
      this.linkKey = linkKey;
      this.links = computeLinks(this.board, f.world.popped);
    }
    const lively = [...this.anims.keys()].join();
    const blockKey = `${linkKey}|${lively}`;

    this.layer(ctx, 'base', 'base', [x - 2, y - c * 1.2, right + 2, floor + c * 2.05], (g) => this.paintBase(g));
    this.paintSight(ctx, f);
    this.paintSeeds(ctx, f);
    this.layer(ctx, 'blocks', blockKey, board, (g) => {
      this.paintShadows(g);
      for (const p of this.board.placed) if (!this.anims.has(p.uid)) this.paintBody(g, p);
    });
    this.paintMoving(ctx, f.now, (p) => this.paintBody(ctx, p));
    this.eachPart((i, p, x, y) => {
      if (p.type === 'sensor' && i !== f.hidePart) this.sprites.mid(ctx, art.sensor(f.world.pressed.has(i)), this.px(x + 0.5), this.py(y + 0.5), this.c, this.shakeTurn(i, f.now));
      if (p.type === 'switch' && i !== f.hidePart) this.paintElbow(ctx, i, p, x, y, f, dt, false);
    });
    for (const a of f.actors) if (!this.isHome(a) && this.inside(a)) this.paintHam(ctx, a, f, dt);
    this.layer(ctx, 'glass', blockKey, board, (g) => {
      for (const p of this.board.placed) if (!this.anims.has(p.uid)) this.paintGlass(g, p);
      this.paintJoints(g);
    });
    this.paintMoving(ctx, f.now, (p) => this.paintGlass(ctx, p));
    this.eachPart((i, p, x, y) => i !== f.hidePart && this.paintGadget(ctx, i, p, x, y, f, dt));
    this.paintCats(ctx, f, dt);
    this.paintHoppers(ctx, f);
    for (const a of f.actors) if (!this.isHome(a) && !this.inside(a)) this.paintHam(ctx, a, f, dt);
    // 기둥 둘과 아래쪽만. 판 위의 빈 곳까지 얹지 않는다
    const side = (post + 0.1) * c;
    const low = floor - c * 0.5;
    const paint = (g: Ctx) => this.paintHouses(g);
    this.layer(ctx, 'house', 'house', [x - side, low, right + side, floor + (2 + this.bar + 0.2) * c], paint);
    if (this.frame) {
      this.layer(ctx, 'postL', 'post', [x - side, y - c * 1.2, x + 2, low], paint);
      this.layer(ctx, 'postR', 'post', [right - 2, y - c * 1.2, right + side, low], paint);
    }
    this.paintRoofs(ctx, f.now);
    this.paintHome(ctx, f);
    this.paintAids(ctx, f);
    this.paintBubble(ctx, f);
  }

  /**
   * 안 변하는 층. 기기 px 에 딱 맞춰 얹는다. 반 px 만 어긋나도 브라우저가 층 전체를
   * 매 프레임 다시 보간해서, 큰 화면에서는 그것만으로 수십~수백 ms 가 든다
   */
  private layer(ctx: Ctx, name: string, key: string, [x0, y0, x1, y1]: Box, paint: (g: Ctx) => void): void {
    const { dpr } = this;
    const left = Math.floor(x0 * dpr);
    const top = Math.floor(y0 * dpr);
    let hit = this.layers.get(name);
    if (!hit || hit.key !== key) {
      const cv = hit?.cv ?? newCanvas(x1 * dpr - left, y1 * dpr - top).cv;
      const g = cv.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(dpr, 0, 0, dpr, -left, -top);
      this.sprites.still(() => paint(g));
      hit = { key, cv };
      this.layers.set(name, hit);
    }
    const m = ctx.getTransform();
    ctx.setTransform(1, 0, 0, 1, Math.round(m.e) + left, Math.round(m.f) + top);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(hit.cv, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(m);
  }

  private eachPart(f: (i: number, p: Part, x: number, y: number) => void): void {
    for (const [i, p] of this.board.parts) f(i, p, i % this.board.w, Math.floor(i / this.board.w));
  }

  private paintBase(g: Ctx): void {
    const { c, board: b } = this;
    const grad = g.createLinearGradient(this.x, this.y - c, this.x + b.w * c * 0.4, this.py(b.h));
    grad.addColorStop(0, 'rgb(52 63 95 / 0.93)');
    grad.addColorStop(1, 'rgb(60 73 109 / 0.9)');
    g.fillStyle = grad;
    const top = this.frame ? this.y - 0.95 * c : this.y;
    g.fillRect(this.x - 1, top, b.w * c + 2, this.py(b.h) - top + 2 * c);
    if (this.frame) {
      // 기둥이 뒷벽에 드리우는 그늘
      const side = g.createLinearGradient(this.x, 0, this.x + c * 0.8, 0);
      side.addColorStop(0, 'rgb(12 18 42 / 0.38)');
      side.addColorStop(1, 'rgb(12 18 42 / 0)');
      g.fillStyle = side;
      g.fillRect(this.x, top, c * 0.8, this.py(b.h) - top);
    }
    g.fillStyle = 'rgb(16 24 50 / 0.55)';
    g.beginPath();
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        g.moveTo(this.px(x + 0.5) + c * 0.055, this.py(y + 0.5));
        g.arc(this.px(x + 0.5), this.py(y + 0.5), c * 0.055, 0, TAU);
      }
    g.fill();
  }

  private paintSight(ctx: Ctx, f: Frame): void {
    const { c } = this;
    (this.level.cats ?? []).forEach((cat, k) => {
      if (f.world.shooed.has(k)) return;
      const cells = catSight(this.board, cat);
      for (const d of [-1, 1] as const) {
        const run = cells.filter((q) => (d < 0 ? q.x < cat.x : q.x > cat.x + 1));
        if (run.length === 0) continue;
        const eye = this.px(cat.x + (d < 0 ? 0.25 : 1.75));
        const y = this.py(cat.y + 0.3);
        const end = this.px(d < 0 ? cat.x - run.length : cat.x + 2 + run.length);
        const g = ctx.createLinearGradient(eye, 0, end, 0);
        g.addColorStop(0, 'rgb(240 214 140 / 0.34)');
        g.addColorStop(1, 'rgb(240 214 140 / 0.10)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(eye, y - c * 0.05);
        ctx.lineTo(end, this.py(cat.y + 0.04));
        ctx.lineTo(end, this.py(cat.y + 0.96));
        ctx.lineTo(eye, y + c * 0.12);
        ctx.fill();
      }
    });
  }

  private paintSeeds(ctx: Ctx, f: Frame): void {
    (this.level.seeds ?? []).forEach((s, k) => {
      if (f.world.seeds.has(k)) return;
      const bob = f.calm ? 0 : Math.sin(f.now / 520 + k * 2) * 0.03;
      this.sprites.mid(ctx, art.seed(), this.px(s.x + 0.5), this.py(s.y + 0.5 + bob), this.c, { alpha: f.eaten?.includes(k) ? 0.5 : 1 });
    });
  }

  private paintShadows(g: Ctx): void {
    const { c } = this;
    g.save();
    g.beginPath();
    g.rect(this.x, this.y - c * 1.2, this.board.w * c, (this.board.h + 1.2) * c);
    g.clip();
    g.fillStyle = '#0b1230';
    g.shadowColor = 'rgb(10 16 42 / 0.5)';
    g.shadowBlur = c * 0.28 * this.dpr;
    // 그림자만 남기려고 몸체는 화면 밖에 그린다
    const far = 10000;
    g.shadowOffsetX = (c * 0.14 + far) * this.dpr;
    g.shadowOffsetY = c * 0.2 * this.dpr;
    g.beginPath();
    for (const p of this.board.placed) for (const q of p.cells) g.rect(this.px(p.x + q.x) - far, this.py(p.y + q.y), c, c);
    g.fill();
    g.restore();
  }
  private paintBody(g: Ctx, p: Placed): void {
    const { c } = this;
    this.pieces.body(g, p.defId, p.rot, this.px(p.x), this.py(p.y), c, this.fixedUids.has(p.uid));
    this.eachTube(p, (i, x, y) => this.sprites.draw(g, art.tubeBack(this.maskOf(i)), this.px(x), this.py(y), c));
  }
  private eachTube(p: Placed, f: (i: number, x: number, y: number) => void): void {
    for (const q of p.cells) if (q.cell.kind === 'tube') f(this.board.idx(p.x + q.x, p.y + q.y), p.x + q.x, p.y + q.y);
  }
  /** 칸의 튜브 갈래. 닫힌 끝(마개·대포·굴)도 변까지는 이어 그린다 */
  private maskOf(i: number): Sides {
    const m = this.links.link[i]! | this.links.exit[i]!;
    const cell = this.board.cells[i]!;
    return m === cell.inner && cell.end ? endMask(m, true) : m;
  }
  private paintGlass(g: Ctx, p: Placed): void {
    const { c } = this;
    this.eachTube(p, (i, x, y) => {
      const part = this.board.parts.get(i);
      if (part?.type !== 'switch') this.sprites.draw(g, art.tubeFront(this.maskOf(i)), this.px(x), this.py(y), c);
      const exit = this.links.exit[i]!;
      const closed = opposite(this.board.cells[i]!.inner);
      const edge = (s: Sides): [number, number] => {
        const [dx, dy] = sideDelta(s);
        return [this.px(x + 0.5 + dx / 2), this.py(y + 0.5 + dy / 2)];
      };
      if (exit) this.sprites.draw(g, art.open(SIDE_NAME[exit]!), ...edge(exit), c);
      else if (part?.type === 'plug' && this.links.link[i] === this.board.cells[i]!.inner) this.sprites.draw(g, art.plug(SIDE_NAME[closed]!), ...edge(closed), c);
      else if (part?.type === 'warp') this.sprites.draw(g, art.warp(part.pair ?? 0, SIDE_NAME[closed]!), this.px(x), this.py(y), c);
    });
  }
  private paintJoints(g: Ctx): void {
    this.eachJoint(this.links, (i, s, x, y, j) => {
      if (this.anims.has(this.board.owner[i]!) || this.anims.has(this.board.owner[j]!)) return;
      this.sprites.draw(g, art.ring(s === E ? 'h' : 'v'), this.px(x), this.py(y), this.c);
    });
  }
  /** 움직이는 블록들을 저마다의 변형 안에서 그린다 */
  private paintMoving(ctx: Ctx, now: number, paint: (p: Placed) => void): void {
    if (this.anims.size === 0) return;
    const { c } = this;
    for (const p of this.board.placed) {
      const a = this.anims.get(p.uid);
      if (!a) continue;
      const t = now - a.t0;
      const b = bounds(p.cells);
      const cx = this.px(p.x + b.x + b.w / 2);
      const base = this.py(p.y + b.y + b.h);
      ctx.save();
      if (a.kind === 'drop') {
        const k = Math.min(1, t / DROP_MS);
        const q = squash(t - DROP_MS);
        ctx.translate(cx, base - a.from * (1 - k * k) * c);
        ctx.scale(q.sx, q.sy);
      } else if (a.kind === 'wobble') {
        const k = t / ANIM_MS.wobble;
        ctx.translate(cx, base + Math.sin(k * Math.PI * 2) * (1 - k) * -2 * a.power);
      } else {
        const k = t / ANIM_MS.shake;
        ctx.translate(cx + Math.sin(k * Math.PI * 9) * (1 - k) * c * 0.12, base);
      }
      ctx.translate(-cx, -base);
      paint(p);
      ctx.restore();
    }
  }

  // ---------- 부품 ----------
  private shakeTurn(i: number, now: number): Turn {
    const t = this.partShake.get(i);
    if (t === undefined) return {};
    const k = (now - t) / 500;
    if (k > 1) {
      this.partShake.delete(i);
      return {};
    }
    return { rot: Math.sin(k * Math.PI * 8) * (1 - k) * 0.25 };
  }
  private paintElbow(ctx: Ctx, i: number, p: Part, x: number, y: number, f: Frame, dt: number, front: boolean): void {
    const state = f.world.switches.get(i) ?? p.start ?? 'A';
    const goal = elbowTurn(p, state);
    let now = this.elbow.get(i) ?? goal;
    if (!front) {
      now += (goal - now) * (1 - Math.exp(-dt * 16));
      this.elbow.set(i, now);
    }
    const t = { rot: now + (this.shakeTurn(i, f.now).rot ?? 0) };
    this.sprites.mid(ctx, front ? art.tubeFront(N | E) : art.elbow(), this.px(x + 0.5), this.py(y + 0.5), this.c, t);
  }
  private paintGadget(ctx: Ctx, i: number, p: Part, x: number, y: number, f: Frame, dt: number): void {
    const cx = this.px(x + 0.5);
    const cy = this.py(y + 0.5);
    const { c } = this;
    const t = this.shakeTurn(i, f.now);
    switch (p.type) {
      case 'gear':
      case 'motor': {
        const goal = (f.world.turns.get(i) ?? 0) * (Math.PI / 2);
        const old = this.gearTurn.get(i) ?? goal;
        const now = old + (goal - old) * (1 - Math.exp(-dt * 9));
        this.gearTurn.set(i, now);
        // 이웃끼리 이가 맞물리게 반 칸(18도) 어긋난다. 돌기는 그림 프레임(4.5도)으로, 화살표 원판도 같이 돈다
        const step = Math.round(now / (Math.PI / 40)) + ((x + y) % 2 ? 4 : 0);
        const frame = p.type === 'motor' && p.dir === -1 ? -step : step;
        const name = p.type === 'gear' ? art.gear(((frame % 8) + 8) % 8) : art.motor(p.dir ?? 1, ((frame % 8) + 8) % 8);
        return this.sprites.mid(ctx, name, cx, cy, c, t);
      }
      case 'switch':
        return this.paintElbow(ctx, i, p, x, y, f, dt, true);
      case 'sorter':
        return this.sprites.has(art.door(0, 'h')) || t.rot === undefined ? doors(ctx, this.sprites, p, cx + (t.rot ?? 0) * c * 0.3, cy, c) : undefined;
      case 'tramp': {
        const k = (f.now - (this.trampAt.get(i) ?? -1e9)) / 1000;
        const pose = k < 0.05 ? 1 : k < 0.12 ? 2 : k < 0.3 ? 3 : k < 0.38 ? 1 : 0;
        return this.sprites.mid(ctx, art.tramp(pose), cx, cy, c, { ...t, flip: p.dir === -1 });
      }
      case 'cannon': {
        const left = this.board.cells[i]!.inner === E;
        const k = (f.now - (this.cannonAt.get(i) ?? -1e9)) / 260;
        const back = k < 1 ? Math.sin(k * Math.PI) * 0.12 * (left ? 1 : -1) : 0;
        return this.sprites.mid(ctx, art.cannon(), cx + back * c, cy, c, { ...t, flip: left });
      }
    }
  }

  // ---------- 고양이 ----------
  private paintCats(ctx: Ctx, f: Frame, dt: number): void {
    const front = f.actors.find((a) => a.trace.outcome === 'wait');
    const mad = front && front.trace.why === 'cat' && front.pos >= front.trace.waitAt && !f.rewinding ? front.trace.blame : null;
    (this.level.cats ?? []).forEach((cat, k) => {
      const away = f.world.shooed.has(k);
      const run = Math.min(1, Math.max(0, (this.catRun.get(k) ?? 0) + (away ? dt * 1.5 : -dt * 5)));
      this.catRun.set(k, run);
      if (run >= 1) return;
      const right = cat.look === 'right';
      if (run > 0) return this.paintFleeing(ctx, cat, run, f.now);
      const angry = mad !== null && mad.y === cat.y;
      const beat = Math.floor(f.now / 2600 + k * 0.5) % 4;
      const flip = right || (cat.look === 'both' && beat >= 2);
      const breath = f.calm ? 1 : 1 + Math.sin(f.now / 600 + k) * 0.012;
      ctx.save();
      ctx.translate(this.px(cat.x + 1), this.py(cat.y + 1));
      ctx.scale(1, breath);
      ctx.translate(0, -this.c * 0.5);
      this.sprites.mid(ctx, art.cat(angry ? 'angry' : beat % 2 ? 'look' : 'sit'), 0, 0, this.c, { flip }, 2, 1);
      ctx.restore();
    });
  }

  /** 보던 쪽과 반대로 달아난다 */
  private fleeX(cat: Cat, run: number): number {
    return this.px(cat.x + 1 + (cat.look === 'right' ? -1 : 1) * run * 3.2);
  }
  private paintFleeing(ctx: Ctx, cat: Cat, run: number, now: number): void {
    const pose = `run${Math.floor(now / 70) % 4}` as 'run0';
    const hop = Math.abs(Math.sin(run * 14)) * 0.18;
    this.sprites.mid(ctx, art.cat(pose), this.fleeX(cat, run), this.py(cat.y + 0.5 - hop), this.c, { flip: cat.look !== 'right', alpha: 1 - smooth((run - 0.55) / 0.45) }, 2, 1);
  }
  /** 달아나다 화면의 left ~ right 밖으로 나간 고양이들. 판 캔버스에서 잘린 나머지를 창 전체 캔버스에 그린다 */
  escaping(left: number, right: number): ((ctx: Ctx, now: number) => void)[] {
    return (this.level.cats ?? []).flatMap((cat, k) => {
      const run = this.catRun.get(k) ?? 0;
      const x = this.fleeX(cat, run);
      if (run <= 0 || run >= 1 || (x - this.c * 1.4 >= left && x + this.c * 1.4 <= right)) return [];
      return [(ctx: Ctx, now: number) => this.paintFleeing(ctx, cat, run, now)];
    });
  }

  // ---------- 투입구 ----------
  private paintHoppers(ctx: Ctx, f: Frame): void {
    const front = f.actors.find((a) => !this.isHome(a));
    for (const side of ['left', 'right'] as const) {
      if (!this.level.queue.some((q) => q.inject === side)) continue;
      const x = side === 'left' ? 0 : this.board.w - 1;
      this.sprites.draw(ctx, art.hopper(front?.trace.inject === side), this.px(x), this.py(-1), this.c);
    }
  }

  // ---------- 햄스터 ----------
  private hamLook(a: Actor): HamLook {
    let l = this.hams.get(a);
    if (!l) {
      l = { angle: 0, cheek: 0, stopAt: 0, dist: 0, last: a.pos };
      this.hams.set(a, l);
    }
    return l;
  }
  private inside(a: Actor): boolean {
    return pathAt(a.trace.steps, a.pos, this.board.h).inside;
  }
  private paintHam(ctx: Ctx, a: Actor, f: Frame, dt: number): void {
    const { c } = this;
    const l = this.hamLook(a);
    const p = pathAt(a.trace.steps, a.pos, this.board.h);
    const moved = a.pos - l.last;
    l.last = a.pos;
    l.dist += Math.abs(moved);
    l.cheek = Math.max(0, l.cheek - dt * 1.6);
    const moving = a.back !== null || (a.pos < goalOf(a.trace) && f.running && (moved !== 0 || a.pos > 0));
    const puff = Math.sin(Math.min(1, l.cheek) * Math.PI);
    const cx = this.px(p.x);
    const cy = this.py(p.y);
    if (moving) {
      l.stopAt = f.now;
      const face = facingAt(a.trace.steps, a.pos);
      let goal = 0;
      if (p.inside) goal = Math.atan2(p.ty, p.tx * face) * face;
      else goal = Math.max(-0.5, Math.min(0.5, p.tx * 0.35));
      // 가까운 쪽으로 돈다
      let d = goal - l.angle;
      d -= Math.round(d / TAU) * TAU;
      l.angle += d * (1 - Math.exp(-dt * 38));
      const pose = p.inside ? (`run${Math.floor(l.dist * 5.4) % 6}` as 'run0') : a.back !== null ? 'scared' : 'fall';
      const stretch = p.inside ? 0 : Math.min(0.1, Math.abs(p.ty) * 0.08);
      this.sprites.ham(ctx, a.trace, pose, this.look.hat, cx, cy, c * p.scale, { rot: l.angle, flip: face < 0, sx: 1 - stretch + puff * 0.14, sy: 1 + stretch });
      return;
    }
    // 멈춤: 앞으로 쏠렸다가 돌아와 두리번거린다
    const t = (f.now - l.stopAt) / 1000;
    l.angle *= Math.exp(-dt * 16);
    const lean = t < 0.35 ? Math.sin((t / 0.35) * Math.PI) * 0.12 * facingAt(a.trace.steps, a.pos) : 0;
    const why = a.trace.why;
    const beat = Math.floor(t / 1.1) % 5;
    const sway = f.calm ? 0 : Math.sin(f.now / 420) * 0.02;
    if (a.pos === 0) {
      // 아직 튜브에 못 들어갔다: 투입구에서 내려다본다
      const bob = f.calm ? 0 : Math.abs(Math.sin(f.now / 380)) * 0.05;
      return this.sprites.ham(ctx, a.trace, beat === 3 ? 'idle' : 'peek', this.look.hat, cx, cy - (0.12 + bob) * c, c * 0.92, { rot: sway * 2, flip: beat === 1 });
    }
    const pose = why === 'loop' && t < 3 ? 'dizzy' : why === 'cat' && t < 2.5 ? 'scared' : t > 25 ? 'sleep' : beat % 2 ? 'idle' : 'peek';
    this.sprites.ham(ctx, a.trace, pose, this.look.hat, cx + lean * c * 0.5, cy, c, { rot: l.angle + lean + sway, flip: beat === 2 || beat === 3, sx: 1 + puff * 0.14 });
  }

  // ---------- 집 ----------
  private paintHouses(g: Ctx): void {
    const { c, board: b } = this;
    const floor = this.py(b.h);
    const n = this.level.bins.length;
    for (let k = 0; k < n; k++) this.sprites.draw(g, art.house(), this.px(k * 2), floor, c);
    const wood = (name: 'post' | 'bar' | 'shelf', x: number, y: number, w: number, h: number) => {
      const key = art.frame(name);
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      if (this.sprites.has(key)) this.sprites.draw(g, key, x - (name === 'post' ? (0.62 * c - w) / 2 : 0), y, c);
      else {
        g.fillStyle = '#ded0b3';
        g.fillRect(x, y, w, h);
      }
      g.restore();
    };
    wood('shelf', this.px(0), floor - c * 0.03, b.w * c, c * 0.13);
    if (!this.frame) return;
    const bottom = floor + 2 * c;
    const top = this.y - 1.03 * c;
    wood('post', this.px(-this.post), top, this.post * c, bottom - top + this.bar * c * 0.3);
    wood('post', this.px(b.w), top, this.post * c, bottom - top + this.bar * c * 0.3);
    wood('bar', this.px(-this.post), bottom, (b.w + this.post * 2 - 0.03) * c, this.bar * c);
  }
  private paintRoofs(ctx: Ctx, now: number): void {
    const { c } = this;
    this.level.bins.forEach((goal, k) => {
      const t = (now - (this.roofAt.get(k) ?? -1e9)) / 1000;
      const up = t < 0.45 ? Math.abs(Math.sin((t / 0.45) * Math.PI * 2)) * (1 - t / 0.45) : 0;
      const color = goal.red && goal.blue ? 'mix' : goal.red ? 'red' : goal.blue ? 'blue' : 'none';
      ctx.save();
      ctx.translate(this.px(k * 2 + 1), this.py(this.board.h) - up * c * 0.3);
      ctx.rotate(up * 0.07 * (k % 2 ? 1 : -1));
      this.sprites.draw(ctx, art.roof(color), -c, 0, c);
      ctx.restore();
    });
  }
  private homeSpot(a: Actor): { x: number; y: number } {
    return { x: (a.trace.bin ?? 0) * 2 + 1, y: this.board.h + 1.52 };
  }
  private paintHome(ctx: Ctx, f: Frame): void {
    const { c } = this;
    const size = [0.3, 0.92, 0.82, 0.7, 0.62, 0.56];
    this.level.bins.forEach((goal, bin) => {
      const here = f.actors.filter((a) => this.isHome(a) && a.trace.bin === bin);
      here.forEach((a, k) => {
        const n = here.length;
        const s = size[Math.min(n, 5)]!;
        const step = Math.min(0.62, 1.15 / n);
        const since = (f.now - (this.roofAt.get(bin) ?? -1e9)) / 1000;
        const popIn = k === n - 1 ? smooth(since / 0.22) : 1;
        let x = bin * 2 + 1 + (k - (n - 1) / 2) * step;
        let y = this.board.h + 1.96 - 0.4 * s;
        let rot = 0;
        let grow = 1;
        let pose: 'idle' | 'happy0' | 'happy1' = since < 0.9 && k === n - 1 ? 'happy0' : 'idle';
        if (f.partyAt !== null) {
          // 집 앞으로 나와 춤춘다
          const t = (f.now - f.partyAt) / 1000 - k * 0.06 - bin * 0.03;
          const out = smooth(t / 0.25);
          const hop = f.calm ? 0 : Math.abs(Math.sin(t * 7.5 + k)) * out;
          x += (k - (n - 1) / 2) * 0.12 * out;
          y += (0.12 - hop * 0.26) * out;
          rot = f.calm ? 0 : Math.sin(t * 7.5 + k) * 0.14 * out;
          grow = 1 + 0.14 * out;
          pose = Math.floor(t * 4.8 + k) % 2 ? 'happy1' : 'happy0';
        }
        if (popIn > 0) this.sprites.ham(ctx, a.trace, pose, this.look.hat, this.px(x), this.py(y), c * s * grow, { rot, sx: popIn, sy: popIn });
      });
      // 문 위의 점: 이 집이 기다리는 마리 수
      const want = [...Array<0>(goal.red).fill(0), ...Array<1>(goal.blue).fill(1)];
      const got = [...f.world.bins[bin]!];
      const gap = Math.min(0.24, 1.5 / Math.max(1, want.length));
      want.forEach((color, k) => {
        const x = this.px(bin * 2 + 1 + (k - (want.length - 1) / 2) * gap);
        const y = this.py(this.board.h + 0.765);
        const on = got[color]! > 0;
        if (on) got[color]!--;
        ctx.beginPath();
        ctx.arc(x, y, c * 0.085, 0, TAU);
        ctx.fillStyle = on ? (color === 0 ? '#c2605a' : '#5b86bf') : '#f3ead6';
        ctx.fill();
        ctx.lineWidth = Math.max(1, c * 0.03);
        ctx.strokeStyle = color === 0 ? '#a94f4a' : '#486f9f';
        ctx.stroke();
      });
    });
  }

  // ---------- 고스트·발자국·커서 ----------
  private paintAids(ctx: Ctx, f: Frame): void {
    const { c } = this;
    const pulse = 0.5 + 0.5 * Math.sin(f.now / 190);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (f.spots) {
      ctx.strokeStyle = `rgb(248 236 206 / ${0.55 + pulse * 0.3})`;
      ctx.lineWidth = Math.max(1.5, c * 0.055);
      ctx.beginPath();
      for (const s of f.spots) ctx.roundRect(this.px(s.x) + c * 0.1, this.py(s.y) + c * 0.1, c * 0.8, c * 0.8, c * 0.18);
      ctx.stroke();
    }
    const g = f.ghost;
    if (g) {
      const cells = poseCells(g.defId, g.r);
      const b = bounds(cells);
      this.pieces.draw(ctx, g.defId, g.r, this.px(g.x + b.x + b.w / 2), this.py(g.y + b.y + b.h / 2), c, this.dpr, { alpha: 0.36 });
      ctx.strokeStyle = g.ok ? 'rgb(250 240 214 / 0.9)' : 'rgb(214 126 114 / 0.95)';
      ctx.lineWidth = Math.max(1.5, c * 0.05);
      outline(ctx, cells, this.px(g.x), this.py(g.y), c, 0.04);
      ctx.stroke();
    }
    if (f.hintMino) {
      const h = f.hintMino;
      const cells = poseCells(h.defId, h.r);
      const b = bounds(cells);
      this.pieces.draw(ctx, h.defId, h.r, this.px(h.x + b.x + b.w / 2), this.py(h.y + b.y + b.h / 2), c, this.dpr, { alpha: 0.35 + pulse * 0.3 });
      ctx.strokeStyle = '#edd79a';
      ctx.lineWidth = Math.max(2, c * 0.08);
      outline(ctx, cells, this.px(h.x), this.py(h.y), c, 0.03);
      ctx.stroke();
    }
    if (f.hintPart) {
      const h = f.hintPart;
      ctx.save();
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      drawPart(ctx, this.sprites, h.part, this.px(h.x + 0.5), this.py(h.y + 0.5), c, this.closedSide(h.x, h.y));
      ctx.restore();
      this.ringCell(ctx, h.x, h.y, '#edd79a', 0.08);
    }
    if (f.trail) this.paintTrail(ctx, f.trail, f.now, f.calm);
    if (f.cursorUid != null) {
      const p = this.board.placed.find((q) => q.uid === f.cursorUid);
      if (p) {
        ctx.strokeStyle = '#fff3c8';
        ctx.lineWidth = c * (0.08 + pulse * 0.03);
        outline(ctx, p.cells, this.px(p.x), this.py(p.y), c, -0.01);
        ctx.stroke();
      }
    }
    if (f.cursorCell) this.ringCell(ctx, f.cursorCell.x, f.cursorCell.y, '#fff3c8', 0.09 + pulse * 0.03);
  }
  private ringCell(ctx: Ctx, x: number, y: number, color: string, w: number): void {
    const { c } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = c * w;
    ctx.beginPath();
    ctx.roundRect(this.px(x) + c * 0.02, this.py(y) + c * 0.02, c * 0.96, c * 0.96, c * 0.2);
    ctx.stroke();
  }
  /** 튜브 끝 칸에서 부품이 붙는 변 */
  closedSide(x: number, y: number): Sides {
    const cell = this.board.at(x, y);
    return cell?.kind === 'tube' ? opposite(SIDE_LIST.find((s) => cell.inner & s) ?? W) : S;
  }
  private paintTrail(ctx: Ctx, t: HamTrace, now: number, calm: boolean): void {
    let dots = this.trails.get(t);
    const end = goalOf(t);
    if (!dots) {
      dots = [];
      for (let k = 0, p = 0.35; p <= end; p += 0.42, k++) {
        const q = pathAt(t.steps, p, this.board.h);
        const d = k % 2 ? 0.09 : -0.09;
        if (q.y < this.board.h + 0.3) dots.push({ x: q.x - q.ty * d, y: q.y + q.tx * d, a: Math.atan2(q.ty, q.tx) });
      }
      this.trails.set(t, dots);
    }
    const { c } = this;
    const wave = calm ? -1 : (now / 45) % (dots.length + 14);
    const step = (from: number, glow: boolean) => {
      ctx.beginPath();
      dots!.forEach((q, k) => {
        if (glow !== (k > wave - 5 && k <= wave)) return;
        const r = c * (glow ? 0.098 : 0.075) + from;
        ctx.moveTo(this.px(q.x) + Math.cos(q.a) * r * 1.3, this.py(q.y) + Math.sin(q.a) * r * 1.3);
        ctx.ellipse(this.px(q.x), this.py(q.y), r * 1.3, r, q.a, 0, TAU);
      });
      ctx.fill();
    };
    ctx.fillStyle = 'rgb(38 28 40 / 0.55)';
    step(c * 0.03, false);
    step(c * 0.03, true);
    ctx.fillStyle = t.color === 0 ? '#f2d0c4' : '#cfdff2';
    step(0, false);
    ctx.fillStyle = '#fff6de';
    step(0, true);
    // 끝: 집이면 문 앞 불빛, 아니면 멈추는 자리에 고리
    const home = t.outcome === 'home';
    const q = home ? { x: (t.bin ?? 0) * 2 + 1, y: this.board.h + 1.4 } : pathAt(t.steps, end, this.board.h);
    ctx.lineWidth = c * 0.07;
    ctx.strokeStyle = home ? '#f3dc98' : '#f8eed8';
    ctx.beginPath();
    ctx.arc(this.px(q.x), this.py(q.y), c * (home ? 0.5 : 0.36) * (1 + (calm ? 0 : Math.sin(now / 160) * 0.06)), 0, TAU);
    ctx.stroke();
  }

  /** 손에 든 것. 모든 것 위에 (HUD 위에도) */
  drawHeld(ctx: Ctx, f: Frame): void {
    this.live(ctx, () => this.paintHeld(ctx, f));
  }
  private paintHeld(ctx: Ctx, f: Frame): void {
    const h = f.held;
    if (h) this.pieces.draw(ctx, h.defId, h.r, this.px(h.x), this.py(h.y), this.c, this.dpr, { rot: h.rot, shadow: 0.5 + h.lift * 0.7, sx: 1 + h.lift * 0.05, sy: 1 + h.lift * 0.05 });
    const p = f.partHeld;
    if (!p) return;
    ctx.save();
    ctx.shadowColor = 'rgb(10 16 42 / 0.5)';
    ctx.shadowBlur = this.c * 0.2;
    ctx.shadowOffsetY = this.c * 0.16 * this.dpr;
    drawPart(ctx, this.sprites, p.part, this.px(p.x), this.py(p.y), this.c * 1.12);
    ctx.restore();
  }

  // ---------- 말풍선 ----------
  private paintBubble(ctx: Ctx, f: Frame): void {
    if (f.rewinding || f.partyAt !== null) return;
    const a = f.actors.find((q) => q.trace.outcome === 'wait');
    if (!a || a.pos < a.trace.waitAt || !a.trace.why) return;
    const since = (f.now - this.hamLook(a).stopAt) / 1000 - 0.18;
    if (since <= 0) return;
    const { c } = this;
    const p = pathAt(a.trace.steps, a.pos, this.board.h);
    const grow = f.calm ? 1 : since < 0.2 ? 1.12 * smooth(since / 0.16) : 1;
    const s = Math.max(c * 1.05, 34);
    const right = p.x < this.board.w / 2;
    const bx = this.px(p.x) + (right ? 1 : -1) * (c * 0.35 + s * 0.5);
    const by = Math.max(this.top + s * 0.5 + 3, this.py(p.y) - c * 0.25 - s * 0.5);
    const tipX = this.px(p.x) + (right ? 1 : -1) * c * 0.28;
    const tipY = this.py(p.y) - c * 0.22;
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.scale(grow, grow);
    ctx.translate(-tipX, -tipY);
    const shape = (dy: number) => {
      ctx.beginPath();
      ctx.roundRect(bx - s / 2, by - s / 2 + dy, s, s, s * 0.28);
      ctx.fill();
      // 꼬리는 따로 칠한다. 한 길에 넣으면 도는 방향이 달라 겹친 곳이 뚫린다
      ctx.beginPath();
      ctx.moveTo(bx - (right ? 1 : -1) * s * 0.42, by + s * 0.12 + dy);
      ctx.lineTo(tipX, tipY + dy);
      ctx.lineTo(bx - (right ? 1 : -1) * s * 0.1, by + s * 0.48 + dy);
      ctx.fill();
    };
    ctx.fillStyle = '#b59f79';
    shape(s * 0.06);
    ctx.fillStyle = '#f8eed8';
    shape(0);
    this.whyIcon(ctx, a.trace.why, a.trace, bx, by, s * 0.74);
    ctx.restore();
    const at = a.trace.blame;
    if (at && a.trace.why !== 'loop' && this.board.inBounds(at.x, at.y)) {
      ctx.strokeStyle = `rgb(222 128 112 / ${0.45 + 0.4 * Math.sin(f.now / 260) ** 2})`;
      ctx.lineWidth = c * 0.06;
      ctx.beginPath();
      ctx.roundRect(this.px(at.x) + c * 0.06, this.py(at.y) + c * 0.06, c * 0.88, c * 0.88, c * 0.2);
      ctx.stroke();
    }
  }
  private whyIcon(ctx: Ctx, why: WaitWhy, t: HamTrace, x: number, y: number, s: number): void {
    const line = (w: number, color: string, ...pts: [number, number][][]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = s * w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const p of pts) p.forEach(([a, b], k) => (k ? ctx.lineTo(x + a * s, y + b * s) : ctx.moveTo(x + a * s, y + b * s)));
      ctx.stroke();
    };
    const cross = (cx: number, cy: number, r: number) =>
      line(0.12, '#bf6459', [[cx - r, cy - r], [cx + r, cy + r]], [[cx + r, cy - r], [cx - r, cy + r]]);
    const tube = '#8391b3';
    const wall = '#7a6240';
    switch (why) {
      case 'wrongHome': {
        const goal = this.level.bins[t.bin ?? 0];
        const roof = goal?.red && goal.blue ? 'mix' : goal?.red ? 'red' : goal?.blue ? 'blue' : 'none';
        this.sprites.draw(ctx, art.house(), x - s * 0.42, y - s * 0.44, s * 0.42);
        this.sprites.draw(ctx, art.roof(roof), x - s * 0.42, y - s * 0.44, s * 0.42);
        return cross(0.22, 0.2, 0.15);
      }
      case 'cat':
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, s * 0.52, 0, TAU);
        ctx.clip();
        this.sprites.mid(ctx, art.cat('sit'), x + s * 0.28, y + s * 0.3, s * 0.8, {}, 2, 1);
        ctx.restore();
        return;
      case 'block':
        this.pieces.body(ctx, 'O-empty', 0, x - s * 0.36, y - s * 0.12, s * 0.27);
        this.pieces.body(ctx, 'O-empty', 0, x - s * 0.02, y - s * 0.12, s * 0.27);
        line(0.09, '#bf6459', [[-0.16, -0.42], [0, -0.26], [0.16, -0.42]]);
        return;
      case 'deadEnd':
        line(0.34, tube, [[-0.36, 0], [0.12, 0]]);
        line(0.13, wall, [[0.32, -0.28], [0.32, 0.28]]);
        return;
      case 'junction':
        line(0.2, tube, [[-0.38, 0.14], [0.38, 0.14]], [[0, 0.14], [0, 0.42]]);
        ctx.fillStyle = '#bf6459';
        ctx.font = `${s * 0.52}px Jua, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x, y - s * 0.22);
        return;
      case 'loop':
        ctx.strokeStyle = tube;
        ctx.lineWidth = s * 0.14;
        ctx.beginPath();
        ctx.arc(x, y, s * 0.29, -0.4, TAU - 1.3);
        ctx.stroke();
        line(0.12, tube, [[0.02, -0.44], [0.2, -0.27], [0, -0.12]]);
        return;
      case 'edge':
        line(0.13, tube, [[-0.36, 0], [0.1, 0]], [[-0.06, -0.18], [0.12, 0], [-0.06, 0.18]]);
        line(0.13, wall, [[0.34, -0.36], [0.34, 0.36]]);
    }
  }
}
