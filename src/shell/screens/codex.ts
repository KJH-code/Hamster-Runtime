import { HAM_KINDS, type HamKind } from '../../core/contract';
import { catPic, ham, paintRoom } from '../art';
import { header } from '../common';
import { h } from '../dom';
import type { Nav, Screen } from '../nav';
import { getSave } from '../save';

const ENTRIES: Record<HamKind, [name: string, line: string]> = {
  normal: ['보통', '튜브를 따라 집까지 달려요'],
  tiny: ['꼬맹이', '가벼워서 센서를 못 눌러요'],
  big: ['뚱이', '마개를 뚫고 지나가요'],
  brave: ['용감이', '고양이를 쫓아내요'],
};

export function codexScreen(nav: Nav): Screen {
  const data = getSave();
  const met = new Set(data.met);
  const cards = HAM_KINDS.map((kind) => {
    const colors = ([0, 1] as const).map((c) => met.has(`ham:${kind}:${c === 0 ? 'red' : 'blue'}`));
    const known = colors.some(Boolean);
    const [name, line] = ENTRIES[kind];
    return h(
      'article',
      { class: `entry k-${kind} ${known ? '' : 'unknown'}`, tabindex: '0', 'data-k': kind, 'aria-label': known ? `${name}. ${line}` : '아직 못 만난 햄스터' },
      h('div', { class: 'pair' }, ...colors.map((seen, c) => h('span', { class: `who ${seen ? '' : 'shadow'}` }, ham(kind, c as 0 | 1, null, 'face')))),
      h('h2', {}, known ? name : '?'),
      known ? h('p', {}, line) : null,
    );
  });
  const cat = met.has('cat');
  cards.push(
    h(
      'article',
      { class: `entry cat ${cat ? '' : 'unknown'}`, tabindex: '0', 'data-k': 'cat', 'aria-label': cat ? '고양이' : '아직 못 만난 친구' },
      h('div', { class: 'pair' }, h('span', { class: `who ${cat ? '' : 'shadow'}` }, catPic('cat-pic'))),
      h('h2', {}, cat ? '고양이' : '?'),
      cat ? h('p', {}, '보는 앞은 못 지나가요. 튜브 속은 안전') : null,
    ),
  );
  const found = cards.length - cards.filter((c) => c.classList.contains('unknown')).length;
  const el = h('main', {}, header(nav, '도감', h('span', { class: 'chip' }, h('b', {}, `${found} / ${cards.length}`))), h('div', { class: 'codex' }, ...cards));
  paintRoom(el, data.look.room);
  return { el, focus: () => cards[0]! };
}
