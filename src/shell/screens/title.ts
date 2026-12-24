import { CHAPTERS, LEVELS, chapterOf } from '../../data/chapters';
import { bigHam, paintRoom, titlePic } from '../art';
import { seedChip } from '../common';
import { button, h } from '../dom';
import { MODE_IDS, getMode } from '../modes';
import type { Nav, Screen } from '../nav';
import { continueLevel } from '../progress';
import { getSave, wallet } from '../save';
import { progressOf } from './map';

export function titleScreen(nav: Nav): Screen {
  const data = getSave();
  const next = continueLevel(progressOf(data), data.last);
  const started = Object.keys(data.levels).length > 0 || data.last !== null;
  const start = button(
    'btn primary start',
    'start',
    () => nav.go({ s: 'map', ch: next ? chapterOf(next) : 0 }),
    h('b', {}, started ? '이어하기' : '시작'),
    next ? h('small', {}, `${next}  ${LEVELS.get(next)!.name}`) : h('small', {}, `${CHAPTERS[0]!.name}부터`),
  );

  const tile = (key: string, label: string, onClick: () => void) =>
    button(`btn tile t-${key}`, key, onClick, h('i', { class: `ic ic-${key}` }), h('span', {}, label));
  const modes = MODE_IDS.flatMap((id) => {
    const mode = getMode(id);
    return mode ? [tile(id, mode.title, () => nav.go({ s: 'mode', id }))] : [];
  });

  const settings = button('btn icon', 'settings', () => nav.go({ s: 'settings' }), h('i', { class: 'ic ic-settings' }));
  settings.setAttribute('aria-label', '설정');

  const el = h(
    'main',
    {},
    h('div', { class: 'corner' }, seedChip(wallet(data)), settings),
    h(
      'div',
      { class: 'title-grid' },
      titlePic(),
      h('div', { class: 'mascot' }, bigHam('big-ham')),
      h(
        'nav',
        { class: 'menu' },
        start,
        h('div', { class: 'tiles' }, ...modes, tile('wardrobe', '옷장', () => nav.go({ s: 'wardrobe' })), tile('codex', '도감', () => nav.go({ s: 'codex' }))),
      ),
    ),
  );
  paintRoom(el, data.look.room);
  return { el, focus: () => start };
}
