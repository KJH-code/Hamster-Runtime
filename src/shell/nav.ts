/** 화면 전환(브라우저 뒤로 가기 포함)과 방향키 포커스 이동 */
import type { ModeId } from './modes';

export type Route =
  | { s: 'title' }
  | { s: 'map'; ch?: number }
  | { s: 'wardrobe' }
  | { s: 'codex' }
  | { s: 'settings' }
  | { s: 'play'; id: string }
  | { s: 'mode'; id: ModeId };

export type Arrow = 'left' | 'right' | 'up' | 'down';

export interface Screen {
  el: HTMLElement;
  /** 처음 포커스. 없으면 첫 버튼 */
  focus?: () => HTMLElement | null;
  /** true 면 여기서 처리함 */
  arrow?: (dir: Arrow) => boolean;
  /** Esc. true 면 여기서 처리함 */
  escape?: () => boolean;
  /** 키를 화면이 통째로 가져간다 (판 화면) */
  ownsKeys?: () => boolean;
  destroy?: () => void;
}

export interface Nav {
  go(route: Route): void;
  replace(route: Route): void;
  back(): void;
  /** 지금 화면의 상태만 바꿔 적는다 (다시 그리지 않음) */
  note(route: Route): void;
}

interface State {
  hr: true;
  depth: number;
  route: Route;
  focus?: string;
}

export function startNav(root: HTMLElement, first: Route, build: (route: Route, nav: Nav) => Screen, calm: () => boolean): { refresh(): void } {
  let screen: Screen | null = null;
  const saved = history.state as State | null;
  let state: State = saved?.hr ? saved : { hr: true, depth: 0, route: first };

  function render(dir: 1 | -1 | 0, focusKey?: string): void {
    screen?.destroy?.();
    screen = build(state.route, nav);
    const el = screen.el;
    el.classList.add('screen', `screen-${state.route.s}`);
    root.replaceChildren(el);
    const byKey = focusKey ? el.querySelector<HTMLElement>(`[data-k="${focusKey}"]`) : null;
    (byKey ?? screen.focus?.() ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: false });
    if (dir !== 0 && !calm()) {
      el.animate(
        [
          { opacity: 0, transform: `translateX(${dir * 28}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 190, easing: 'ease-out' },
      );
    }
  }
  const focusedKey = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset?.k;

  const nav: Nav = {
    go(route) {
      history.replaceState({ ...state, focus: focusedKey() }, '');
      state = { hr: true, depth: state.depth + 1, route };
      history.pushState(state, '');
      render(1);
    },
    replace(route) {
      state = { hr: true, depth: state.depth, route };
      history.replaceState(state, '');
      render(1);
    },
    back() {
      if (state.depth > 0) history.back();
      else if (state.route.s !== 'title') {
        state = { hr: true, depth: 0, route: { s: 'title' } };
        history.replaceState(state, '');
        render(-1);
      }
    },
    note(route) {
      state = { ...state, route };
      history.replaceState(state, '');
    },
  };

  window.addEventListener('popstate', (e) => {
    const next = e.state as State | null;
    const from = state.depth;
    // 판에서 돌아올 때는 적어 둔 포커스보다 방금 한 판이 먼저
    const played = state.route.s === 'play';
    state = next?.hr ? next : { hr: true, depth: 0, route: { s: 'title' } };
    render(state.depth < from ? -1 : 1, played ? undefined : state.focus);
  });

  window.addEventListener('keydown', (e) => {
    document.documentElement.dataset.input = 'key';
    if (!screen || screen.ownsKeys?.() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const dir = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const)[e.key as 'ArrowLeft'];
    if (dir) {
      e.preventDefault();
      if (!screen.arrow?.(dir)) moveFocus(screen.el, dir);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (!screen.escape?.()) nav.back();
    }
  });
  window.addEventListener('pointerdown', () => (document.documentElement.dataset.input = 'pointer'), true);

  history.replaceState(state, '');
  render(0, state.focus);
  return { refresh: () => !screen?.ownsKeys?.() && state.route.s !== 'play' && state.route.s !== 'mode' && render(0, focusedKey()) };
}

const focusables = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]')).filter((el) => el.getClientRects().length > 0 && !el.closest('[inert]'));

/** 지금 포커스에서 그 방향으로 가장 가까운 것. 없으면 false */
export function moveFocus(root: HTMLElement, dir: Arrow): boolean {
  const all = focusables(root);
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !all.includes(cur)) {
    all[0]?.focus();
    return !!all[0];
  }
  const a = cur.getBoundingClientRect();
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const el of all) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const dx = b.x + b.width / 2 - (a.x + a.width / 2);
    const dy = b.y + b.height / 2 - (a.y + a.height / 2);
    const main = (horizontal ? dx : dy) * sign;
    if (main <= 4) continue;
    // 좌우로 갈 때 지금 것과 가로로 겹치는 것(바로 아랫줄)은 옆에 있는 것이 아니다
    if (horizontal && (sign > 0 ? b.left < a.right - 4 : b.right > a.left + 4)) continue;
    // 옆으로 어긋난 틈 (겹치면 0)
    const gap = horizontal
      ? Math.max(0, b.top - a.bottom, a.top - b.bottom)
      : Math.max(0, b.left - a.right, a.left - b.right);
    const s = main + gap * 3 + Math.abs(horizontal ? dy : dx) * 0.3;
    if (s < score) {
      score = s;
      best = el;
    }
  }
  best?.focus();
  best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return !!best;
}
