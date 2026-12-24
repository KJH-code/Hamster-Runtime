/** 메뉴 쪽 입구: 화면 전환과 판 화면 연결 */
import { CHAPTERS, LEVELS, chapterOf } from '../data/chapters';
import type { GameHost } from '../game/contract';
import type { Level } from '../core/level';
import { h } from './dom';
import { MODE_IDS, getMode, type ModeId } from './modes';
import { startNav, type Nav, type Route, type Screen } from './nav';
import { gameActive, openGame } from './play';
import { nextLevel } from './progress';
import { SAVE_KEY, getSave, markMet, recordClear, setSettings, updateSave } from './save';
import { codexScreen } from './screens/codex';
import { mapScreen, progressOf, returnToLevel } from './screens/map';
import { settingsScreen } from './screens/settings';
import { titleScreen } from './screens/title';
import { wardrobeScreen } from './screens/wardrobe';

const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 판에 나오는 햄스터·고양이를 도감에 */
export function metIn(level: Level): string[] {
  const keys = level.queue.map((q) => `ham:${(q as { kind?: string }).kind ?? 'normal'}:${q.color}`);
  if ((level as { cats?: unknown[] }).cats?.length) keys.push('cat');
  return keys;
}

function playScreen(nav: Nav, id: string): Screen {
  const level = LEVELS.get(id);
  if (!level) return mapScreen(nav, chapterOf(id));
  updateSave((d) => {
    d.last = id;
  });
  markMet(metIn(level));
  returnToLevel(id);

  const data = getSave();
  const ci = chapterOf(id);
  const next = nextLevel(progressOf(data), id);
  const el = h('main', {});
  let stub: HTMLElement | null = null;
  const host: GameHost = {
    subtitle: ci < 0 ? '' : `${ci + 1}장 · ${CHAPTERS[ci]!.name}`,
    look: data.look,
    settings: { ...data.settings, calm: data.settings.calm || reduced() },
    eaten: data.levels[id]?.seeds ?? [],
    next: next ? () => nav.replace({ s: 'play', id: next }) : null,
    exit: () => nav.back(),
    cleared: recordClear,
    settingsChanged: (s) => {
      // 기기의 "움직임 줄이기" 때문에 켜진 값은 저장하지 않는다
      setSettings(reduced() ? { sound: s.sound, preview: s.preview } : s);
    },
  };
  const handle = openGame(el, level, host, (focus) => (stub = focus));
  return {
    el,
    focus: () => stub,
    ownsKeys: gameActive,
    destroy: () => handle.destroy(),
  };
}

function modeScreen(nav: Nav, id: ModeId): Screen {
  const mode = getMode(id);
  if (!mode) return titleScreen(nav);
  const el = h('main', {});
  const cleanup = mode.open(el, () => nav.back());
  const focus = () => (el.dataset.want ? el.querySelector<HTMLElement>(`[data-k="${el.dataset.want}"]`) : null) ?? el.querySelector<HTMLElement>('.mode button:not(.icon):not(:disabled)');
  return { el, focus, ownsKeys: gameActive, destroy: () => cleanup?.() };
}

function build(route: Route, nav: Nav): Screen {
  switch (route.s) {
    case 'map':
      return mapScreen(nav, route.ch ?? 0);
    case 'wardrobe':
      return wardrobeScreen(nav);
    case 'codex':
      return codexScreen(nav);
    case 'settings':
      return settingsScreen(nav);
    case 'play':
      return playScreen(nav, route.id);
    case 'mode':
      return modeScreen(nav, route.id);
    default:
      return titleScreen(nav);
  }
}

export function startShell(root: HTMLElement): void {
  const linked = MODE_IDS.find((id) => {
    const prefix = getMode(id)?.hash;
    return prefix && location.hash.startsWith(prefix);
  });
  const nav = startNav(root, linked ? { s: 'mode', id: linked } : { s: 'title' }, build, () => getSave().settings.calm || reduced());
  // 다른 탭에서 바뀌면 메뉴를 다시 그린다
  window.addEventListener('storage', (e) => {
    if (e.key === SAVE_KEY) nav.refresh();
  });
}
