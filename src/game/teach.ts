/** 안내: 처음 나오는 요소의 시연 창, 첫 판의 손·키 안내, 도움말 */
import { buildFixed, type Level } from '../core/level';
import { evaluate, gearCells } from '../core/live';
import { poseCells } from '../core/reach';
import { DEMOS, type Demo } from './demos';
import { btn, canvas, el, icon, keycap, paintCanvas, ratio } from './dom';
import { bounds, Scene, type Look, type Pieces } from './draw';
import { Fx } from './fx';
import type { KeyAction } from './input-key';
import { Runner } from './runner';
import { worldAt } from './world';

/** 작은 판에서 되풀이되는 시연 */
class DemoPlayer {
  readonly cv = canvas('g-demo-cv');
  private readonly demo: Demo;
  private readonly pieces: Pieces;
  private readonly look: Look;
  private k = -1;
  private scene!: Scene;
  private runner!: Runner;
  private level!: Level;
  private readonly fx = new Fx();
  private startAt = 0;
  private doneAt: number | null = null;
  private last = 0;
  private readonly size: number;
  private readonly calm: boolean;

  constructor(demo: Demo, pieces: Pieces, look: Look, size: number, calm: boolean) {
    this.demo = demo;
    this.pieces = pieces;
    this.look = look;
    this.size = size;
    this.calm = calm;
    this.fx.calm = calm;
  }
  private open(k: number, now: number): void {
    const from = this.k;
    this.k = k;
    const { level } = this.demo.scenes[k]!;
    this.level = level;
    const { board } = buildFixed(level);
    this.scene = new Scene(level, board, this.pieces, this.look, new Set());
    this.scene.frame = false;
    this.scene.post = this.scene.bar = 0;
    this.runner = new Runner(level.h);
    this.place();
    // 앞 장면에서 옮긴 블록이 놓인다
    if (from >= 0 && this.demo.scenes[from]!.held) {
      const p = board.placed[board.placed.length - 1];
      if (p) this.scene.wobble(p.uid, now, 2);
    }
    this.runner.set(evaluate(board, level), gearCells(board));
    this.startAt = now;
    this.doneAt = null;
  }
  private place(): void {
    const c = this.cell();
    const dpr = ratio();
    // 기기 px 에 맞춰야 칸 사이에 실금이 없다
    const snap = (v: number) => Math.round(v * dpr) / dpr;
    this.scene.place(snap((this.width() - 4 * c) / 2), snap(1.1 * c), c, dpr);
  }
  private cell(): number {
    const dpr = ratio();
    return Math.round((this.size / 7.2) * dpr) / dpr;
  }
  private width(): number {
    return this.cell() * 5.4;
  }
  frame(now: number): void {
    if (this.k < 0) this.open(0, now);
    // 떠 있는 동안 브라우저를 확대·축소하거나 다른 모니터로 옮길 수 있다
    if (this.scene.dpr !== ratio()) this.place();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { held } = this.demo.scenes[this.k]!;
    const t = now - this.startAt;
    if (!held && t > 450) {
      for (const { actor, e } of this.runner.tick(dt * 0.55).events) {
        if (e.t === 'bounce') this.scene.bounceTramp(e.x, e.y, now);
        if (e.t === 'fire') this.scene.fireCannon(e.x, e.y, now);
        if (e.t === 'home') this.scene.bumpRoof(e.bin, now);
        if (e.t === 'pop' || e.t === 'warp') {
          const p = this.scene.hamPos(actor);
          this.fx.puff(this.scene.px(p.x), this.scene.py(p.y), this.scene.c);
        }
      }
      if (this.runner.settled) this.doneAt ??= now;
    }
    const heldFor = held ? held.path.length * 190 + 500 : 0;
    const over = held ? t > heldFor : this.doneAt !== null && now - this.doneAt > 1500;
    if (over) this.open((this.k + 1) % this.demo.scenes.length, now);
    this.fx.tick(dt);
    const c = this.cell();
    paintCanvas(this.cv, this.width(), c * (this.level.h + 3.15), (g) => {
      const { scene, runner } = this;
      const f = {
        now,
        calm: this.calm,
        world: worldAt(this.level, scene.board, runner.actors),
        actors: runner.actors,
        running: t > 450,
        rewinding: false,
        partyAt: null,
      };
      scene.draw(g, f);
      if (held && this.demo.scenes[this.k]!.held === held) {
        const p = Math.min(held.path.length - 1, Math.max(0, (t - 250) / 190));
        const i = Math.floor(p);
        const a = held.path[i]!;
        const b = held.path[Math.min(i + 1, held.path.length - 1)]!;
        const k = p - i;
        const box = bounds(poseCells(held.id, held.r));
        scene.drawHeld(g, { ...f, held: { defId: held.id, r: held.r, x: a[0] + (b[0] - a[0]) * k + box.x + box.w / 2, y: a[1] + (b[1] - a[1]) * k + box.y + box.h / 2, rot: 0, lift: 1 } });
      }
      this.fx.draw(g);
    });
  }
}

export interface Popup {
  el: HTMLElement;
  /** 아무 조작이나 하면 닫히는가 */
  light: boolean;
  frame(now: number): void;
  /** 창 안에서 쓰는 키. 썼으면 true */
  keys?(a: KeyAction): boolean;
  /** 키보드로 열었을 때 첫 포커스 */
  focus?(): void;
}

export function demoPopup(key: string, pieces: Pieces, look: Look, calm: boolean): Popup | null {
  const demo = DEMOS[key];
  if (!demo) return null;
  const size = Math.min(330, window.innerHeight * (window.innerHeight < 500 ? 0.72 : 0.46), window.innerWidth * 0.8);
  const player = new DemoPlayer(demo, pieces, look, size, calm);
  const e = el('div', 'g-pop g-demo', player.cv, el('div', 'g-demo-text', el('h2', '', demo.name), el('p', '', demo.line)));
  e.dataset.demo = key;
  return { el: e, light: true, frame: (now) => player.frame(now) };
}

/** 도움말: 키 그림 표 하나 (손가락만 쓰는 기기면 손짓 표) + 이 판에 나오는 요소 다시 보기 */
export function helpPopup(topics: string[], open: (key: string) => void, close: () => void, touch: boolean): Popup {
  const row = (label: string, ...keys: (string | HTMLElement)[]) =>
    el('div', 'g-row', el('span', 'g-keys', ...keys.map((k) => (typeof k === 'string' ? keycap(k) : k))), el('span', '', label));
  const rows = touch
    ? [
        row('놓기·옮기기', hand('끌기')),
        row('돌리기', hand('톡')),
        row('치우기', hand('판 밖으로 끌기')),
        row('부품 설명', hand('꾹')),
      ]
    : [
        row('집기', '1~9'),
        row('이전·다음', 'Q', 'E'),
        row('옮기기', '←', '→', '↓'),
        row('돌리기', 'Z', 'X', '↑'),
        row('놓기·집기', 'Space'),
        row('내려놓기', 'Esc'),
        row('블록 ↔ 부품', 'Tab'),
        row('부품 치우기', 'Del'),
        row('무르기', '⌫'),
        row('다시하기', '⇧', '⌫'),
        row('처음부터 (꾹)', 'R'),
        row('힌트', 'H'),
        row('소리', 'M'),
        row('돌리기 (끄는 중)', hand('우클릭'), hand('휠')),
      ];
  const e = el(
    'div',
    `g-pop g-help${touch ? ' touch' : ''}`,
    btn('g-btn g-small g-close', '닫기', close, icon('close')),
    el('div', 'g-table', ...rows),
  );
  const again = topics.map((k) => btn('g-topic', DEMOS[k]!.name, () => open(k), DEMOS[k]!.name));
  if (again.length) e.append(el('div', 'g-topics', ...again));
  // 요소 버튼을 돌고 마지막이 닫기
  const stops = [...again, e.querySelector<HTMLButtonElement>('.g-close')!];
  const at = () => stops.indexOf(document.activeElement as HTMLButtonElement);
  const move = (d: 1 | -1) => stops[(Math.max(0, at()) + d + stops.length) % stops.length]!.focus();
  return {
    el: e,
    light: false,
    frame: () => undefined,
    focus: () => stops[0]!.focus({ preventScroll: true }),
    keys: (a) => {
      if (a.t === 'arrow') {
        if (!a.repeat) move(a.dir === 'left' || a.dir === 'up' ? -1 : 1);
      } else if (a.t === 'mode') move(1);
      else if ((a.t === 'confirm' || a.t === 'drop') && at() >= 0) stops[at()]!.click();
      else return false;
      return true;
    },
  };
}
const hand = (s: string): HTMLElement => keycap(s, 'soft');

/** 판에 나오는 요소 이름 (도움말의 다시 보기용) */
export function topicsOf(level: Level): string[] {
  const out = new Set<string>(level.allowed.parts);
  for (const p of level.fixed?.parts ?? []) out.add(p.type);
  if (level.cats?.length) out.add('cat');
  for (const q of level.queue) if (q.kind && q.kind !== 'normal') out.add(q.kind);
  if (level.intro) out.add(level.intro);
  return [...out].filter((k) => k in DEMOS);
}

/** 첫 판 안내: 지금 할 것 하나만 화면 위에서 가리킨다 */
export type GuideCue =
  | { t: 'none' }
  | { t: 'key'; label: string; x: number; y: number }
  /** 손이 여기를 톡 친다 */
  | { t: 'tap'; x: number; y: number }
  | { t: 'drag'; x: number; y: number; tx: number; ty: number };

const HAND =
  '<svg viewBox="0 0 48 56"><path d="M17 31V9.500a4.500 4.500 0 0 1 9 0V24l11.500 2.300A6 6 0 0 1 42 32.500l-1.700 11A9 9 0 0 1 31.400 51H22a9 9 0 0 1-7-3.300L5.500 35.500a4.300 4.300 0 0 1 6.300-5.800z" fill="#f8eed8" stroke="#55401f" stroke-width="3" stroke-linejoin="round"/></svg>';

export class Guide {
  readonly el = el('div', 'g-guide');
  private readonly key = keycap('');
  private readonly hand = el('div', 'g-hand');
  private since = 0;
  private last = '';

  constructor() {
    this.hand.innerHTML = HAND;
    this.el.append(this.key, this.hand);
  }
  frame(cue: GuideCue, now: number): void {
    const sig = `${cue.t}${cue.t === 'key' ? cue.label : ''}`;
    if (sig !== this.last) {
      this.last = sig;
      this.since = now;
    }
    this.key.hidden = cue.t !== 'key';
    this.hand.hidden = cue.t !== 'tap' && cue.t !== 'drag';
    if (cue.t === 'none') return;
    if (cue.t === 'key') {
      this.key.textContent = cue.label;
      const press = (now - this.since) % 900 > 640 ? 1 : 0;
      this.key.classList.toggle('press', press === 1);
      this.key.style.transform = `translate(${cue.x}px, ${cue.y + press * 4}px) translate(-50%, -50%)`;
      return;
    }
    const t = ((now - this.since) % 2100) / 2100;
    let { x, y } = cue;
    let press = 0;
    let alpha = 1;
    if (cue.t === 'tap') press = t % 0.5 > 0.3 ? 1 : 0;
    else {
      const k = Math.min(1, Math.max(0, (t - 0.18) / 0.5));
      const e = k * k * (3 - 2 * k);
      x += (cue.tx - x) * e;
      y += (cue.ty - y) * e;
      press = t > 0.1 && t < 0.74 ? 1 : 0;
      alpha = t > 0.86 ? (1 - t) / 0.14 : Math.min(1, t / 0.08);
    }
    this.hand.style.opacity = String(alpha);
    this.hand.classList.toggle('press', press === 1);
    this.hand.style.transform = `translate(${x}px, ${y}px) translate(-42%, -8%) scale(${press ? 0.88 : 1})`;
  }
}
