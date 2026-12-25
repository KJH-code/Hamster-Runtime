/** 정보판·트레이·버튼 (DOM). 상태를 받아 그대로 보여 주기만 한다 */
import { art } from '../art/names';
import type { TrayItem } from '../core/contract';
import type { Level } from '../core/level';
import { poseCells } from '../core/reach';
import type { Part } from '../core/types';
import type { GameHost } from './contract';
import { btn, canvas, el, icon, paintCanvas } from './dom';
import { bounds, drawPartIcon, type Pieces } from './draw';
import type { GameLayout } from './layout';
import type { Sprites } from './sprites';

export type HudAct = 'exit' | 'sound' | 'help' | 'undo' | 'redo' | 'reset' | 'hint';
export interface HudState {
  tray: TrayItem[];
  /** 트레이 칸마다의 회전 */
  rot: Record<string, number>;
  /** 트레이 부품의 모양 */
  part: (item: TrayItem) => Part;
  /** 숫자 키를 보여 줄 줄 (키보드를 쓸 때만) */
  keys: 'mino' | 'part' | null;
  picked: string | null;
  flash: string | null;
  seeds: ReadonlySet<number>;
  pieces: number;
  home: number;
  /** 지금 차례인 마리 */
  current: number;
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  sound: boolean;
  money: number | null;
  resetK: number;
  mood: 'cheer' | 'think' | 'wow' | 'sleep';
}

interface Tile {
  item: TrayItem;
  el: HTMLElement;
  cv: HTMLCanvasElement;
  key: HTMLElement;
  left: HTMLElement;
  size: number;
  /** 방금 돌린 각도 */
  drawn: string;
}

export class Hud {
  readonly info = el('section', 'g-panel g-info');
  readonly tray = el('section', 'g-panel g-tray');
  private readonly scroll = el('div', 'g-scroll');
  private readonly tiles: Tile[] = [];
  private readonly buttons = new Map<HudAct, HTMLButtonElement>();
  private readonly seedCv: HTMLCanvasElement[] = [];
  private readonly queueCv: { box: HTMLElement; cv: HTMLCanvasElement }[] = [];
  private readonly crown = canvas('g-crown');
  private readonly count = el('b');
  private readonly money = el('b');
  private readonly big = canvas('g-big');
  private readonly homeCount = el('b');
  private readonly groups: HTMLElement[] = [];
  private readonly sp: Sprites;
  private readonly pieces: Pieces;
  private readonly level: Level;
  private readonly host: GameHost;
  private layout: GameLayout | null = null;
  private seen = '';
  private seedSize = 34;
  private hamSize = 26;
  private readonly goals: HTMLElement;
  /** 넘친 트레이를 한 화면씩 민다. 끝이면 처음으로 */
  private readonly more = btn('g-more', '더 보기', () => this.page());
  private bigSize = 0;
  private bigSeen = '';

  constructor(level: Level, host: GameHost, sp: Sprites, pieces: Pieces, items: TrayItem[], act: (a: HudAct) => void) {
    this.sp = sp;
    this.pieces = pieces;
    this.level = level;
    this.host = host;
    const button = (a: HudAct, ic: Parameters<typeof icon>[0], label: string, cls = '') => {
      const b = btn(`g-btn ${cls}`, label, () => {
        b.blur();
        act(a);
      }, icon(ic));
      b.tabIndex = -1;
      b.dataset.act = a;
      this.buttons.set(a, b);
      return b;
    };
    const sound = button('sound', 'sound', '소리', 'g-small');
    sound.append(icon('mute'));
    const seeds = el('div', 'g-seeds');
    for (let k = 0; k < (level.seeds?.length ?? 0); k++) {
      const cv = canvas('');
      this.seedCv.push(cv);
      seeds.append(cv);
    }
    const queue = el('div', 'g-queue');
    level.queue.forEach((q) => {
      const cv = canvas('');
      const box = el('span', `g-qham from-${q.inject}`, cv);
      this.queueCv.push({ box, cv });
      queue.append(box);
    });
    const crown = el('div', 'g-count', this.crown, this.count);
    if (level.par !== undefined && !host.wallet) crown.append(el('small', '', `/ ${level.par}`));
    const goals = (this.goals = el('div', 'g-goals', seeds, crown));
    if (host.wallet) goals.append(el('div', 'g-count g-money', el('i', 'g-coin'), this.money));
    this.info.append(
      el('nav', 'g-top', button('exit', 'back', '나가기', 'g-small'), sound, button('help', 'help', '도움말', 'g-small')),
      el('header', 'g-title', el('small', '', host.subtitle), el('h1', '', level.name)),
      goals,
      el('div', 'g-hams', el('small', 'g-label', '집에 온 햄스터 ', this.homeCount), queue),
      this.big,
    );
    const actions = el('div', 'g-actions', button('undo', 'undo', '무르기'), button('redo', 'redo', '다시하기'), button('reset', 'reset', '처음부터'), button('hint', 'hint', '힌트', 'g-green'));
    if (!level.solution) this.buttons.get('hint')!.hidden = true;

    let group: HTMLElement | null = null;
    let kind = '';
    items.forEach((item, i) => {
      if (item.type !== kind) {
        kind = item.type;
        group = el('div', `g-group g-${kind}s`);
        this.groups.push(group);
        this.scroll.append(el('h2', 'g-head', kind === 'mino' ? '블록' : '부품'), group);
      }
      const cv = canvas('');
      const key = el('kbd', 'g-num', String(this.numberOf(items, i)));
      const left = el('span', 'g-left');
      const t = el('div', 'g-tile', cv, key, left);
      t.dataset.tray = String(i);
      t.dataset.id = item.id;
      if (host.wallet) {
        t.classList.add('priced');
        t.append(el('span', 'g-price', String(host.wallet.prices(item.id))));
      }
      group!.append(t);
      this.tiles.push({ item, el: t, cv, key, left, size: 80, drawn: '' });
    });
    this.more.tabIndex = -1;
    this.scroll.addEventListener('scroll', () => this.markMore());
    this.tray.append(this.scroll, this.more, actions);
  }
  private numberOf(items: TrayItem[], i: number): number {
    return items.slice(0, i + 1).filter((t) => t.type === items[i]!.type).length;
  }

  place(l: GameLayout): void {
    this.layout = l;
    this.seen = this.bigSeen = '';
    for (const [e, r] of [[this.info, l.info], [this.tray, l.tray]] as const) Object.assign(e.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const wide = l.mode === 'wide';
    const low = wide && l.info.h < 480;
    this.info.classList.toggle('low', low);
    this.tray.classList.toggle('low', low);
    this.seedSize = wide ? (low ? 24 : 38) : 26;
    const nM = this.tiles.filter((t) => t.item.type === 'mino').length;
    const nP = this.tiles.length - nM;
    if (wide) {
      // 다 보이는 가장 큰 칸을 고른다. 정 안 되면 세로로 민다
      const w = l.tray.w - (low ? 20 : 36);
      const h = l.tray.h - (low ? 64 : 112);
      let size = low ? 88 : 170;
      const need = (s: number) => {
        const row = (n: number, tile: number, tall: number) => (n ? Math.ceil(n / Math.max(1, Math.floor((w + 8) / (tile + 8)))) * (tall + 8) + (low ? 0 : 38) : 0);
        return row(nM, s, s * 0.78) + row(nP, s * 0.56, s * 0.56);
      };
      while (size > (low ? 50 : 72) && need(size) > h) size -= 2;
      for (const t of this.tiles) this.sizeTile(t, t.item.type === 'mino' ? size : size * 0.56, t.item.type === 'mino' ? size * 0.78 : size * 0.56);
    } else {
      // 한 줄과 두 줄(블록 위, 부품 아래) 중 칸이 더 커지는 쪽. 그래도 넘치면 옆으로 민다
      const h = l.tray.h - 62;
      const w = l.tray.w - 18;
      const one = Math.min(h, (w - (nM + nP) * 4 - (nP ? 30 : 0)) / (nM * 1.12 + nP * 0.8));
      const both = nM > 0 && nP > 0;
      let sM = both ? Math.min(h * 0.54, (w - nM * 4) / nM / 1.12) : 0;
      let sP = both ? Math.min(h * 0.42, (w - nP * 4) / nP) : 0;
      let two = sM > one && sM >= 44 && sP >= 36;
      if (!two && one < 50 && both && h >= 104) {
        two = true;
        sM = h * 0.54;
        sP = h * 0.42;
      }
      if (!two) {
        sM = Math.max(Math.min(h, 72), one);
        sP = sM * 0.8;
      }
      this.scroll.classList.toggle('two', two);
      for (const t of this.tiles) t.item.type === 'mino' ? this.sizeTile(t, sM * 1.12, sM) : this.sizeTile(t, sP, two ? sP : sM);
    }
    this.scroll.classList.remove('over-x'); // 버튼 자리로 준 여백까지 재지 않게
    this.markMore();
    this.paintQueue(wide && !low ? 40 : 26);
    const used = wide ? Array.from(this.info.children).filter((c) => c !== this.big).reduce((a, c) => Math.max(a, (c as HTMLElement).offsetTop + (c as HTMLElement).offsetHeight), 0) : 1e9;
    this.bigSize = Math.min(l.info.w - 30, l.info.h - used - 16, 340);
    this.big.hidden = this.bigSize < 70;
  }
  private paintQueue(s: number): void {
    this.hamSize = s;
    this.queueCv.forEach(({ cv }, k) => {
      const q = this.level.queue[k]!;
      paintCanvas(cv, s, s, (g) => this.sp.ham(g, { kind: q.kind ?? 'normal', color: q.color === 'red' ? 0 : 1 }, 'idle', null, s / 2, s / 2, s * 1.05));
    });
  }
  /** 세로 화면은 목표와 햄스터가 한 줄이다. 목표가 쓰고 남은 폭에 들어가게 */
  private fitQueue(): void {
    if (this.layout?.mode !== 'tall') return;
    const box = this.info.getBoundingClientRect();
    const room = box.right - 8 - this.goals.getBoundingClientRect().right - 10;
    // 한 마리 = 그림 + 테두리 4 + 간격 2
    const s = Math.max(12, Math.min(26, Math.floor(room / this.queueCv.length) - 6));
    if (s !== this.hamSize) this.paintQueue(s);
  }
  private sizeTile(t: Tile, w: number, h: number): void {
    t.el.style.width = `${w}px`;
    t.el.style.height = `${h}px`;
    t.size = Math.min(w, h);
    t.drawn = '';
  }

  tile(id: string): HTMLElement | null {
    return this.tiles.find((t) => t.item.id === id)?.el ?? null;
  }
  seedAt(k: number): { x: number; y: number } {
    const r = this.seedCv[k]?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: 0, y: 0 };
  }
  /** 씨앗이 꽂히는 순간 */
  popSeed(k: number): void {
    restart(this.seedCv[k], 'pop');
  }
  spin(id: string, dir: 1 | -1): void {
    const t = this.tiles.find((q) => q.item.id === id);
    if (!t) return;
    t.cv.style.setProperty('--from', `${-90 * dir}deg`);
    restart(t.cv, 'spin');
  }
  nudge(id: string): void {
    restart(this.tiles.find((q) => q.item.id === id)?.el, 'nudge');
  }
  refuse(a: HudAct): void {
    restart(this.buttons.get(a), 'nudge');
  }
  overflow(): 'x' | 'y' | null {
    if (this.scroll.scrollWidth > this.scroll.clientWidth + 2) return 'x';
    return this.scroll.scrollHeight > this.scroll.clientHeight + 2 ? 'y' : null;
  }
  scrollBy(d: number): void {
    if (this.overflow() === 'x') this.scroll.scrollLeft += d;
    else this.scroll.scrollTop += d;
  }
  private page(): void {
    this.more.blur();
    const { scroll } = this;
    const x = this.overflow() === 'x';
    const size = x ? scroll.clientWidth : scroll.clientHeight;
    if (this.more.classList.contains('back')) scroll.scrollTo(0, 0);
    else this.scrollBy(size * 0.75);
  }
  private markMore(): void {
    const { scroll, more } = this;
    const over = this.overflow();
    scroll.classList.toggle('over-x', over === 'x');
    scroll.classList.toggle('over-y', over === 'y');
    more.hidden = !over;
    more.classList.toggle('down', over === 'y');
    more.classList.toggle('back', over === 'x' ? scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 2 : scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2);
  }
  reveal(id: string): void {
    this.tile(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  sync(s: HudState): void {
    if (!this.layout) return;
    this.buttons.get('reset')!.style.setProperty('--hold', String(s.resetK));
    const key = JSON.stringify([s.tray.map((t) => t.left), s.rot, s.tray.map((t) => (t.type === 'part' ? s.part(t) : 0)), s.keys, s.picked, s.flash, [...s.seeds], s.pieces, s.home, s.current, s.canUndo, s.canRedo, s.canReset, s.sound, s.money]);
    if (key !== this.seen) {
      this.seen = key;
      this.paint(s);
    }
    if (s.mood !== this.bigSeen && !this.big.hidden) {
      this.bigSeen = s.mood;
      paintCanvas(this.big, this.bigSize, this.bigSize, (g) => this.sp.big(g, s.mood, this.bigSize, this.host.look.hat));
      restart(this.big, 'bounce');
    }
  }
  private paint(s: HudState): void {
    const { host, level } = this;
    s.tray.forEach((item, i) => {
      const t = this.tiles[i];
      if (!t) return;
      const price = host.wallet?.prices(item.id) ?? 0;
      const out = item.left === 0 || (s.money !== null && price > s.money);
      t.el.classList.toggle('out', out);
      t.el.classList.toggle('picked', s.picked === item.id);
      t.el.classList.toggle('flash', s.flash === item.id);
      t.key.hidden = s.keys !== item.type || Number(t.key.textContent) > 9;
      t.left.hidden = item.left === null;
      t.left.textContent = `×${item.left ?? ''}`;
      const look = item.type === 'mino' ? String(s.rot[item.id] ?? 0) : JSON.stringify(s.part(item));
      if (look === t.drawn) return;
      t.drawn = look;
      const w = parseFloat(t.el.style.width) - 6;
      const h = parseFloat(t.el.style.height) - 6;
      paintCanvas(t.cv, w, h, (g) => {
        if (item.type === 'part') {
          const q = Math.min(w, h);
          g.translate((w - q) / 2, (h - q) / 2);
          return drawPartIcon(g, this.sp, s.part(item), q);
        }
        const r = s.rot[item.id] ?? 0;
        const b = bounds(poseCells(item.id, r));
        const c = Math.min((w - 8) / Math.max(3.3, b.w + 0.1), (h - 8) / Math.max(2.9, b.h + 0.1));
        this.pieces.draw(g, item.id, r, w / 2, h / 2, c, Math.min(2, window.devicePixelRatio || 1), { shadow: 0.45 });
      });
    });
    const icons = (cv: HTMLCanvasElement, name: string, size: number, alpha = 1) =>
      paintCanvas(cv, size, size, (g) => {
        g.globalAlpha = alpha;
        this.sp.fit(g, name, size);
      });
    this.seedCv.forEach((cv, k) => {
      const on = s.seeds.has(k);
      const old = host.eaten.includes(k);
      icons(cv, art.seedIcon(on || old), this.seedSize, on ? 1 : old ? 0.42 : 1);
      cv.classList.toggle('on', on);
    });
    const good = level.par === undefined || s.pieces <= level.par;
    icons(this.crown, art.crown(good), this.seedSize * 0.95);
    this.crown.hidden = level.par === undefined || !!host.wallet;
    this.count.textContent = String(s.pieces);
    this.count.classList.toggle('over', !good && !host.wallet);
    if (s.money !== null) this.money.textContent = String(s.money);
    this.homeCount.textContent = `${s.home} / ${level.queue.length}`;
    this.queueCv.forEach(({ box }, k) => {
      box.classList.toggle('home', k < s.home);
      box.classList.toggle('now', k === s.current);
    });
    this.fitQueue();
    // 못 누르는 버튼도 눌러 보면 흔들리게 disabled 대신 흐리게만
    for (const [a, can] of [['undo', s.canUndo], ['redo', s.canRedo], ['reset', s.canReset]] as const) this.buttons.get(a)!.classList.toggle('dim', !can);
    this.buttons.get('sound')!.classList.toggle('off', !s.sound);
  }
}

/** 짧은 CSS 애니메이션을 처음부터 다시 */
export function restart(e: HTMLElement | undefined, cls: string): void {
  if (!e) return;
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}
