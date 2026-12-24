/** 오늘의 퍼즐 화면 */
import type { GameHost, ClearReport } from '../../game/contract';
import { kstDate, prevDate, streakFrom } from '../../core/daily';
import { daily2Level, FLAVOR_NAMES, flavorOf, type DailyKind } from '../../core/daily2';
import type { Level } from '../../core/level';
import { clock, dailyText } from '../../core/share2';
import { crownPic, seedPic } from '../art';
import { button, h } from '../dom';
import type { Mode } from '../modes';
import { getSave, markMet, updateMode } from '../save';
import { baseHost, copyButton, makeKit, topBar, type Kit } from './kit';

export interface DayRecord {
  pieces: number;
  ms: number;
  /** 먹은 씨앗 번호 */
  seeds: number[];
  crown: boolean;
  /** 그날 깼는가 (연속 기록은 이것만) */
  live: boolean;
}
export type Days = Record<string, Partial<Record<DailyKind, DayRecord>>>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseDays(raw: unknown): Days {
  const out: Days = {};
  const days = isObj(raw) && isObj(raw.days) ? raw.days : {};
  for (const [date, v] of Object.entries(days)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !isObj(v)) continue;
    for (const kind of ['easy', 'hard'] as const) {
      const r = v[kind];
      if (!isObj(r) || typeof r.pieces !== 'number' || typeof r.ms !== 'number' || !Array.isArray(r.seeds)) continue;
      (out[date] ??= {})[kind] = { pieces: r.pieces, ms: r.ms, seeds: r.seeds.filter((n) => n === 0 || n === 1 || n === 2), crown: r.crown === true, live: r.live === true };
    }
  }
  return out;
}

const WEEKDAYS = '일월화수목금토';
const weekday = (date: string): string => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
const shortDate = (date: string): string => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${weekday(date)}`;
const cache = new Map<string, Level>();

function save(date: string, kind: DailyKind, r: ClearReport): void {
  updateMode('daily', (prev) => {
    const days = parseDays(prev);
    const old = days[date]?.[kind];
    const seeds = r.seeds;
    (days[date] ??= {})[kind] = {
      pieces: old ? Math.min(old.pieces, r.pieces) : r.pieces,
      ms: old ? Math.min(old.ms, r.ms) : r.ms,
      seeds: [...new Set([...(old?.seeds ?? []), ...seeds])].sort(),
      crown: r.crown || old?.crown === true,
      live: old?.live === true || date === kstDate(Date.now()),
    };
    return { days };
  });
}

function open(kit: Kit, back: () => void): void {
  let day = kstDate(Date.now());

  function hub(focus?: string): void {
    const today = kstDate(Date.now());
    const days = parseDays(getSave().modes['daily']);
    const streak = streakFrom(today, (d) => !!(days[d]?.easy?.live || days[d]?.hard?.live));
    const week = [today];
    while (week.length < 7) week.unshift(prevDate(week[0]!));
    if (!week.includes(day)) day = today;

    const card = (kind: DailyKind) => {
      const rec = days[day]?.[kind];
      const b = button(
        `daycard ${kind} ${rec ? 'done' : ''}`,
        kind,
        () => start(kind),
        h('b', {}, kind === 'easy' ? '쉬움' : '어려움'),
        h('small', {}, kind === 'easy' ? '쌓기' : FLAVOR_NAMES[flavorOf(day)]),
        h('span', { class: 'seeds' }, ...[0, 1, 2].map((i) => seedPic(rec?.seeds.includes(i) === true))),
        crownPic(rec?.crown === true),
        h('span', { class: 'stamp' }, rec ? `깸 ${clock(rec.ms)}` : '하기'),
      );
      return b;
    };
    const strip = week.map((d) => {
      const b = button(
        `day ${d === day ? 'on' : ''}`,
        `d-${d}`,
        () => {
          day = d;
          hub(`d-${d}`);
        },
        h('small', {}, weekday(d)),
        h('b', {}, String(Number(d.slice(8)))),
        h('span', { class: 'marks' }, ...(['easy', 'hard'] as const).map((k) => h('i', { class: days[d]?.[k] ? 'on' : '' }))),
      );
      const done = (['easy', 'hard'] as const).filter((k) => days[d]?.[k]).length;
      b.setAttribute('aria-label', `${shortDate(d)}, ${done}판 깸`);
      b.setAttribute('aria-pressed', String(d === day));
      return b;
    });
    const fire = h('span', { class: 'chip', 'aria-label': `연속 ${streak}일` }, h('span', {}, '연속'), h('b', {}, `${streak}일`));
    kit.show(
      'daily',
      [
        topBar('오늘의 퍼즐', back, fire),
        h('div', { class: 'body' }, h('h2', { class: 'date' }, shortDate(day)), h('div', { class: 'daycards' }, card('easy'), card('hard')), h('div', { class: 'week' }, ...strip)),
      ],
      { focus: focus ?? (days[day]?.easy && !days[day]?.hard ? 'hard' : 'easy'), redraw: () => hub() },
    );
  }

  function start(kind: DailyKind): void {
    const date = day;
    const key = `${date}-${kind}`;
    const go = (level: Level) => {
      cache.set(key, level);
      play(date, kind, level);
    };
    const done = cache.get(key);
    if (done) return go(done);
    kit.busy('판을 만드는 중', () => daily2Level(date, kind), go, () => hub(kind));
  }

  function play(date: string, kind: DailyKind, level: Level): void {
    markMet([...level.queue.map((q) => `ham:${q.kind ?? 'normal'}:${q.color}`), ...(level.cats?.length ? ['cat'] : [])]);
    const rec = parseDays(getSave().modes['daily'])[date];
    const host: GameHost = {
      ...baseHost(),
      subtitle: `${shortDate(date)} · ${kind === 'easy' ? '쉬움' : '어려움'}`,
      eaten: rec?.[kind]?.seeds ?? [],
      next: kind === 'easy' && !rec?.hard ? () => start('hard') : null,
      exit: () => hub(kind),
      cleared: (r) => save(date, kind, r),
      clearExtra: (card, r) => {
        const url = location.origin + location.pathname;
        const result = { pieces: r.pieces, ms: r.ms, seeds: r.seeds.length, crown: r.crown };
        card.append(copyButton('share', '결과 복사', () => dailyText(date, kind, result, url), () => card));
      },
    };
    kit.play(level, host, () => hub(kind));
  }

  hub();
}

export const dailyMode: Mode = {
  title: '오늘의 퍼즐',
  open(root, back) {
    const kit = makeKit(root);
    open(kit, back);
    return () => kit.destroy();
  },
};
