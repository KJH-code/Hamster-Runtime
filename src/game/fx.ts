/** 입자와 흔들림. 나무 장난감 느낌의 먼지·톱밥·색종이·하트만 쓴다. 좌표는 화면 px */
type Kind = 'dust' | 'chip' | 'paper' | 'heart' | 'glint' | 'seed' | 'ring';
interface Bit {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 중력 (px/초²) */
  g: number;
  drag: number;
  rot: number;
  spin: number;
  size: number;
  color: string;
  /** 시작까지 남은 시간, 나이, 수명 (초) */
  wait: number;
  age: number;
  life: number;
}
interface Flight {
  x: number;
  y: number;
  tx: number;
  ty: number;
  size: number;
  age: number;
  life: number;
  done: () => void;
}

const PAPER = ['#d98f84', '#e2c074', '#8fb79a', '#8aa7cf', '#b8a2d2', '#efe2c4'];
const LIMIT = 420;

export class Fx {
  calm = false;
  private bits: Bit[] = [];
  private flights: Flight[] = [];
  private shakeLeft = 0;
  private shakePower = 0;
  private readonly rnd: () => number;

  constructor(rnd: () => number = Math.random) {
    this.rnd = rnd;
  }
  private r(a: number, b: number): number {
    return a + this.rnd() * (b - a);
  }
  private add(kind: Kind, x: number, y: number, size: number, color: string, o: Partial<Bit> = {}): void {
    if (this.bits.length >= LIMIT) return;
    this.bits.push({ kind, x, y, size, color, vx: 0, vy: 0, g: 0, drag: 0, rot: 0, spin: 0, wait: 0, age: 0, life: 0.5, ...o });
  }

  shake(power: number): void {
    if (this.calm) return;
    this.shakePower = Math.max(power, this.shakeLeft > 0 ? this.shakePower : 0);
    this.shakeLeft = 0.16;
  }
  /** 블록이 놓인 바닥선을 따라 먼지와 톱밥 */
  thud(x0: number, x1: number, y: number, c: number, tone: string): void {
    const n = this.calm ? 3 : 7;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const out = (u - 0.5) * 2;
      this.add('dust', x0 + (x1 - x0) * u, y - c * 0.04, c * this.r(0.1, 0.19), '#e9dfc8', { vx: out * c * this.r(1.6, 3.2), vy: -c * this.r(0.2, 0.9), drag: 5, life: this.r(0.32, 0.5) });
    }
    if (this.calm) return;
    for (let k = 0; k < 7; k++)
      this.add('chip', this.r(x0, x1), y - c * 0.08, c * this.r(0.05, 0.1), k % 2 ? tone : '#ecdcb8', { vx: c * this.r(-2.6, 2.6), vy: -c * this.r(2, 5), g: c * 19, rot: this.r(0, 6), spin: this.r(-12, 12), life: this.r(0.35, 0.6) });
  }
  puff(x: number, y: number, c: number, n = 5, color = '#e9dfc8'): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + this.r(0, 0.6);
      this.add('dust', x, y, c * this.r(0.08, 0.15), color, { vx: Math.cos(a) * c * this.r(1, 2.4), vy: Math.sin(a) * c * this.r(1, 2.4), drag: 5, life: this.r(0.25, 0.42) });
    }
  }
  /** 이음매 고리가 차례로 반짝 */
  glint(x: number, y: number, c: number, wait: number): void {
    this.add('ring', x, y, c * 0.44, '#fff0bd', { wait, life: 0.3 });
    this.add('glint', x + c * 0.16, y - c * 0.24, c * 0.24, '#fff8dd', { wait, life: 0.32, spin: 3 });
  }
  hearts(x: number, y: number, c: number, n = 3): void {
    for (let k = 0; k < n; k++)
      this.add('heart', x + this.r(-0.3, 0.3) * c, y, c * this.r(0.11, 0.17), k % 2 ? '#e2a79c' : '#d9867c', { vx: this.r(-0.8, 0.8) * c, vy: -c * this.r(1.1, 2), drag: 1.6, wait: k * 0.07, rot: this.r(-0.3, 0.3), life: 0.85 });
  }
  confetti(x: number, y: number, c: number, n: number, wait = 0): void {
    if (this.calm) n = Math.ceil(n / 4);
    for (let k = 0; k < n; k++)
      this.add('paper', x, y, c * this.r(0.08, 0.15), PAPER[k % PAPER.length]!, { vx: c * this.r(-5, 5), vy: -c * this.r(5, 13), g: c * 15, drag: 1.5, rot: this.r(0, 6), spin: this.r(-9, 9), wait: wait + this.r(0, 0.08), life: this.r(1, 1.7) });
  }
  /** 씨앗이 정보판 칸으로 날아간다 */
  fly(x: number, y: number, tx: number, ty: number, size: number, done: () => void): void {
    this.flights.push({ x, y, tx, ty, size, age: 0, life: 0.5, done });
  }
  get busy(): boolean {
    return this.bits.length > 0 || this.flights.length > 0 || this.shakeLeft > 0;
  }
  /** 판 밖까지 가는 것이 있는가 */
  get aloft(): boolean {
    return this.flights.length > 0 || this.bits.some((b) => b.kind === 'paper');
  }
  clearFlights(): void {
    this.flights = [];
  }

  tick(dt: number): { x: number; y: number } {
    for (const b of this.bits) {
      if (b.wait > 0) {
        b.wait -= dt;
        continue;
      }
      b.age += dt;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy = b.vy * k + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
    }
    this.bits = this.bits.filter((b) => b.age < b.life);
    for (const f of [...this.flights]) {
      f.age += dt;
      if (f.age < f.life) continue;
      this.flights.splice(this.flights.indexOf(f), 1);
      f.done();
    }
    this.shakeLeft = Math.max(0, this.shakeLeft - dt);
    const s = this.shakeLeft > 0 ? this.shakePower * (this.shakeLeft / 0.16) : 0;
    return { x: s ? this.r(-s, s) * 0.5 : 0, y: s ? this.r(-s, s) : 0 };
  }

  /** 판 위의 먼지·톱밥·하트 */
  draw(ctx: CanvasRenderingContext2D): void {
    this.drawBits(ctx, (b) => b.kind !== 'paper');
  }
  /** 판 밖까지 가는 색종이와 씨앗 */
  drawSky(ctx: CanvasRenderingContext2D, seed: (x: number, y: number, size: number, rot: number) => void): void {
    this.drawBits(ctx, (b) => b.kind === 'paper');
    for (const f of this.flights) {
      const k = f.age / f.life;
      const e = k * k * (3 - 2 * k);
      const lift = Math.sin(k * Math.PI) * -Math.min(110, Math.abs(f.tx - f.x) * 0.25 + 30);
      seed(f.x + (f.tx - f.x) * e, f.y + (f.ty - f.y) * e + lift, f.size * (1 + Math.sin(k * Math.PI) * 0.5), k * 6);
    }
  }
  private drawBits(ctx: CanvasRenderingContext2D, which: (b: Bit) => boolean): void {
    for (const b of this.bits) {
      if (b.wait > 0 || !which(b)) continue;
      const k = b.age / b.life;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      ctx.strokeStyle = b.color;
      const s = b.size;
      switch (b.kind) {
        case 'dust':
          ctx.globalAlpha = 0.5 * (1 - k);
          ctx.beginPath();
          ctx.arc(0, 0, s * (0.7 + k * 0.9), 0, 7);
          ctx.fill();
          break;
        case 'chip':
          ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
          ctx.beginPath();
          ctx.roundRect(-s / 2, -s / 4, s, s / 2, s * 0.15);
          ctx.fill();
          break;
        case 'paper':
          ctx.globalAlpha = Math.min(1, (1 - k) * 3);
          ctx.scale(1, Math.cos(b.age * 9 + b.size));
          ctx.beginPath();
          ctx.roundRect(-s / 2, -s * 0.7, s, s * 1.4, s * 0.2);
          ctx.fill();
          break;
        case 'heart': {
          ctx.globalAlpha = Math.min(1, (1 - k) * 2);
          const g = 0.6 + Math.min(1, k * 5) * 0.4;
          ctx.scale(g * s, g * s);
          ctx.beginPath();
          ctx.moveTo(0, 0.9);
          ctx.bezierCurveTo(-1.5, -0.1, -0.9, -1.1, 0, -0.4);
          ctx.bezierCurveTo(0.9, -1.1, 1.5, -0.1, 0, 0.9);
          ctx.fill();
          break;
        }
        case 'ring':
          ctx.globalAlpha = 0.85 * (1 - k);
          ctx.lineWidth = s * 0.22 * (1 - k) + 0.5;
          ctx.beginPath();
          ctx.arc(0, 0, s * (0.75 + k * 0.55), 0, 7);
          ctx.stroke();
          break;
        case 'glint': {
          const g = Math.sin(k * Math.PI) * s;
          ctx.beginPath();
          for (let q = 0; q < 8; q++) {
            const a = (q * Math.PI) / 4;
            const r = q % 2 ? g * 0.24 : g;
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}
