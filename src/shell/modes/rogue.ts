/** 끝없는 굴 화면 */
import type { GameHost } from '../../game/contract';
import { kstDate } from '../../core/daily';
import * as R from '../../core/rogue2';
import { ham } from '../art';
import { button, h } from '../dom';
import type { Mode } from '../modes';
import { addSeeds, getSave, markMet, updateMode } from '../save';
import { partPic, PART_LABELS, piecePic } from './draw';
import { baseHost, makeKit, topBar, type Kit } from './kit';

const floors = new Map<string, R.Floor>();
const floorKey = (s: R.RunState): string => `${s.seed}|${s.floor}|${s.minos}|${s.parts}|${s.relics}|${s.wallet}`;
const load = (): R.RogueSave => R.parseRogue(getSave().modes['rogue']);

/**
 * 저장소의 최신 런에 변화를 한 번 적용한다. 다른 탭에서 이미 넘어갔으면 아무것도 하지 않는다.
 * 런이 끝나는 순간 씨앗을 한 번 준다.
 */
function advance(from: R.RunState, change: (s: R.RunState) => R.RunState): void {
  let reward = 0;
  updateMode('rogue', (prev) => {
    const data = R.parseRogue(prev);
    const run = data.run;
    if (!run || run.seed !== from.seed || run.floor !== from.floor || run.phase !== from.phase) return data;
    const next = change(run);
    reward = next.phase === 'over' && run.phase !== 'over' ? R.seedReward(next) : 0;
    return { run: next, best: Math.max(data.best, next.cleared) };
  });
  if (reward) addSeeds(reward);
}

function begin(seed: string): void {
  floors.clear();
  updateMode('rogue', (prev) => ({ ...R.parseRogue(prev), run: R.newRun(seed) }));
}
const freshSeed = (): string => `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const lives = (n: number): HTMLElement =>
  h('span', { class: 'lives', 'aria-label': `목숨 ${n}` }, ...Array.from({ length: Math.min(n, 6) }, () => ham('normal', 0, null, 'life')), n > 6 ? h('b', {}, `+${n - 6}`) : null);
const coins = (n: number): HTMLElement => h('span', { class: 'chip coins', 'aria-label': `지갑 ${n}원` }, h('i', { class: 'coin' }), h('b', {}, String(n)));

function deck(run: R.RunState): HTMLElement {
  const item = (pic: HTMLElement, label: string) => {
    const el = h('span', { class: 'held', title: label, 'aria-label': label }, pic);
    return el;
  };
  return h(
    'div',
    { class: 'deck panel' },
    h('div', { class: 'owned' }, ...run.minos.map((id) => item(piecePic(id), id)), ...run.parts.map((t) => item(partPic(t), PART_LABELS[t]))),
    run.relics.length
      ? h('ul', { class: 'relics' }, ...run.relics.map((id) => h('li', {}, h('b', {}, R.relic(id)!.name), h('small', {}, R.relic(id)!.desc))))
      : null,
  );
}

const SVG = 'http://www.w3.org/2000/svg';
/** 방 가운데를 차례로 잇는 구불구불한 통로. 좌표는 0~100 으로 늘여 그린다 */
function tunnel(rooms: number[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const at = (i: number): [number, number] => [rooms[i]! % 2 ? 33 : 67, (i + 0.5) * 20];
  const d = rooms.map((_, i) => {
    const [x, y] = at(i);
    if (!i) return `M${x} 0 L${x} ${y}`;
    const [px, py] = at(i - 1);
    return `C${px} ${(py + y) / 2} ${x} ${(py + y) / 2} ${x} ${y}`;
  });
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d.join(' '));
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return svg;
}

/** 굴 단면: 지나온 방 둘, 지금 방, 아직 어두운 방 둘 */
function burrow(run: R.RunState): HTMLElement {
  const floorsShown: number[] = [];
  for (let f = Math.max(1, run.floor - 2); f <= run.floor + 2; f++) floorsShown.push(f);
  const rooms = floorsShown.map((f) => {
    const state = f < run.floor ? 'past' : f === run.floor ? 'here' : 'dark';
    return h(
      'li',
      { class: `room-cell ${state} ${f % 2 ? 'odd' : 'even'}`, 'aria-current': state === 'here' ? 'step' : undefined },
      h('i', { class: 'cave' }, state === 'here' ? ham('normal', 0, getSave().look.hat, 'digger') : null),
      h('b', {}, `${f}층`),
    );
  });
  const list = h('ol', { class: 'burrow', 'aria-label': `지금 ${run.floor}층` }, ...rooms);
  list.prepend(tunnel(floorsShown));
  return list;
}

function open(kit: Kit, back: () => void): void {
  function hub(focus?: string): void {
    const { run, best } = load();
    if (!run) return title(best);
    if (run.phase === 'over') return over(run, best);
    if (run.phase === 'reward') return reward(run);
    floor(run, focus);
  }

  const startButtons = () => [
    button('btn primary', 'new', () => {
      begin(freshSeed());
      hub('go');
    }, '새 굴 파기'),
    button('btn', 'weekly', () => {
      begin(R.weeklySeed(kstDate(Date.now())));
      hub('go');
    }, '이번 주 굴'),
  ];

  function title(best: number): void {
    kit.show(
      'rogue',
      [
        topBar('끝없는 굴', back),
        h('div', { class: 'body' }, h('div', { class: 'card' }, h('i', { class: 'hole' }, ham('normal', 0, getSave().look.hat, 'digger')), best ? h('p', {}, `최고 ${best}층`) : null, h('div', { class: 'row' }, ...startButtons()))),
      ],
      { focus: 'new', redraw: () => hub() },
    );
  }

  function floor(run: R.RunState, focus?: string): void {
    const actions = h(
      'div',
      { class: 'actions' },
      button('btn primary big', 'go', () => enter(run), `${run.floor}층 내려가기`),
      h(
        'div',
        { class: 'row' },
        button('btn', 'skip', () =>
          kit.confirm(
            [
              ['이 층을 건너뛸까요?', '건너뛸래요'],
              [run.lives === 1 ? '마지막 목숨이에요. 굴이 끝나요' : '목숨이 하나 줄어요', '건너뛰기'],
            ],
            () => {
              advance(run, R.skipFloor);
              hub('go');
            },
          ), '건너뛰기'),
        button('btn', 'quit', () =>
          kit.confirm(
            [
              ['여기서 그만둘까요?', '그만둘래요'],
              ['이 굴은 다시 이어 팔 수 없어요', '그만두기'],
            ],
            () => {
              advance(run, R.quitRun);
              hub('new');
            },
          ), '그만두기'),
      ),
    );
    kit.show(
      'rogue',
      [
        topBar('끝없는 굴', back, lives(run.lives), coins(run.wallet)),
        h('div', { class: 'rogue-floor' }, burrow(run), h('div', { class: 'side' }, actions, deck(run))),
      ],
      { focus: focus ?? 'go', redraw: () => hub() },
    );
  }

  function enter(run: R.RunState): void {
    const key = floorKey(run);
    const go = (f: R.Floor) => {
      floors.set(key, f);
      play(run, f);
    };
    const made = floors.get(key);
    if (made) return go(made);
    kit.busy('굴을 파는 중', () => R.floorLevel(run), go, () => hub('go'));
  }

  function play(run: R.RunState, f: R.Floor): void {
    const { level, money } = f;
    markMet([...level.queue.map((q) => `ham:${q.kind ?? 'normal'}:${q.color}`), ...(level.cats?.length ? ['cat'] : [])]);
    const price = R.priceOf(run);
    /** 이 층을 깨고 저장한 런. 다시 깨서 돈이 더 남으면 지갑만 고친다 */
    let done: R.RunState | null = null;
    const host: GameHost = {
      ...baseHost(),
      subtitle: `끝없는 굴 · ${run.floor}층`,
      eaten: [],
      next: () => hub(),
      exit: () => hub('go'),
      wallet: { money, prices: price },
      cleared: (r) => {
        // 배치가 오지 않으면(자리표시 화면) 참조 풀이 값으로 친다
        const spent = R.layoutPrice(r.layout ?? level.solution!, price);
        const next = R.clearFloor(run, money, spent, r.seeds.length);
        if (done && next.wallet <= done.wallet) return;
        advance(done ?? run, (s) => (done ? { ...s, wallet: next.wallet } : next));
        done = next;
      },
      clearExtra: (card) => card.append(coins(done?.wallet ?? run.wallet)),
    };
    kit.play(level, host, () => hub('go'));
  }

  function reward(run: R.RunState): void {
    const cards = run.offer.map((o, i) => {
      const [kind, name, pic, desc] =
        o.kind === 'mino'
          ? ['블록', '', piecePic(o.id, 0, 'prize'), '']
          : o.kind === 'part'
            ? ['부품', PART_LABELS[o.type], partPic(o.type, 'prize'), '']
            : ['유물', R.relic(o.id)!.name, h('i', { class: `relic-pic r-${o.id}` }), R.relic(o.id)!.desc];
      const b = button(
        `prize-card ${o.kind}`,
        `pick-${i}`,
        () => {
          advance(run, (s) => R.pickReward(s, i));
          hub('go');
        },
        h('small', {}, kind),
        pic,
        name ? h('b', {}, name) : null,
        desc ? h('span', {}, desc) : null,
      );
      b.setAttribute('aria-label', [kind, name || (o.kind === 'mino' ? o.id : ''), desc].filter(Boolean).join(', '));
      return b;
    });
    kit.show('rogue', [topBar('하나 고르기', back, lives(run.lives), coins(run.wallet)), h('div', { class: 'body' }, h('div', { class: 'prizes' }, ...cards))], { focus: 'pick-0', redraw: () => hub() });
  }

  function over(run: R.RunState, best: number): void {
    kit.show(
      'rogue',
      [
        topBar('끝없는 굴', back),
        h(
          'div',
          { class: 'body' },
          h(
            'div',
            { class: 'card' },
            run.seed.startsWith('week-') ? h('small', {}, '이번 주 굴') : null,
            h('h2', { class: 'depth' }, `${run.cleared}층`),
            h('p', {}, run.cleared >= best && best > 0 ? '최고 기록' : `최고 ${best}층`),
            R.seedReward(run) ? h('p', { class: 'gain' }, `씨앗 +${R.seedReward(run)}`) : null,
            h(
              'div',
              { class: 'row' },
              button('btn', 'again', () => {
                begin(run.seed);
                hub('go');
              }, '같은 굴 다시'),
              ...startButtons(),
            ),
          ),
        ),
      ],
      { focus: 'new', redraw: () => hub() },
    );
  }

  hub();
}

export const rogueMode: Mode = {
  title: '끝없는 굴',
  open(root, back) {
    const kit = makeKit(root);
    open(kit, back);
    return () => kit.destroy();
  },
};
