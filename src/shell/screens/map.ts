import { CHAPTERS, LEVELS, chapterOf } from '../../data/chapters';
import { crownPic, paintRoom, seedPic } from '../art';
import { header, seedChip } from '../common';
import { button, h } from '../dom';
import { moveFocus, type Arrow, type Nav, type Screen } from '../nav';
import { CHAPTER_NEED, chapterOpen, clearedIn, continueLevel, levelOpen, type Progress } from '../progress';
import { getSave, wallet, type SaveData } from '../save';

export function progressOf(data: SaveData): Progress {
  return { chapters: CHAPTERS, has: (id) => LEVELS.has(id), cleared: (id) => data.levels[id]?.cleared === true };
}

/** 판에서 돌아올 때 그 장, 그 팻말로 */
let returnTo: string | null = null;
export function returnToLevel(id: string): void {
  returnTo = id;
}

export function mapScreen(nav: Nav, start: number): Screen {
  const data = getSave();
  const p = progressOf(data);
  const focusLevel = returnTo ?? continueLevel(p, data.last);
  let ci = returnTo ? chapterOf(returnTo) : start;
  returnTo = null;
  if (ci < 0 || ci >= CHAPTERS.length) ci = 0;
  nav.note({ s: 'map', ch: ci });

  const el = h('main', {});
  const body = h('div', { class: 'map-body' });

  const page = (to: number, dir: number): boolean => {
    if (to < 0 || to >= CHAPTERS.length) return false;
    ci = to;
    nav.note({ s: 'map', ch: ci });
    draw();
    if (dir && !el.classList.contains('calm')) {
      body.animate([{ opacity: 0.2, transform: `translateX(${dir * 60}px)` }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
    return true;
  };

  function sign(id: string): HTMLElement {
    const level = LEVELS.get(id);
    const rec = data.levels[id];
    const open = levelOpen(p, id);
    const state = !level ? 'soon' : rec?.cleared ? 'done' : open ? 'open' : 'locked';
    const b = button(
      `sign ${state}`,
      `lv-${id}`,
      () => {
        if (open) nav.go({ s: 'play', id });
        else if (!el.classList.contains('calm')) {
          b.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '0' }], { duration: 180 });
        }
      },
      h('span', { class: 'num' }, id),
      h('span', { class: 'name' }, level ? level.name : '준비 중'),
      state === 'locked'
        ? h('i', { class: 'lock' })
        : level
          ? h('span', { class: 'seeds' }, ...[0, 1, 2].map((i) => seedPic(rec?.seeds.includes(i) === true)))
          : null,
      rec?.crown ? crownPic(true) : null,
    );
    if (!open) b.setAttribute('aria-disabled', 'true');
    const extra = [state === 'locked' ? '잠김' : '', rec?.cleared ? '클리어' : '', rec ? `씨앗 ${rec.seeds.length}개` : '', rec?.crown ? '왕관' : ''];
    b.setAttribute('aria-label', [id, level?.name ?? '준비 중', ...extra].filter(Boolean).join(', '));
    return b;
  }

  function arrowButton(dir: -1 | 1): HTMLElement {
    const key = dir < 0 ? 'prev' : 'next-ch';
    const b = button(`btn icon pager ${key}`, key, () => {
      page(ci + dir, dir);
      (el.querySelector<HTMLElement>(`[data-k="${key}"]:not(:disabled)`) ?? el.querySelector<HTMLElement>('.sign'))?.focus();
    }, h('i', { class: `ic ${dir < 0 ? 'ic-back' : 'ic-next'}` }));
    b.disabled = ci + dir < 0 || ci + dir >= CHAPTERS.length;
    b.setAttribute('aria-label', dir < 0 ? '앞 장' : '다음 장');
    return b;
  }

  function draw(): void {
    const c = CHAPTERS[ci]!;
    const locked = !chapterOpen(p, ci);
    el.style.setProperty('--tint', c.tint);
    paintRoom(el, c.room);
    el.classList.remove(...['den', 'night', 'garden', 'kitchen'].filter((r) => r !== c.room).map((r) => `room-${r}`));
    const gate = locked
      ? h(
          'div',
          { class: 'gate', 'aria-label': `${CHAPTERS[ci - 1]!.name}에서 ${CHAPTER_NEED}판을 깨면 열려요` },
          h('i', { class: 'lock' }),
          h('span', {}, `${ci}장`),
          ...Array.from({ length: CHAPTER_NEED }, (_, i) => h('i', { class: `pip ${i < clearedIn(p, ci - 1) ? 'on' : ''}` })),
        )
      : h('p', { class: 'blurb' }, c.blurb);
    const dots = h(
      'div',
      { class: 'dots', 'aria-hidden': 'true' },
      ...CHAPTERS.map((_, i) =>
        h('i', { class: `dot ${i === ci ? 'on' : ''} ${chapterOpen(p, i) ? '' : 'shut'}`, click: () => page(i, Math.sign(i - ci)) }),
      ),
    );
    body.replaceChildren(
      h('div', { class: 'chapter-head' }, h('small', {}, `${c.id}장`), h('h2', {}, c.name), gate),
      h('div', { class: 'shelf' }, arrowButton(-1), h('div', { class: 'signs' }, ...c.levels.map(sign)), arrowButton(1)),
      dots,
    );
  }

  draw();
  el.append(header(nav, '모험', seedChip(wallet(data))), body);
  el.classList.toggle('calm', data.settings.calm || matchMedia('(prefers-reduced-motion: reduce)').matches);

  // 옆으로 밀어 장 넘기기
  let down: { x: number; y: number } | null = null;
  let swiped = false;
  body.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    swiped = false;
  });
  body.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - down.y) * 1.5) {
      swiped = true;
      page(ci - Math.sign(dx), -Math.sign(dx));
    }
    down = null;
  });
  // 민 것이 팻말 누르기로 이어지지 않게
  body.addEventListener(
    'click',
    (e) => {
      if (swiped) e.stopPropagation();
      swiped = false;
    },
    true,
  );

  return {
    el,
    focus: () => el.querySelector<HTMLElement>(`[data-k="lv-${focusLevel}"]`) ?? el.querySelector<HTMLElement>('.sign'),
    arrow(dir: Arrow) {
      const cur = document.activeElement as HTMLElement | null;
      if ((dir !== 'left' && dir !== 'right') || !cur?.classList.contains('sign')) return false;
      const signs = Array.from(el.querySelectorAll<HTMLElement>('.sign'));
      const step = dir === 'left' ? -1 : 1;
      const box = cur.getBoundingClientRect();
      // 같은 줄에 팻말이 더 있으면 그리로, 줄 끝이면 옆 장으로
      const beside = signs.some((s) => {
        const b = s.getBoundingClientRect();
        return Math.abs(b.y - box.y) < box.height / 2 && (b.x - box.x) * step > 4;
      });
      if (beside) return moveFocus(el.querySelector<HTMLElement>('.signs')!, dir);
      const index = signs.indexOf(cur);
      const cols = signs.filter((s) => Math.abs(s.getBoundingClientRect().y - signs[0]!.getBoundingClientRect().y) < 10).length;
      if (page(ci + step, step)) {
        const row = Math.floor(index / cols);
        el.querySelectorAll<HTMLElement>('.sign')[row * cols + (step > 0 ? 0 : cols - 1)]?.focus();
      }
      return true;
    },
  };
}
