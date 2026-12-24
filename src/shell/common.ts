import { button, h } from './dom';
import { seedPic } from './art';
import type { Nav } from './nav';

export function seedChip(n: number): HTMLElement {
  return h('span', { class: 'chip seed-chip', 'aria-label': `씨앗 ${n}개` }, seedPic(true), h('b', {}, String(n)));
}

export function header(nav: Nav, title: string, ...right: (Node | null)[]): HTMLElement {
  const back = button('btn icon', 'back', () => nav.back(), h('i', { class: 'ic ic-back' }));
  back.setAttribute('aria-label', '뒤로');
  return h('header', { class: 'bar' }, back, h('h1', {}, title), h('span', { class: 'spacer' }), ...right);
}
