/**
 * 아틀라스 감싸개. 그림이 없거나 이름이 빠졌으면 알아볼 수 있는 단순한 도형으로 대신한다.
 * 뒤집기·회전은 모두 여기서 하므로 로더 쪽 축 규칙에 기대지 않는다. 크기는 "한 칸 = c px" 로 준다.
 */
import { loadAtlas, type Atlas } from '../art/atlas';
import { art, BIG_HAT, CELL_PX, type HatId, type HamPose } from '../art/names';
import type { HamKind } from '../core/contract';

interface Size {
  w: number;
  h: number;
  ox: number;
  oy: number;
}
type SizedAtlas = Atlas & { size?: (name: string) => Size | null };

let loading: Promise<Sprites> | null = null;
/** 그림을 못 불러와도 판은 뜬다. 다음에 열 때 다시 시도한다 */
export function loadSprites(): Promise<Sprites> {
  return (loading ??= loadAtlas('art/')
    .then((a) => new Sprites(a))
    .catch((e: unknown) => {
      console.warn('그림 없이 연다', e);
      loading = null;
      return new Sprites(null);
    }));
}

export interface Turn {
  rot?: number;
  flip?: boolean;
  sx?: number;
  sy?: number;
  alpha?: number;
}

const KIND_SIZE: Record<HamKind, number> = { tiny: 0.8, normal: 1, big: 1.18, brave: 1 };
/** 큰 햄스터 그림이 아직 없을 때 대신할 표정 */
const BIG_POSE: Record<string, HamPose> = { cheer: 'happy0', think: 'peek', wow: 'happy1', sleep: 'sleep' };
const BLOCK_TONE: Record<string, string> = { I: '#7fb3c4', O: '#d6bd7c', T: '#bfaedb', S: '#9cc3a0', Z: '#d59a92', L: '#d3a077', J: '#93aad0' };

/** 줄여 둔 그림을 이만큼(px) 넘게 쌓지 않는다 */
const READY_MAX = 12e6;

export class Sprites {
  readonly atlas: SizedAtlas | null;
  /**
   * 매 프레임 그릴 때의 한 칸 크기(기기 px)와 배율. Scene 이 켠다.
   * 켜져 있으면 2048px 시트를 매번 줄이지 않고, 그 크기로 한 번 줄여 둔 그림을 쓴다
   */
  live: { cell: number; dpr: number } | null = null;
  private readonly ready = new Map<string, HTMLCanvasElement>();
  private readyPx = 0;
  constructor(atlas: Atlas | null) {
    this.atlas = atlas;
  }
  has(name: string): boolean {
    return this.atlas?.has(name) ?? false;
  }
  size(name: string): Size | null {
    return this.has(name) ? (this.atlas!.size?.(name) ?? null) : null;
  }
  /** 앵커가 (x, y) 에 오게 */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, c: number): void {
    if (this.has(name)) {
      if (!this.live || !this.drawReady(ctx, name, x, y, c)) this.atlas!.draw(ctx, name, x, y, c / CELL_PX);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(c, c);
      stand(ctx, name);
      ctx.restore();
    }
  }
  /** 한 번 그려 둘 그림(층·블록)을 만들 때: 원본 시트에서 좋은 화질로 */
  still(paint: () => void): void {
    const { live } = this;
    this.live = null;
    paint();
    this.live = live;
  }
  private drawReady(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, c: number): boolean {
    const q = this.size(name);
    // 아직 못 받은 그림 대신 나오는 표시를 줄여 두면, 나중에 받아도 그대로 남는다
    if (!q || c <= 0 || !this.atlas!.loaded(name)) return false;
    // 줄여 둔 크기의 1/2 ~ 1 배로만 쓰이게 반씩 작은 것을 따로 둔다
    const want = c * this.live!.dpr;
    let cell = this.live!.cell;
    while (cell > want * 2 && cell > 8) cell /= 2;
    const key = `${name}|${cell}`;
    const k = cell / CELL_PX;
    // 앵커가 정수 px 에 놓이게 둔다. 칸에 맞춰 그리면 다시 보간되지 않아 흐려지지 않는다
    const ax = Math.ceil(q.ox * k) + 1;
    const ay = Math.ceil(q.oy * k) + 1;
    let cv = this.ready.get(key);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = Math.max(1, ax + Math.ceil((q.w - q.ox) * k) + 1);
      cv.height = Math.max(1, ay + Math.ceil((q.h - q.oy) * k) + 1);
      if (this.readyPx + cv.width * cv.height > READY_MAX) {
        this.ready.clear();
        this.readyPx = 0;
      }
      const g = cv.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      this.atlas!.draw(g, name, ax, ay, k);
      this.ready.set(key, cv);
      this.readyPx += cv.width * cv.height;
    }
    const u = c / cell;
    ctx.drawImage(cv, x - ax * u, y - ay * u, cv.width * u, cv.height * u);
    return true;
  }
  /** 정보판의 큰 햄스터를 s×s 상자에 */
  big(ctx: CanvasRenderingContext2D, mood: 'cheer' | 'think' | 'wow' | 'sleep', s: number, hat: HatId | null = null): void {
    const name = art.big(mood);
    const q = this.size(name);
    if (!q) return this.ham(ctx, { kind: 'normal', color: 0 }, BIG_POSE[mood]!, null, s / 2, s * 0.52, s * 1.08);
    const top = hat ? this.size(art.dressHat(hat)) : null;
    // 모자가 그림 위로 솟는 만큼 햄스터를 줄인다
    const over = top ? Math.max(0, top.oy * BIG_HAT.k - BIG_HAT.y) : 0;
    const k = s / Math.max(q.w, q.h + over);
    const x = (s - q.w * k) / 2;
    const y = s - q.h * k;
    this.draw(ctx, name, x + q.ox * k, y + q.oy * k, CELL_PX * k);
    if (top) this.draw(ctx, art.dressHat(hat!), x + BIG_HAT.x[mood] * k, y + BIG_HAT.y * k, CELL_PX * k * BIG_HAT.k);
  }
  /** 왼쪽 위 앵커 그림을 s×s 상자 가운데에 꽉 차게 */
  fit(ctx: CanvasRenderingContext2D, name: string, s: number): void {
    const q = this.size(name) ?? { w: 0.8 * CELL_PX, h: 0.8 * CELL_PX, ox: 0, oy: 0 };
    const k = (s * 0.98) / Math.max(q.w, q.h);
    this.draw(ctx, name, (s - q.w * k) / 2 + q.ox * k, (s - q.h * k) / 2 + q.oy * k, CELL_PX * k);
  }
  /** 앵커가 칸 왼쪽 위인 그림을, 상자(w×h 칸)의 가운데가 (cx, cy) 에 오게. 그 가운데를 축으로 돈다 */
  mid(ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, c: number, t: Turn = {}, w = 1, h = 1): void {
    this.turned(ctx, cx, cy, t, () => this.draw(ctx, name, (-w / 2) * c, (-h / 2) * c, c));
  }
  /** 앵커가 가운데인 그림 */
  at(ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, c: number, t: Turn = {}): void {
    this.turned(ctx, cx, cy, t, () => this.draw(ctx, name, 0, 0, c));
  }
  ham(ctx: CanvasRenderingContext2D, who: { kind: HamKind; color: 0 | 1 }, pose: HamPose, hat: HatId | null, cx: number, cy: number, c: number, t: Turn = {}): void {
    this.turned(ctx, cx, cy, t, () => {
      const own = art.ham(who.kind, who.color, pose);
      // 그 종류의 그림이 아직 없으면 보통 햄스터를 크기만 맞춰
      if (this.has(own) || who.kind === 'normal') this.draw(ctx, own, 0, 0, c);
      else this.draw(ctx, art.ham('normal', who.color, pose), 0, 0, c * KIND_SIZE[who.kind]);
      const name = hat && art.hat(hat, pose.startsWith('run') ? 'run' : 'front');
      if (name && this.has(name)) this.draw(ctx, name, 0, 0, c);
    });
  }
  private turned(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: Turn, f: () => void): void {
    ctx.save();
    ctx.translate(cx, cy);
    if (t.rot) ctx.rotate(t.rot);
    if (t.flip || t.sx !== undefined || t.sy !== undefined) ctx.scale((t.flip ? -1 : 1) * (t.sx ?? 1), t.sy ?? 1);
    if (t.alpha !== undefined) ctx.globalAlpha *= t.alpha;
    f();
    ctx.restore();
  }
}

/** 그림이 없을 때의 도형. 한 칸 = 1 */
function stand(ctx: CanvasRenderingContext2D, name: string): void {
  const p = name.split('/');
  const last = p[p.length - 1]!;
  const rect = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const spin = (Number(last) || 0) * (Math.PI / 40) * (p[1] === 'ccw' ? -1 : 1);
  const horizontal = last === 'E' || last === 'W';
  switch (p[0]) {
    case 'tube': {
      const mask = Number(last);
      ctx.strokeStyle = p[1] === 'back' ? 'rgb(24 32 58 / 0.62)' : 'rgb(255 255 255 / 0.13)';
      ctx.lineWidth = p[1] === 'back' ? 0.75 : 0.6;
      ctx.beginPath();
      for (const [bit, x, y] of [[1, 0.5, 0], [2, 1, 0.5], [4, 0.5, 1], [8, 0, 0.5]] as const) {
        if (!(mask & bit)) continue;
        ctx.moveTo(0.5, 0.5);
        ctx.lineTo(x, y);
      }
      ctx.lineJoin = 'round';
      ctx.stroke();
      return;
    }
    case 'ham': {
      const r = p[1] === 'tiny' ? 0.29 : p[1] === 'big' ? 0.45 : 0.38;
      disc(-r * 0.6, -r * 0.8, r * 0.32, '#b3784a');
      disc(r * 0.6, -r * 0.8, r * 0.32, '#b3784a');
      disc(0, 0, r, '#c98a55');
      rect(-r * 0.9, r * 0.2, r * 1.8, r * 0.3, 0.05, p[2] === 'red' ? '#c96a62' : '#6590c4');
      const look = last.startsWith('run') ? r * 0.35 : 0;
      disc(look - r * 0.3, -r * 0.2, r * 0.13, '#2c1c1c');
      disc(look + r * 0.3, -r * 0.2, r * 0.13, '#2c1c1c');
      return;
    }
    case 'gear':
    case 'motor':
      ctx.translate(0.5, 0.5);
      ctx.rotate(spin);
      for (let k = 0; k < 10; k++) {
        rect(0.38, -0.08, 0.16, 0.16, 0.03, p[0] === 'gear' ? '#c9a24c' : '#cc8455');
        ctx.rotate(Math.PI / 5);
      }
      disc(0, 0, 0.43, p[0] === 'gear' ? '#d9b35c' : '#d88f5e');
      disc(0, 0, 0.14, '#8a6a34');
      return;
    case 'cat':
      rect(0.35, 0.3, 1.55, 0.7, 0.3, '#8b90a0');
      disc(0.5, 0.25, 0.42, '#9ba0ae');
      disc(0.35, 0.22, 0.08, '#e2c86e');
      disc(0.66, 0.22, 0.08, '#e2c86e');
      return;
    case 'seed':
      ctx.strokeStyle = '#e2c878';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(0.5, 0.5, 0.37, 0, Math.PI * 2);
      ctx.stroke();
      disc(0.5, 0.5, 0.18, '#e2bd66');
      return;
    case 'seedicon':
      return disc(0.4, 0.4, 0.28, last === 'on' ? '#e2bd66' : '#4a5470');
    case 'crown':
      ctx.fillStyle = last === 'on' ? '#e2bd66' : '#4a5470';
      ctx.beginPath();
      for (const [x, y] of [[0.1, 0.68], [0.03, 0.22], [0.24, 0.42], [0.4, 0.1], [0.56, 0.42], [0.77, 0.22], [0.7, 0.68]] as const) ctx.lineTo(x, y);
      ctx.fill();
      return;
    case 'house':
      if (p[1] === 'body') {
        rect(0.06, 0.55, 1.88, 1.4, 0.06, '#ded0b3');
        rect(0.45, 0.95, 1.1, 1, 0.5, '#3a2338');
      } else rect(0, 0.1, 2, 0.5, 0.08, last === 'red' ? '#c96a62' : last === 'blue' ? '#6590c4' : last === 'mix' ? '#957dac' : '#8f97ab');
      return;
    case 'hopper':
      return rect(0.02, 0.1, 0.96, 0.85, 0.12, last === 'on' ? '#d8bc78' : '#8c93a8');
    case 'elbow':
      disc(0.5, 0.5, 0.47, '#cdbb9c');
      ctx.strokeStyle = '#4b5578';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(1, 0, 0.5, Math.PI / 2, Math.PI);
      ctx.stroke();
      return;
    case 'door':
      return last === 'h' ? rect(0.4, 0.08, 0.2, 0.84, 0.05, p[1] === 'red' ? '#c96a62' : '#6590c4') : rect(0.08, 0.4, 0.84, 0.2, 0.05, p[1] === 'red' ? '#c96a62' : '#6590c4');
    case 'sensor':
      return rect(0.2, last === 'down' ? 0.86 : 0.8, 0.6, 0.1, 0.05, '#7fc491');
    case 'tramp':
      return rect(0.05, 0.45 + (last === '2' ? 0.25 : 0), 0.9, 0.14, 0.07, '#cf7f97');
    case 'cannon':
      return rect(0.15, 0.1, 0.95, 0.8, 0.2, '#56617f');
    case 'warp': {
      const color = p[1] === '0' ? '#9a7ad0' : '#5fb39b';
      const at = last === 'E' || last === 'S' ? 0.74 : 0;
      return horizontal ? rect(at, 0.08, 0.26, 0.84, 0.1, color) : rect(0.08, at, 0.84, 0.26, 0.1, color);
    }
    case 'plug':
      return horizontal ? rect(-0.15, -0.38, 0.2, 0.76, 0.05, '#a97c54') : rect(-0.38, -0.15, 0.76, 0.2, 0.05, '#a97c54');
    case 'open':
      return horizontal ? rect(-0.08, -0.42, 0.1, 0.84, 0.04, '#d98c4a') : rect(-0.42, -0.08, 0.84, 0.1, 0.04, '#d98c4a');
    case 'ring':
      return last === 'h' ? rect(-0.05, -0.42, 0.1, 0.84, 0.04, '#d9b35c') : rect(-0.42, -0.05, 0.84, 0.1, 0.04, '#d9b35c');
  }
}
/** 블록 그림이 없을 때의 색 */
export const toneOf = (letter: string, fixed: boolean): string => (fixed ? '#ded0b3' : (BLOCK_TONE[letter] ?? '#c9b48c'));
