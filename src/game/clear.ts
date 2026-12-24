/** 클리어 카드. 씨앗이 하나씩 꽂히고 왕관이 얹힌다 */
import { art } from '../art/names';
import type { ClearReport, GameHost } from './contract';
import { btn, canvas, el, icon, paintCanvas } from './dom';
import type { Sprites } from './sprites';

export interface CardActs {
  again: () => void;
  close: () => void;
  seed: (n: number) => void;
  crown: () => void;
}
export interface Card {
  el: HTMLElement;
  /** Enter 로 할 일 */
  go: () => void;
  move: (d: 1 | -1) => void;
  destroy: () => void;
}

const time = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function clearCard(r: ClearReport, par: number | undefined, host: GameHost, sp: Sprites, acts: CardActs): Card {
  const pic = (name: string, size: number) => {
    const cv = canvas('');
    const q = sp.size(name) ?? { w: 80, h: 90, ox: 0, oy: 0 };
    const k = (size * 0.98) / Math.max(q.w, q.h);
    paintCanvas(cv, size, size, (g) => sp.draw(g, name, (size - q.w * k) / 2 + q.ox * k, (size - q.h * k) / 2 + q.oy * k, 128 * k));
    return cv;
  };
  const low = window.innerHeight < 500;
  const seeds = [0, 1, 2].map((k) => el('span', 'g-slot', pic(art.seedIcon(r.seeds.includes(k)), low ? 40 : 58)));
  const crown = el('span', `g-slot g-hat ${r.crown ? '' : 'none'}`, pic(art.crown(r.crown), low ? 46 : 68));
  const timers: number[] = [];
  const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
  let at = 90;
  let n = 0;
  seeds.forEach((s, k) => {
    if (!r.seeds.includes(k)) return s.classList.add('in');
    const nth = n++;
    later(at, () => {
      s.classList.add('in');
      acts.seed(nth);
    });
    at += 130;
  });
  later(at + 40, () => {
    crown.classList.add('in');
    if (r.crown) acts.crown();
  });
  const main = host.next ? btn('g-big-btn main', '다음', host.next, '다음', icon('next')) : btn('g-big-btn main', '나가기', host.exit, icon('back'), '나가기');
  const row = el('div', 'g-card-row', btn('g-big-btn', '다시', acts.again, icon('reset')), host.next && btn('g-big-btn', '나가기', host.exit, icon('back')), btn('g-big-btn', '판 보기', acts.close, icon('eye')), main);
  const card = el(
    'div',
    'g-card',
    el('div', 'g-prizes', el('div', 'g-seed-row', ...seeds), !host.wallet && par !== undefined && crown),
    el('div', 'g-stats', el('span', '', el('small', '', '놓은 것'), el('b', r.crown ? 'good' : '', String(r.pieces)), par !== undefined && !host.wallet && el('small', '', `/ ${par}`)), el('span', '', el('small', '', '시간'), el('b', '', time(r.ms)))),
    row,
  );
  const veil = el('div', 'g-veil', card);
  host.clearExtra?.(card, r);
  const buttons = () => Array.from(card.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  return {
    el: veil,
    go: () => {
      const f = document.activeElement;
      ((f instanceof HTMLButtonElement && card.contains(f) ? f : null) ?? main).click();
    },
    move: (d) => {
      const all = buttons();
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(Math.max(0, i) + d + all.length) % all.length]?.focus();
    },
    destroy: () => {
      timers.forEach((t) => clearTimeout(t));
      veil.remove();
    },
  };
}
export const focusMain = (c: Card): void => c.el.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
