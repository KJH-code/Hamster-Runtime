/**
 * 판 화면 열기. src/game 이 있으면 mountGame, 아직 없으면 자리표시 화면.
 * 다른 모드도 openGame 으로 판을 띄우면 된다.
 */
import type { GameHandle, GameHost, MountGame } from '../game/contract';
import type { Level } from '../core/level';
import { button, h } from './dom';
import { crownPic, seedPic } from './art';

const game = import.meta.glob<{ mountGame: MountGame }>('../game/index.ts');

let running = 0;
/** 진짜 판 화면이 떠 있는가. 떠 있으면 방향키·Esc 는 판의 것 */
export const gameActive = (): boolean => running > 0;

export function openGame(root: HTMLElement, level: Level, host: GameHost, onPlaceholder?: (focus: HTMLElement) => void): GameHandle {
  let handle: GameHandle | null = null;
  let dead = false;
  const failed = (e: unknown) => {
    console.error(e);
    if (!dead) root.replaceChildren(h('div', { class: 'stub card' }, h('h2', {}, '판을 열지 못했어요'), button('btn', 'exit', host.exit, '돌아가기')));
  };
  const load = game['../game/index.ts'];
  if (load) {
    running++;
    load().then((m) => {
      if (!dead) handle = m.mountGame(root, level, host);
    }).catch(failed);
  } else {
    const focus = placeholder(root, level, host);
    onPlaceholder?.(focus);
  }
  return {
    destroy() {
      if (dead) return;
      dead = true;
      if (load) running--;
      handle?.destroy();
    },
  };
}

function placeholder(root: HTMLElement, level: Level, host: GameHost): HTMLElement {
  const started = performance.now();
  const card = h('div', { class: 'stub card' });
  const clear = button('btn primary', 'clear', () => {
    const par = (level as { par?: number }).par ?? 0;
    const report = { levelId: level.id, seeds: [0, 1, 2], pieces: par, crown: true, ms: Math.round(performance.now() - started), hinted: false };
    host.cleared(report);
    const next = host.next
      ? button('btn primary', 'next', host.next, '다음')
      : null;
    const done = [h('h2', {}, '클리어!'), h('div', { class: 'seeds big' }, seedPic(true), seedPic(true), seedPic(true), crownPic(true)), h('div', { class: 'row' }, button('btn', 'exit', host.exit, '지도'), next)];
    card.replaceChildren(...done);
    host.clearExtra?.(card, report);
    (next ?? card.querySelector('button'))?.focus();
  }, '클리어 처리');
  card.append(
    h('small', {}, host.subtitle),
    h('h2', {}, level.name),
    h('div', { class: 'seeds big' }, ...[0, 1, 2].map((i) => seedPic(host.eaten.includes(i)))),
    h('div', { class: 'row' }, button('btn', 'exit', host.exit, '지도'), clear),
  );
  root.replaceChildren(card);
  return clear;
}
