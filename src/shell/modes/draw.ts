/** 만들기 판과 카드 그림. 아틀라스에 그림이 있으면 그것을, 없으면 간단한 도형 (튜브 모양이 보이게) */
import { art, CELL_PX, type Letter } from '../../art/names';
import { loadAtlas, type Atlas } from '../../art/atlas';
import { findDef, Board } from '../../core/board';
import type { Cat, XY } from '../../core/contract';
import { srsCells, type LevelMino, type LevelPart } from '../../core/level';
import { computeLinks } from '../../core/links';
import { catSight } from '../../core/live';
import { E, N, S, W, type PartType, type Sides } from '../../core/types';
import { h } from '../dom';

let atlas: Atlas | null = null;
let loading: Promise<Atlas> | null = null;
export function withAtlas(then: () => void): void {
  if (atlas) return;
  loading ??= loadAtlas('art/');
  void loading.then((a) => {
    atlas = a;
    then();
  });
}

const COLORS: Record<Letter, [string, string]> = {
  I: ['#8fb6bd', '#648f98'],
  O: ['#d8b978', '#ad8f50'],
  T: ['#ada1c6', '#857a9f'],
  S: ['#a3bd92', '#78946a'],
  Z: ['#cf9a95', '#a6716d'],
  L: ['#cd9d74', '#a2754f'],
  J: ['#94a8cc', '#6a7fa5'],
};
export const PART_LABELS: Record<PartType, string> = {
  sensor: '센서',
  gear: '기어',
  motor: '모터',
  switch: '스위치',
  plug: '마개',
  tramp: '트램폴린',
  cannon: '대포',
  warp: '굴',
  sorter: '색깔 문',
};
export const HOUSE_COLORS = { red: '#c96a62', blue: '#6590c4' };

/** 그림이 있으면 그리고 true. (x,y) = 칸 왼쪽 위 */
function sprite(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, s: number, flip = false): boolean {
  if (!atlas?.has(name)) return false;
  atlas.draw(ctx, name, x, y, s / CELL_PX, { flip });
  return true;
}

function path(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, hh, r);
}
const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
};
const vec = (side: Sides): [number, number] => (side === N ? [0, -1] : side === S ? [0, 1] : side === E ? [1, 0] : [-1, 0]);

/** 블록 하나의 몸통 (칸 크기 s, 판 원점 ox,oy) */
function body(ctx: CanvasRenderingContext2D, m: LevelMino, s: number, ox: number, oy: number): void {
  const letter = findDef(m.id).piece;
  const cells = srsCells(m.id, m.r);
  const left = Math.min(...cells.map((c) => c.x));
  const top = Math.min(...cells.map((c) => c.y));
  if (sprite(ctx, art.fixed(letter, m.r), ox + (m.x + left) * s, oy + (m.y + top) * s, s)) return;
  const has = (x: number, y: number) => cells.some((c) => c.x === x && c.y === y);
  const [face, edge] = COLORS[letter];
  for (const c of cells) {
    const x = ox + (m.x + c.x) * s;
    const y = oy + (m.y + c.y) * s;
    // 같은 블록과 붙은 쪽은 이어 그린다
    const l = has(c.x - 1, c.y) ? 0 : 1.5;
    const r = has(c.x + 1, c.y) ? 0 : 1.5;
    const t = has(c.x, c.y - 1) ? 0 : 1.5;
    const b = has(c.x, c.y + 1) ? 0 : 1.5;
    ctx.fillStyle = face;
    ctx.fillRect(x + l, y + t, s - l - r, s - t - b);
    ctx.fillStyle = edge;
    if (b) ctx.fillRect(x + l, y + s - b - s * 0.1, s - l - r, s * 0.1);
    if (r) ctx.fillRect(x + s - r - s * 0.06, y + t, s * 0.06, s - t - b);
    ctx.fillStyle = 'rgb(255 255 255 / 0.28)';
    if (t) ctx.fillRect(x + l, y + t, s - l - r, s * 0.06);
  }
}

function tube(ctx: CanvasRenderingContext2D, mask: Sides, x: number, y: number, s: number): void {
  if (sprite(ctx, art.tubeBack(mask), x, y, s)) {
    sprite(ctx, art.tubeFront(mask), x, y, s);
    return;
  }
  const cx = x + s / 2;
  const cy = y + s / 2;
  const sides = [N, E, S, W].filter((d) => mask & d);
  for (const [width, color] of [[0.6, 'rgb(40 45 70 / 0.55)'], [0.46, '#eef0f2']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = s * width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    ctx.beginPath();
    if (sides.length === 2) {
      const [a, b] = sides.map(vec) as [[number, number], [number, number]];
      ctx.moveTo(cx + (a[0] * s) / 2, cy + (a[1] * s) / 2);
      ctx.quadraticCurveTo(cx, cy, cx + (b[0] * s) / 2, cy + (b[1] * s) / 2);
    } else
      for (const d of sides) {
        const [dx, dy] = vec(d);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + (dx * s) / 2, cy + (dy * s) / 2);
      }
    ctx.stroke();
    disc(ctx, cx, cy, sides.length === 2 ? 0 : (s * width) / 2, color);
  }
}

/** 부품. open = 그 칸 튜브가 열린 변 */
function part(ctx: CanvasRenderingContext2D, p: Pick<LevelPart, 'type' | 'dir' | 'pair' | 'common' | 'start'>, x: number, y: number, s: number, open: Sides = E): void {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const left = p.dir === 'left';
  const side = open & W ? 'W' : open & E ? 'E' : open & N ? 'N' : 'S';
  const [ex, ey] = vec({ N, E, S, W }[side]);
  switch (p.type) {
    case 'gear':
    case 'motor': {
      const name = p.type === 'gear' ? art.gear(0) : art.motor(p.dir === 'ccw' ? -1 : 1, 0);
      if (sprite(ctx, name, x, y, s)) return;
      const color = p.type === 'gear' ? '#d9ae55' : '#cf8658';
      for (let k = 0; k < 8; k++) disc(ctx, cx + Math.cos((k * Math.PI) / 4) * s * 0.3, cy + Math.sin((k * Math.PI) / 4) * s * 0.3, s * 0.09, color);
      disc(ctx, cx, cy, s * 0.3, color);
      disc(ctx, cx, cy, s * 0.11, '#7d5f26');
      if (p.type === 'motor') {
        const d = p.dir === 'ccw' ? -1 : 1;
        ctx.strokeStyle = '#fff6ee';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.21, -2.4, 0.9);
        ctx.stroke();
        const a = d === 1 ? 0.9 : -2.4;
        const tx = cx + Math.cos(a) * s * 0.21;
        const ty = cy + Math.sin(a) * s * 0.21;
        disc(ctx, tx, ty, s * 0.09, '#fff6ee');
      }
      return;
    }
    case 'sensor':
      if (sprite(ctx, art.sensor(false), x, y, s)) return;
      ctx.fillStyle = '#6f9c7b';
      path(ctx, x + s * 0.2, y + s * 0.6, s * 0.6, s * 0.2, s * 0.1);
      ctx.fill();
      ctx.fillStyle = '#b9dcae';
      path(ctx, x + s * 0.28, y + s * 0.5, s * 0.44, s * 0.14, s * 0.07);
      ctx.fill();
      return;
    case 'plug':
      if (sprite(ctx, art.plug(side), cx + (ex * s) / 2, cy + (ey * s) / 2, s)) return; // 마개 그림의 기준점은 변의 가운데
      ctx.fillStyle = '#9f86bd';
      path(ctx, cx + ex * s * 0.36 - (ex ? s * 0.11 : s * 0.3), cy + ey * s * 0.36 - (ey ? s * 0.11 : s * 0.3), ex ? s * 0.22 : s * 0.6, ey ? s * 0.22 : s * 0.6, s * 0.08);
      ctx.fill();
      return;
    case 'tramp':
      if (sprite(ctx, art.tramp(0), x, y, s, left)) return;
      ctx.strokeStyle = '#e7e2d6';
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      for (const k of [0.32, 0.68]) {
        ctx.moveTo(x + s * k - s * 0.08, y + s * 0.85);
        ctx.lineTo(x + s * k + s * 0.08, y + s * 0.68);
        ctx.lineTo(x + s * k - s * 0.08, y + s * 0.52);
        ctx.lineTo(x + s * k + s * 0.08, y + s * 0.36);
      }
      ctx.stroke();
      ctx.fillStyle = '#c96f7e';
      path(ctx, x + s * 0.08, y + s * 0.14, s * 0.84, s * 0.22, s * 0.1);
      ctx.fill();
      ctx.fillStyle = '#fff6ee';
      ctx.beginPath();
      ctx.moveTo(cx + (left ? -0.2 : 0.2) * s, y + s * 0.25);
      ctx.lineTo(cx + (left ? 0.04 : -0.04) * s, y + s * 0.16);
      ctx.lineTo(cx + (left ? 0.04 : -0.04) * s, y + s * 0.34);
      ctx.fill();
      return;
    case 'cannon':
      if (sprite(ctx, art.cannon(), x, y, s, side === 'W')) return;
      ctx.fillStyle = '#56607c';
      path(ctx, side === 'W' ? x + s * 0.04 : x + s * 0.3, y + s * 0.26, s * 0.66, s * 0.48, s * 0.12);
      ctx.fill();
      ctx.fillStyle = '#2f3650';
      ctx.fillRect(side === 'W' ? x : x + s * 0.86, y + s * 0.22, s * 0.14, s * 0.56);
      disc(ctx, side === 'W' ? x + s * 0.55 : x + s * 0.45, y + s * 0.72, s * 0.17, '#b98a58');
      return;
    case 'warp': {
      if (sprite(ctx, art.warp(p.pair ?? 0, side), x, y, s)) return;
      const color = p.pair ? '#c48bb4' : '#6fb4a8';
      disc(ctx, cx, cy, s * 0.4, color);
      disc(ctx, cx, cy, s * 0.29, '#2c2436');
      disc(ctx, cx, cy, s * 0.14, color);
      disc(ctx, cx, cy, s * 0.07, '#2c2436');
      return;
    }
    case 'switch':
    case 'sorter': {
      const common = vec({ N, E, S, W }[p.common ?? 'N']);
      const turn = p.start === 'B' ? 1 : -1;
      // 시계 쪽(B)·반시계 쪽(A) 직각 갈래
      const arm: [number, number] = [-common[1] * turn, common[0] * turn];
      disc(ctx, cx, cy, s * 0.36, p.type === 'switch' ? '#5b6a94' : '#efe6d2');
      if (p.type === 'sorter') {
        disc(ctx, cx + arm[0] * s * 0.2, cy + arm[1] * s * 0.2, s * 0.13, HOUSE_COLORS.red);
        disc(ctx, cx - arm[0] * s * 0.2, cy - arm[1] * s * 0.2, s * 0.13, HOUSE_COLORS.blue);
      }
      ctx.strokeStyle = p.type === 'switch' ? '#f2d58c' : '#6b5a3a';
      ctx.lineWidth = s * 0.13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + common[0] * s * 0.32, cy + common[1] * s * 0.32);
      ctx.quadraticCurveTo(cx, cy, p.type === 'switch' ? cx + arm[0] * s * 0.32 : cx, p.type === 'switch' ? cy + arm[1] * s * 0.32 : cy);
      ctx.stroke();
      return;
    }
  }
}

function cat(ctx: CanvasRenderingContext2D, c: Cat, s: number, ox: number, oy: number): void {
  const x = ox + c.x * s;
  const y = oy + c.y * s;
  const right = c.look === 'right';
  if (atlas?.has(art.cat('sit'))) {
    atlas.draw(ctx, art.cat('sit'), x, y, s / CELL_PX, { flip: right });
    return;
  }
  const head = right ? 1.45 : c.look === 'left' ? 0.55 : 1;
  ctx.fillStyle = '#8b90a0';
  path(ctx, x + s * 0.2, y + s * 0.4, s * 1.6, s * 0.56, s * 0.28);
  ctx.fill();
  for (const d of [-0.28, 0.28]) {
    ctx.beginPath();
    ctx.moveTo(x + s * (head + d - 0.14), y + s * 0.32);
    ctx.lineTo(x + s * (head + d), y - s * 0.06);
    ctx.lineTo(x + s * (head + d + 0.14), y + s * 0.32);
    ctx.fillStyle = '#9ba0ae';
    ctx.fill();
  }
  disc(ctx, x + s * head, y + s * 0.5, s * 0.42, '#a4a9b7');
  const gaze = right ? 0.05 : c.look === 'left' ? -0.05 : 0;
  for (const d of [-0.16, 0.16]) {
    disc(ctx, x + s * (head + d), y + s * 0.46, s * 0.1, '#e2c86e');
    disc(ctx, x + s * (head + d + gaze), y + s * 0.46, s * 0.05, '#2c2630');
  }
}

function seed(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  if (sprite(ctx, art.seed(), x, y, s)) return;
  ctx.strokeStyle = '#f0d690';
  ctx.lineWidth = Math.max(1.5, s * 0.07);
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e2bd66';
  ctx.beginPath();
  ctx.ellipse(x + s / 2, y + s / 2, s * 0.15, s * 0.24, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

export interface Scene {
  w: number;
  h: number;
  minos: LevelMino[];
  parts: LevelPart[];
  cats: Cat[];
  seeds: XY[];
  bins: { red: number; blue: number }[];
  /** 투입구: 쓰는 쪽 */
  inlets: { left?: 0 | 1; right?: 0 | 1 };
}
export interface Overlay {
  cursor?: XY | null;
  /** 지금 놓으면 생길 것 */
  ghost?: LevelMino | null;
  /** 붉게 */
  bad?: XY[];
}

/** 판 + 투입구 줄(위 0.6칸) + 집 줄(아래 2칸) */
export const sceneRows = (hh: number): number => hh + 2.6;
export const SCENE_TOP = 0.6;

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, s: number, over: Overlay = {}): void {
  const { w, h: rows } = scene;
  const top = SCENE_TOP * s;
  ctx.fillStyle = '#34436a';
  path(ctx, 0, top, w * s, rows * s, s * 0.15);
  ctx.fill();
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) disc(ctx, (x + 0.5) * s, top + (y + 0.5) * s, s * 0.06, 'rgb(20 28 52 / 0.55)');

  const board = new Board(w, rows);
  for (const m of scene.minos) board.placeCells(m.id, m.r, srsCells(m.id, m.r), m.x, m.y);
  // 고양이가 보는 칸
  ctx.fillStyle = 'rgb(226 200 110 / 0.14)';
  for (const c of scene.cats) for (const q of catSight(board, c)) ctx.fillRect(q.x * s, top + q.y * s, s, s);

  for (const m of scene.minos) body(ctx, m, s, 0, top);
  const links = computeLinksWith(board, scene.parts);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++) {
      const i = board.idx(x, y);
      const mask = links.link[i]! | links.exit[i]!;
      if (board.at(x, y)?.kind === 'tube') tube(ctx, mask || board.at(x, y)!.inner, x * s, top + y * s, s);
    }
  for (const p of scene.parts) {
    const c = board.at(p.x, p.y);
    part(ctx, p, p.x * s, top + p.y * s, s, c?.kind === 'tube' ? (links.exit[board.idx(p.x, p.y)] || mirror(c.inner)) : E);
  }
  for (const c of scene.cats) cat(ctx, c, s, 0, top);
  for (const q of scene.seeds) seed(ctx, q.x * s, top + q.y * s, s);

  for (const side of ['left', 'right'] as const) {
    const color = scene.inlets[side];
    if (color === undefined) continue;
    const x = (side === 'left' ? 0.5 : w - 0.5) * s;
    ctx.fillStyle = color === 0 ? HOUSE_COLORS.red : HOUSE_COLORS.blue;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.36, 2);
    ctx.lineTo(x + s * 0.36, 2);
    ctx.lineTo(x, top - 2);
    ctx.fill();
  }
  houses(ctx, scene, s, top + rows * s + s * 0.1);

  if (over.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    body(ctx, over.ghost, s, 0, top);
    for (const c of srsCells(over.ghost.id, over.ghost.r)) if (c.cell.kind === 'tube') tube(ctx, c.cell.inner, (over.ghost.x + c.x) * s, top + (over.ghost.y + c.y) * s, s);
    ctx.restore();
  }
  for (const c of over.bad ?? []) {
    ctx.fillStyle = 'rgb(215 80 70 / 0.62)';
    ctx.fillRect(c.x * s + 1, top + c.y * s + 1, s - 2, s - 2);
  }
  if (over.cursor) {
    const { x, y } = over.cursor;
    const onHouse = y >= rows;
    ctx.strokeStyle = '#fff6d2';
    ctx.lineWidth = Math.max(2, s * 0.1);
    path(ctx, (onHouse ? Math.floor(x / 2) * 2 : x) * s + 2, top + y * s + (onHouse ? s * 0.1 : 0) + 2, (onHouse ? Math.min(2, w - Math.floor(x / 2) * 2) : 1) * s - 4, (onHouse ? 1.85 : 1) * s - 4, s * 0.15);
    ctx.stroke();
  }
}

const mirror = (s: Sides): Sides => (s === N ? S : s === S ? N : s === E ? W : E);

function computeLinksWith(board: Board, parts: LevelPart[]) {
  for (const p of parts) if (board.inBounds(p.x, p.y)) board.parts.set(board.idx(p.x, p.y), { type: p.type });
  return computeLinks(board);
}

function houses(ctx: CanvasRenderingContext2D, scene: Scene, s: number, y: number): void {
  scene.bins.forEach((b, i) => {
    const x = i * 2 * s;
    const wide = Math.min(2, scene.w - i * 2) * s;
    const roof = b.red && b.blue ? 'mix' : b.red ? 'red' : b.blue ? 'blue' : 'none';
    if (sprite(ctx, art.house(), x, y, s)) sprite(ctx, art.roof(roof), x, y, s);
    else {
      ctx.fillStyle = '#ded0b3';
      path(ctx, x + s * 0.1, y + s * 0.3, wide - s * 0.2, s * 0.75, s * 0.1);
      ctx.fill();
      ctx.fillStyle = roof === 'none' ? '#98a0b8' : roof === 'mix' ? '#9f86bd' : HOUSE_COLORS[roof];
      ctx.beginPath();
      ctx.moveTo(x + 1, y + s * 0.36);
      ctx.lineTo(x + s * 0.3, y);
      ctx.lineTo(x + wide - s * 0.3, y);
      ctx.lineTo(x + wide - 1, y + s * 0.36);
      ctx.fill();
    }
    // 목표 마릿수만큼 작은 점
    const dots = [...Array<string>(b.red).fill(HOUSE_COLORS.red), ...Array<string>(b.blue).fill(HOUSE_COLORS.blue)];
    const step = Math.min(s * 0.32, (wide - s * 0.4) / Math.max(1, dots.length));
    dots.forEach((color, k) => {
      const dx = x + wide / 2 + (k - (dots.length - 1) / 2) * step;
      disc(ctx, dx, y + s * 0.68, Math.min(s * 0.15, step * 0.55), '#3a2a3a');
      disc(ctx, dx, y + s * 0.68, Math.min(s * 0.11, step * 0.42), color);
    });
  });
}

/** CSS 크기 (w,h) 의 캔버스. devicePixelRatio 는 최대 2 */
export function sizeCanvas(canvas: HTMLCanvasElement, w: number, h_: number): CanvasRenderingContext2D {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h_ * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h_}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function picture(cls: string, w: number, h_: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = h('canvas', { class: `piece ${cls}`.trim(), 'aria-hidden': 'true' });
  const draw = () => {
    const ctx = sizeCanvas(canvas, w, h_);
    // 크기는 CSS(cls)가 정한다
    canvas.style.width = '';
    canvas.style.height = '';
    paint(ctx);
  };
  draw();
  withAtlas(draw);
  return canvas;
}

/** 블록 하나 (회전 r) */
export function piecePic(id: string, r = 0, cls = ''): HTMLCanvasElement {
  const cells = srsCells(id, r);
  const left = Math.min(...cells.map((c) => c.x));
  const top = Math.min(...cells.map((c) => c.y));
  const w = Math.max(...cells.map((c) => c.x)) - left + 1;
  const hh = Math.max(...cells.map((c) => c.y)) - top + 1;
  const s = 24;
  const size = 4 * s;
  return picture(cls, size, size, (ctx) => {
    ctx.translate((size - w * s) / 2, (size - hh * s) / 2);
    const m = { id, r, x: -left, y: -top };
    body(ctx, m, s, 0, 0);
    for (const c of cells) if (c.cell.kind === 'tube') tube(ctx, c.cell.inner, (c.x - left) * s, (c.y - top) * s, s);
  });
}

/** 칸의 오른쪽 변에 붙는 부품은 아이콘에서 가운데로 당긴다 */
const ICON_SHIFT: Partial<Record<PartType, number>> = { plug: 20, warp: 15 };

export function partPic(type: PartType, cls = ''): HTMLCanvasElement {
  return picture(cls, 48, 48, (ctx) => part(ctx, { type, dir: type === 'motor' ? 'cw' : 'right', common: 'N', start: 'A', pair: 0 }, 2 - (ICON_SHIFT[type] ?? 0), 2, 44, E));
}

export function catPicture(look: Cat['look'], cls = 'wide'): HTMLCanvasElement {
  return picture(cls, 80, 44, (ctx) => cat(ctx, { x: 0, y: 0, look }, 40, 0, 4));
}
