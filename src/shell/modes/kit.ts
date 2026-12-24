/** 세 모드가 같이 쓰는 화면 틀: 그리기·판 띄우기·확인창·Esc */
import type { GameHandle, GameHost } from '../../game/contract';
import type { Level } from '../../core/level';
import { paintRoom } from '../art';
import { button, h } from '../dom';
import { gameActive, openGame } from '../play';
import { SAVE_KEY, getSave, setSettings } from '../save';

type Child = Node | null;
const ROOM_CLASSES = ['room-den', 'room-night', 'room-garden', 'room-kitchen'];
const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const calm = (): boolean => getSave().settings.calm || reduced();

export function topBar(title: string, back: () => void, ...right: Child[]): HTMLElement {
  const b = button('btn icon', 'back', back, h('i', { class: 'ic ic-back' }));
  b.setAttribute('aria-label', '뒤로');
  return h('header', { class: 'bar' }, b, h('h1', {}, title), h('span', { class: 'spacer' }), ...right);
}

/** 판 화면에 넘길 공통 값 */
export function baseHost(): Pick<GameHost, 'look' | 'settings' | 'settingsChanged'> {
  const data = getSave();
  return {
    look: data.look,
    settings: { ...data.settings, calm: data.settings.calm || reduced() },
    settingsChanged: (s) => setSettings(reduced() ? { sound: s.sound, preview: s.preview } : s),
  };
}

/** 글을 복사한다. 막혀 있으면 골라 둔 글상자를 card 에 보여 준다 */
export function copyButton(key: string, label: string, text: () => string, box: () => HTMLElement, cls = 'btn'): HTMLButtonElement {
  const b: HTMLButtonElement = button(cls, key, () => {
    const value = text();
    const manual = () => {
      const area = h('textarea', { class: 'copybox', readonly: true, rows: '3', 'aria-label': label });
      area.value = value;
      box().querySelector('.copybox')?.remove();
      box().append(area);
      area.select();
    };
    if (!navigator.clipboard) return manual();
    navigator.clipboard.writeText(value).then(() => (b.textContent = '복사했어요'), manual);
  }, label);
  return b;
}

export interface Kit {
  root: HTMLElement;
  /** 화면을 통째로 바꾼다. escape 가 없으면 Esc 는 타이틀로 */
  show(cls: string, nodes: Child[], opts?: { focus?: string; escape?: () => void; redraw?: () => void }): void;
  play(level: Level, host: GameHost, escape: () => void): void;
  /** 두 번 묻는다 (설정의 "처음부터" 와 같은 모양) */
  confirm(steps: [title: string, yes: string][], done: () => void): void;
  /** 화면을 먼저 그린 뒤 work 를 돌린다. 그 사이 화면이 바뀌면 버린다 */
  busy<T>(title: string, work: () => T, done: (v: T) => void, escape: () => void): void;
  destroy(): void;
}

export function makeKit(root: HTMLElement): Kit {
  let game: GameHandle | null = null;
  let escape: (() => void) | null = null;
  let redraw: (() => void) | null = null;
  let turn = 0;
  let dialog: { el: HTMLElement; close: () => void } | null = null;

  function clear(): void {
    turn++;
    game?.destroy();
    game = null;
    dialog = null;
    redraw = null;
    root.classList.remove('screen-play');
  }
  const focusKey = (key: string | undefined): void => {
    if (key) root.querySelector<HTMLElement>(`[data-k="${key}"]`)?.focus();
  };

  const kit: Kit = {
    root,
    show(cls, nodes, opts = {}) {
      const held = (document.activeElement as HTMLElement | null)?.dataset?.k;
      clear();
      const data = getSave();
      root.classList.remove(...ROOM_CLASSES);
      paintRoom(root, data.look.room);
      root.classList.toggle('calm', calm());
      root.replaceChildren(h('div', { class: `mode ${cls}` }, ...nodes));
      escape = opts.escape ?? null;
      redraw = opts.redraw ?? null;
      // 처음 열릴 때는 아직 문서에 붙기 전이라 focus() 가 안 먹는다. 셸이 붙인 뒤 이 값을 보고 준다
      root.dataset.want = opts.focus ?? '';
      focusKey(opts.focus ?? held);
      if (!root.contains(document.activeElement)) root.querySelector<HTMLElement>('.mode button:not(:disabled)')?.focus();
    },
    play(level, host, back) {
      clear();
      escape = back;
      root.classList.add('screen-play');
      root.replaceChildren();
      game = openGame(root, level, host, (focus) => queueMicrotask(() => focus.focus()));
    },
    confirm(steps, done) {
      const from = document.activeElement as HTMLElement | null;
      const main = root.firstElementChild as HTMLElement;
      let step = 0;
      const veil = h('div', { class: 'veil' });
      const close = () => {
        veil.remove();
        main.inert = false;
        dialog = null;
        from?.focus();
      };
      const draw = () => {
        const [title, yes] = steps[step]!;
        veil.replaceChildren(
          h(
            'div',
            { class: 'card', role: 'alertdialog', 'aria-label': title },
            h('h2', {}, title),
            h('div', { class: 'pips' }, ...steps.map((_, i) => h('i', { class: `pip ${i <= step ? 'on' : ''}` }))),
            h(
              'div',
              { class: 'row' },
              button('btn primary', 'cancel', close, '아니요'),
              button('btn danger', `yes-${step}`, () => {
                if (++step < steps.length) return draw();
                close();
                done();
              }, yes),
            ),
          ),
        );
        veil.querySelector<HTMLElement>('button')!.focus();
      };
      main.inert = true;
      root.append(veil);
      dialog = { el: veil, close };
      draw();
    },
    busy(title, work, done, back) {
      kit.show('busy', [h('div', { class: 'card wait' }, h('i', { class: 'spinner' }), h('h2', {}, title), button('btn', 'cancel', back, '그만두기'))], { escape: back });
      const mine = turn;
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (mine !== turn) return;
          let value: ReturnType<typeof work>;
          try {
            value = work();
          } catch (e) {
            console.error(e);
            kit.show('busy', [h('div', { class: 'card' }, h('h2', {}, '판을 만들지 못했어요'), button('btn', 'cancel', back, '돌아가기'))], { escape: back });
            return;
          }
          done(value);
        }, 0),
      );
    },
    destroy() {
      clear();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('storage', onStorage);
    },
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || gameActive() || e.defaultPrevented) return;
    // 판 편집 캔버스는 Esc 를 스스로 쓴다 (도구로 돌아가기)
    if ((e.target as HTMLElement).closest?.('[data-own-esc]')) return;
    const act = dialog?.close ?? escape;
    if (!act) return;
    e.preventDefault();
    act();
  };
  const onStorage = (e: StorageEvent): void => {
    if (e.key === SAVE_KEY && !dialog) redraw?.();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('storage', onStorage);
  return kit;
}
