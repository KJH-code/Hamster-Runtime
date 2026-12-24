/** 레벨 만들기 화면 */
import type { GameHost } from '../../game/contract';
import { HAM_KINDS, type CatLook, type HamKind, type XY } from '../../core/contract';
import { srsCells, type Layout, type LevelMino } from '../../core/level';
import * as M from '../../core/maker';
import { decodeMade, encodeMade, madeFromHash, openMade } from '../../core/share2';
import { PART_TYPES } from '../../core/level';
import type { PartType } from '../../core/types';
import { MINOS } from '../../data/minos';
import { ham } from '../art';
import { button, h } from '../dom';
import type { Mode } from '../modes';
import { getSave, markMet, putMade, removeMade, type MadeLevel } from '../save';
import { catPicture, drawScene, partPic, PART_LABELS, piecePic, SCENE_TOP, sceneRows, sizeCanvas, withAtlas, type Overlay, type Scene } from './draw';
import { baseHost, copyButton, makeKit, topBar, type Kit } from './kit';

type Tool = 'block' | 'part' | 'cat' | 'seed' | 'goal' | 'queue' | 'tray' | 'size';
const TOOLS: [Tool, string][] = [
  ['block', '블록'],
  ['part', '부품'],
  ['cat', '고양이'],
  ['seed', '씨앗'],
  ['goal', '집'],
  ['queue', '햄스터'],
  ['tray', '트레이'],
  ['size', '크기'],
];
const LOOKS: [CatLook, string][] = [['left', '왼쪽 보기'], ['right', '오른쪽 보기'], ['both', '양쪽 보기']];
const KIND_NAMES: Record<HamKind, string> = { normal: '보통', tiny: '꼬맹이', big: '뚱이', brave: '용감이' };
const linkOf = (code: string): string => `${location.origin}${location.pathname}#m=${code}`;

/** 배치가 오지 않는 자리표시 화면에서 시험할 때 넣는 값 */
const trialLayout = (): Layout | undefined => (window as { __hrTrialLayout?: Layout }).__hrTrialLayout;

const sceneOf = (d: M.Draft): Scene => ({
  ...d,
  inlets: Object.fromEntries([...d.queue].reverse().map((q) => [q.inject, q.color === 'red' ? 0 : 1])),
});

function preview(d: M.Draft): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'thumb', 'aria-hidden': 'true' });
  const paint = () => {
    const s = 14;
    const ctx = sizeCanvas(canvas, d.w * s, sceneRows(d.h) * s);
    canvas.style.width = '';
    canvas.style.height = '';
    drawScene(ctx, sceneOf(d), s);
  };
  paint();
  withAtlas(paint);
  return canvas;
}

function open(kit: Kit, back: () => void): () => void {
  let cleanup: (() => void) | null = null;
  const leaveEditor = () => {
    cleanup?.();
    cleanup = null;
  };

  // ---------------- 목록 ----------------
  function list(focus?: string): void {
    leaveEditor();
    const made = [...getSave().made].sort((a, b) => b.at - a.at);
    const cards = made.map((m) => {
      let d: M.Draft | null = null;
      try {
        d = decodeMade(m.code);
      } catch {
        /* 깨진 것은 지우기만 */
      }
      const draft = d;
      const del = button('btn', `del-${m.id}`, () =>
        kit.confirm(
          [
            [`"${m.name}" 을 지울까요?`, '지울래요'],
            ['되돌릴 수 없어요', '정말 지우기'],
          ],
          () => {
            removeMade(m.id);
            list('new');
          },
        ), '지우기');
      const card = h('li', { class: 'made panel' });
      card.append(
        draft ? preview(draft) : h('span', { class: 'thumb' }),
        h('b', {}, m.name),
        h('small', {}, !draft ? '깨진 판' : draft.solution ? '공유할 수 있어요' : '아직 못 깼어요'),
        h(
          'div',
          { class: 'row' },
          draft ? button('btn primary', `edit-${m.id}`, () => editor(m, draft), '고치기') : null,
          draft?.solution ? button('btn', `play-${m.id}`, () => playShared(m.code, () => list(`play-${m.id}`)), '하기') : null,
          draft?.solution ? copyButton(`link-${m.id}`, '링크', () => linkOf(m.code), () => card) : null,
          del,
        ),
      );
      return card;
    });
    const fresh = button('made new', 'new', () => {
      const n = 1 + Math.max(0, ...getSave().made.map((m) => Number(/\d+$/.exec(m.name)?.[0] ?? 0)));
      editor({ id: `m${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, name: `판 ${n}`, code: '', at: Date.now() }, M.emptyDraft());
    }, h('i', { class: 'plus' }), h('b', {}, '새로 만들기'));
    kit.show('maker-list', [topBar('레벨 만들기', back), h('ul', { class: 'mades' }, h('li', { class: 'slot' }, fresh), ...cards)], { focus: focus ?? 'new', redraw: () => list() });
  }

  // ---------------- 받은 판 ----------------
  function playShared(code: string, done: () => void): void {
    let level: ReturnType<typeof openMade>;
    try {
      level = openMade(code);
    } catch (e) {
      kit.show('busy', [h('div', { class: 'card' }, h('h2', {}, (e as Error).message), button('btn primary', 'ok', done, '확인'))], { focus: 'ok', escape: done });
      return;
    }
    markMet([...level.queue.map((q) => `ham:${q.kind ?? 'normal'}:${q.color}`), ...(level.cats?.length ? ['cat'] : [])]);
    const host: GameHost = { ...baseHost(), subtitle: '친구가 만든 판', eaten: [], next: null, exit: done, cleared: () => {} };
    kit.play(level, host, done);
  }

  // ---------------- 편집 ----------------
  function editor(made: MadeLevel, start: M.Draft): void {
    let d = start;
    let tool: Tool = 'block';
    let brush = { mino: 'I-tube', r: 0, part: 'tramp' as PartType, look: 'left' as CatLook, color: 'red' as 'red' | 'blue', ham: 0 };
    let cursor: XY = { x: Math.floor(d.w / 2) - 1, y: d.h - 2 };
    let hover = false;
    let note: { text: string; bad: XY[] } | null = null;

    const canvas = h('canvas', { class: 'stage-canvas', tabindex: '0', 'data-k': 'board', 'data-own-esc': true, role: 'application', 'aria-label': '판. 방향키로 옮기고 Space 로 놓기, X 돌리기, Delete 지우기, Tab 도구 바꾸기' });
    const wrap = h('div', { class: 'stage-wrap' }, canvas);
    const status = h('p', { class: 'status', role: 'status' });
    const tabs = h('div', { class: 'tooltabs', role: 'tablist' });
    const options = h('div', { class: 'options' });
    const acts = h('div', { class: 'acts' });
    const head = h('div', { class: 'head' });
    let cell = 24;

    const commit = (e: M.Edit): boolean => {
      if (!e.ok) {
        note = { text: e.reason, bad: e.cells };
        refresh();
        return false;
      }
      d = e.draft;
      note = null;
      made = { ...made, code: encodeMade(d), at: Date.now() };
      putMade(made);
      refresh();
      return true;
    };

    /** 커서를 가운데로 하는 붓 블록 자리 */
    const ghost = (): LevelMino => {
      const cells = srsCells(brush.mino, brush.r);
      const xs = cells.map((c) => c.x);
      const ys = cells.map((c) => c.y);
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const x = Math.max(0, Math.min(cursor.x - Math.floor((r - l) / 2), d.w - 1 - (r - l))) - l;
      const y = Math.max(0, Math.min(cursor.y - Math.floor((b - t) / 2), d.h - 1 - (b - t))) - t;
      return { id: brush.mino, r: brush.r, x, y };
    };
    const minoAt = (p: XY) => d.minos.some((m) => M.minoCells(m).some((c) => c.x === p.x && c.y === p.y));
    const house = () => Math.floor(cursor.x / 2);

    function paint(): void {
      const s = cell;
      const ctx = sizeCanvas(canvas, d.w * s, sceneRows(d.h) * s);
      const over: Overlay = { bad: note?.bad ?? [] };
      const focused = document.activeElement === canvas;
      if (focused || hover) over.cursor = cursor;
      if ((focused || hover) && tool === 'block' && cursor.y < d.h && !minoAt(cursor)) {
        const g = ghost();
        over.ghost = g;
        const tried = M.placeMino(d, g);
        if (!tried.ok && !note) over.bad = tried.cells;
      }
      drawScene(ctx, sceneOf(d), s, over);
    }
    function fit(): void {
      const box = wrap.getBoundingClientRect();
      if (!box.width || !box.height) return;
      cell = Math.max(10, Math.floor(Math.min(box.width / d.w, box.height / sceneRows(d.h))));
      paint();
    }

    /** Space·탭 */
    function apply(): void {
      if (tool === 'goal' || cursor.y >= d.h) {
        const bin = d.bins[house()];
        if (bin) commit(M.setGoal(d, house(), brush.color, bin[brush.color] + 1));
        return;
      }
      const { x, y } = cursor;
      if (tool === 'block') {
        // 이미 블록이 있는 칸은 고르기만 (돌리기·지우기 대상)
        if (minoAt(cursor)) return refresh();
        commit(M.placeMino(d, ghost()));
      } else if (tool === 'part') {
        if (d.parts.some((p) => p.x === x && p.y === y)) commit(M.rotateAt(d, x, y));
        else commit(M.placePart(d, x, y, brush.part));
      } else if (tool === 'cat') {
        if (d.cats.some((c) => c.y === y && (c.x === x || c.x + 1 === x))) commit(M.rotateAt(d, x, y));
        else commit(M.placeCat(d, Math.min(x, d.w - 2), y, brush.look));
      } else if (tool === 'seed') commit(M.toggleSeed(d, x, y));
    }
    function rotate(dir: 1 | -1): void {
      if (cursor.y >= d.h || tool === 'goal') {
        brush.color = brush.color === 'red' ? 'blue' : 'red';
        return refresh();
      }
      const { x, y } = cursor;
      const occupied = minoAt(cursor) || d.cats.some((c) => c.y === y && (c.x === x || c.x + 1 === x));
      if (occupied) commit(M.rotateAt(d, x, y));
      else {
        if (tool === 'block') brush.r = (brush.r + dir + 4) % 4;
        if (tool === 'cat') brush.look = LOOKS[(LOOKS.findIndex(([l]) => l === brush.look) + dir + 3) % 3]![0];
        note = null;
        refresh();
      }
    }
    function erase(): void {
      if (cursor.y >= d.h || tool === 'goal') {
        const bin = d.bins[house()];
        if (!bin) return;
        const color = bin[brush.color] > 0 ? brush.color : brush.color === 'red' ? 'blue' : 'red';
        if (bin[color] > 0) commit(M.setGoal(d, house(), color, bin[color] - 1));
        return;
      }
      commit(M.eraseAt(d, cursor.x, cursor.y));
    }

    const setTool = (t: Tool) => {
      tool = t;
      note = null;
      if (t === 'goal') cursor = { x: cursor.x - (cursor.x % 2), y: d.h };
      else if (cursor.y >= d.h) cursor = { x: cursor.x, y: d.h - 1 };
      refresh();
    };
    const pressed = (b: HTMLButtonElement, on: boolean, label: string) => {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', label);
      return b;
    };
    const choose = (key: string, on: boolean, label: string, act: () => void, ...children: (Node | string)[]) =>
      pressed(button(`opt ${on ? 'on' : ''}`, key, act, ...children), on, label);
    const set = (patch: Partial<typeof brush>) => () => {
      brush = { ...brush, ...patch };
      note = null;
      refresh();
    };

    /** 지금 도구의 고를 것들 (숫자·Q/E 로도) */
    function choices(): HTMLButtonElement[] {
      switch (tool) {
        case 'block':
          return MINOS.map((m) => choose(`o-${m.id}`, brush.mino === m.id, m.name, set({ mino: m.id }), piecePic(m.id, brush.mino === m.id ? brush.r : 0)));
        case 'part':
          return PART_TYPES.map((t) => choose(`o-${t}`, brush.part === t, PART_LABELS[t], set({ part: t }), partPic(t), h('small', {}, PART_LABELS[t])));
        case 'cat':
          return LOOKS.map(([look, label]) => choose(`o-${look}`, brush.look === look, label, set({ look }), catPicture(look), h('small', {}, label)));
        case 'goal':
          return (['red', 'blue'] as const).map((c) => choose(`o-${c}`, brush.color === c, c === 'red' ? '빨강 햄스터 집' : '파랑 햄스터 집', set({ color: c }), ham('normal', c === 'red' ? 0 : 1, null, 'mini')));
        case 'tray':
          return [
            ...MINOS.map((m) => choose(`t-${m.id}`, d.allowed.minos.includes(m.id), `트레이 ${m.name}`, () => commit(M.toggleAllowed(d, m.id)), piecePic(m.id))),
            ...PART_TYPES.map((t) => choose(`t-${t}`, d.allowed.parts.includes(t), `트레이 ${PART_LABELS[t]}`, () => commit(M.toggleAllowed(d, t)), partPic(t))),
          ];
        case 'size':
          return [
            ...M.WIDTHS.map((w) => choose(`w-${w}`, d.w === w, `가로 ${w}`, () => resize(w, d.h), `가로 ${w}`)),
            ...M.HEIGHTS.map((hh) => choose(`h-${hh}`, d.h === hh, `세로 ${hh}`, () => resize(d.w, hh), `세로 ${hh}`)),
          ];
        case 'queue':
          return d.queue.map((q, i) =>
            choose(
              `q-${i}`,
              brush.ham === i,
              `${i + 1}번 ${q.color === 'red' ? '빨강' : '파랑'} ${KIND_NAMES[q.kind ?? 'normal']} ${q.inject === 'left' ? '왼쪽' : '오른쪽'} 투입`,
              set({ ham: i }),
              h('span', { class: `turn ${q.inject}` }, ham(q.kind ?? 'normal', q.color === 'red' ? 0 : 1, null, 'mini')),
              h('small', {}, `${q.inject === 'left' ? '왼' : '오른'} ${KIND_NAMES[q.kind ?? 'normal']}`),
            ),
          );
        case 'seed':
          return [];
      }
    }
    function resize(w: number, hh: number): void {
      cursor = { x: Math.min(cursor.x, w - 1), y: Math.min(cursor.y, hh - 1) };
      if (commit(M.resize(d, w, hh))) fit();
    }

    function queueActs(): HTMLButtonElement[] {
      const i = Math.min(brush.ham, d.queue.length - 1);
      const q = d.queue[i]!;
      const put = (patch: Partial<typeof q>) => commit(M.setQueue(d, d.queue.map((x, k) => (k === i ? { ...x, ...patch } : x))));
      return [
        button('btn', 'q-color', () => put({ color: q.color === 'red' ? 'blue' : 'red' }), '색'),
        button('btn', 'q-side', () => put({ inject: q.inject === 'left' ? 'right' : 'left' }), '쪽'),
        button('btn', 'q-kind', () => put({ kind: HAM_KINDS[(HAM_KINDS.indexOf(q.kind ?? 'normal') + 1) % HAM_KINDS.length]! }), '종류'),
        button('btn', 'q-add', () => {
          if (commit(M.setQueue(d, [...d.queue, { ...q }]))) set({ ham: d.queue.length - 1 })();
        }, '더하기'),
        button('btn', 'q-del', () => {
          brush.ham = Math.max(0, i - 1);
          commit(M.setQueue(d, d.queue.filter((_, k) => k !== i)));
        }, '빼기'),
      ];
    }

    function refresh(): void {
      const held = (document.activeElement as HTMLElement | null)?.dataset?.k;
      tabs.replaceChildren(
        ...TOOLS.map(([t, label]) => {
          const b = button(`tooltab ${t === tool ? 'on' : ''}`, `tool-${t}`, () => setTool(t), label);
          b.setAttribute('role', 'tab');
          b.setAttribute('aria-selected', String(t === tool));
          return b;
        }),
      );
      options.className = `options o-${tool}`;
      options.replaceChildren(...choices());
      const boardTool = tool === 'block' || tool === 'part' || tool === 'cat' || tool === 'seed' || tool === 'goal';
      acts.replaceChildren(
        ...(tool === 'queue'
          ? queueActs()
          : boardTool
            ? [button('btn', 'put', apply, tool === 'goal' ? '더하기' : '놓기'), button('btn', 'rotate', () => rotate(1), '돌리기'), button('btn', 'erase', erase, tool === 'goal' ? '빼기' : '지우기')]
            : []),
      );
      const problem = M.problems(d)[0];
      status.textContent = note?.text ?? problem?.reason ?? (d.solution ? `완성! 블록·부품 ${d.solution.minos.length + d.solution.parts.length}개` : '직접 깨면 링크가 생겨요');
      status.classList.toggle('bad', !!note);
      head.replaceChildren(
        topBar(
          made.name,
          () => list(`edit-${made.id}`),
          d.solution ? copyButton('link', '링크 복사', () => linkOf(made.code), () => head) : null,
          button('btn primary', 'try', attempt, '해 보기'),
        ),
      );
      if (held) kit.root.querySelector<HTMLElement>(`[data-k="${held}"]`)?.focus();
      paint();
    }

    function attempt(): void {
      const problem = M.problems(d)[0];
      if (problem) {
        setTool(problem.where === 'board' ? 'block' : problem.where);
        note = { text: problem.reason, bad: [] };
        return refresh();
      }
      let message = '';
      const host: GameHost = {
        ...baseHost(),
        subtitle: '만드는 중 · 해 보기',
        eaten: [],
        next: null,
        exit: () => mount('try'),
        cleared: (r) => {
          const layout = r.layout ?? trialLayout();
          if (r.seeds.length < M.SEEDS) message = '씨앗까지 먹어야 공유할 수 있어요';
          else if (!layout) message = '배치를 받지 못했어요';
          else {
            const solved = M.solve(d, layout);
            if (!solved.ok) message = solved.reason;
            else {
              d = solved.draft;
              made = { ...made, code: encodeMade(d), at: Date.now() };
              putMade(made);
              message = '';
            }
          }
        },
        clearExtra: (card) => {
          if (message) card.append(h('p', { class: 'warn' }, message));
          else card.append(copyButton('link', '링크 복사', () => linkOf(made.code), () => card, 'btn primary'));
        },
      };
      leaveEditor();
      kit.play(M.toLevel(d, `made-${made.id}`, made.name), host, () => mount('try'));
    }

    // ---- 입력 ----
    const cellAt = (e: PointerEvent): XY | null => {
      const box = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - box.left) / cell);
      const y = Math.floor((e.clientY - box.top) / cell - SCENE_TOP);
      return x >= 0 && x < d.w && y >= 0 && y <= d.h ? { x, y: Math.min(y, d.h) } : null;
    };
    canvas.addEventListener('pointermove', (e) => {
      const at = cellAt(e);
      if (e.pointerType !== 'mouse' || !at || (hover && at.x === cursor.x && at.y === cursor.y)) return;
      cursor = at;
      hover = true;
      note = null;
      paint();
    });
    canvas.addEventListener('pointerleave', () => {
      hover = false;
      paint();
    });
    canvas.addEventListener('pointerup', (e) => {
      const at = cellAt(e);
      if (!at || e.button !== 0) return;
      cursor = at;
      note = null;
      // 다른 도구에서 집을 처음 누르면 고르기만 한다
      const enteringGoal = at.y >= d.h && tool !== 'goal';
      if (enteringGoal) setTool('goal');
      else if (at.y < d.h && tool === 'goal') setTool('block');
      cursor = at;
      canvas.focus({ preventScroll: true });
      // 놓을 곳이 없는 도구를 보고 있었으면 블록 도구로
      if (tool === 'queue' || tool === 'tray' || tool === 'size') setTool('block');
      else if (enteringGoal) refresh();
      else apply();
    });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      rotate(1);
    });
    canvas.addEventListener('focus', paint);
    canvas.addEventListener('blur', paint);
    canvas.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const move = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (move) {
        const step = cursor.y >= d.h && move[0] ? 2 : 1;
        cursor = {
          x: Math.max(0, Math.min(d.w - 1, cursor.x + move[0] * step)),
          y: Math.max(0, Math.min(d.h, cursor.y + move[1])),
        };
        note = null;
        if (cursor.y >= d.h && tool !== 'goal') setTool('goal');
        else if (cursor.y < d.h && tool === 'goal') setTool('block');
        else paint();
      } else if (key === ' ' || key === 'Enter') apply();
      else if (key === 'x') rotate(1);
      else if (key === 'z') rotate(-1);
      else if (key === 'Delete' || key === 'Backspace') erase();
      else if (key === 'Tab') {
        const i = TOOLS.findIndex(([t]) => t === tool);
        const usable = TOOLS.filter(([t]) => t !== 'queue' && t !== 'tray' && t !== 'size');
        const j = usable.findIndex(([t]) => t === tool);
        setTool(j < 0 ? TOOLS[i]![0] : usable[(j + (e.shiftKey ? usable.length - 1 : 1)) % usable.length]![0]);
      } else if (key === 'q' || key === 'e' || /^[1-9]$/.test(key)) {
        const list_ = choices();
        const now = list_.findIndex((b) => b.classList.contains('on'));
        const k = key === 'q' ? now - 1 : key === 'e' ? now + 1 : Number(key) - 1;
        list_[(k + list_.length) % list_.length]?.click();
      } else if (key === 'Escape') kit.root.querySelector<HTMLElement>(`[data-k="tool-${tool}"]`)?.focus();
      else return;
      e.preventDefault();
    });

    function mount(focus?: string): void {
      leaveEditor();
      kit.show('maker', [head, h('div', { class: 'maker-body' }, wrap, h('div', { class: 'maker-side panel' }, tabs, options, acts, status))], {
        escape: () => list(`edit-${made.id}`),
      });
      refresh();
      const observer = new ResizeObserver(fit);
      observer.observe(wrap);
      cleanup = () => observer.disconnect();
      withAtlas(paint);
      kit.root.querySelector<HTMLElement>(`[data-k="${focus ?? 'board'}"]`)?.focus();
    }
    mount();
  }

  // ---------------- 시작 ----------------
  if (location.hash.startsWith('#m=')) {
    const code = madeFromHash(location.hash) ?? '';
    // 주소는 한 번만 쓴다 (새로고침·뒤로 가기에 다시 열리지 않게)
    history.replaceState(history.state, '', location.pathname + location.search);
    playShared(code, () => list());
  } else list();
  return leaveEditor;
}

export const makerMode: Mode = {
  title: '레벨 만들기',
  hash: '#m=',
  open(root, back) {
    const kit = makeKit(root);
    const stop = open(kit, back);
    return () => {
      stop();
      kit.destroy();
    };
  },
};
