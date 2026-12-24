/**
 * 레벨 도구 공용: 불러오기, 글자 그림, 풀이 탐색. 엔진(src/core)만 쓰고 DOM 은 없다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MINOS } from '../../src/data/minos';
import type { Board } from '../../src/core/board';
import type { LiveResult } from '../../src/core/contract';
import { brokenSwitch, buildFixed, parseLevel, placeLevelPart, srsCells, type Layout, type Level, type LevelMino, type LevelPart } from '../../src/core/level';
import { computeLinks } from '../../src/core/links';
import { catSight, evaluate } from '../../src/core/live';
import { partRuleError, switchArms } from '../../src/core/parts';
import { landings } from '../../src/core/reach';
import { placeSolution } from '../../src/core/verify';
import { E, N, S, W, type PartType } from '../../src/core/types';

export const LEVEL_DIR = fileURLToPath(new URL('../../src/data/levels2/', import.meta.url));

export function loadLevels(dir = LEVEL_DIR): { file: string; level: Level }[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => ({ file, level: parseLevel(readFileSync(dir + '/' + file, 'utf8')) }));
}

// ---------------- 글자 그림 ----------------

const LINE: Record<number, string> = {
  [N]: '╵', [E]: '╶', [S]: '╷', [W]: '╴',
  [N | S]: '│', [E | W]: '─', [N | E]: '└', [N | W]: '┘', [S | E]: '┌', [S | W]: '┐',
  [N | E | S]: '├', [N | W | S]: '┤', [E | S | W]: '┬', [N | E | W]: '┴', 15: '┼',
};
const MARK: Record<PartType, string> = {
  sensor: 's', gear: 'g', motor: 'm', switch: 'Y', plug: 'x', tramp: '^', cannon: 'c', warp: 'w', sorter: 'Q',
};
const SIDE_CH: Record<number, string> = { [N]: '↑', [E]: '→', [S]: '↓', [W]: '←' };

/**
 * 칸 하나 = 3글자. 가운데: 튜브 선 / ▒ 빈칸 / C 고양이. 오른쪽 글자: 부품. 왼쪽 글자: * 씨앗.
 * 옆으로 열린 튜브 끝(직진 출구)은 > < 로 표시
 */
export function renderBoard(level: Level, board: Board, path?: LiveResult): string {
  const links = computeLinks(board);
  const trail = new Map<number, string>();
  path?.hams.forEach((h) =>
    h.steps.forEach((s) => {
      if (board.inBounds(s.x, s.y) && !board.at(s.x, s.y)) trail.set(board.idx(s.x, s.y), String(h.index + 1));
    }),
  );
  const rows: string[] = ['    ' + Array.from({ length: board.w }, (_, x) => ` ${x} `).join('')];
  for (let y = 0; y < board.h; y++) {
    let row = `${String(y).padStart(2)} |`;
    for (let x = 0; x < board.w; x++) {
      const i = board.idx(x, y);
      const c = board.cells[i];
      const p = board.parts.get(i);
      const seed = level.seeds?.some((s) => s.x === x && s.y === y) ? '*' : ' ';
      let mid = trail.get(i) ?? '.';
      let right = ' ';
      const cat = level.cats?.find((k) => k.y === y && (k.x === x || k.x + 1 === x));
      if (cat) {
        mid = x === cat.x ? (cat.look === 'right' ? 'C' : '<') : cat.look === 'left' ? 'C' : '>';
      } else if (c?.kind === 'empty') mid = '▒';
      else if (c) {
        mid = LINE[links.link[i]! | links.exit[i]!] ?? '?';
        if (links.exit[i] === E) right = '>';
        if (links.exit[i] === W) right = '<';
      }
      if (p) right = p.type === 'tramp' ? (p.dir === -1 ? '↖' : '↗') : p.type === 'warp' ? String(p.pair) : MARK[p.type];
      row += seed + mid + right;
    }
    rows.push(row + '|');
  }
  rows.push('    ' + Array.from({ length: Math.ceil(board.w / 2) }, (_, b) => {
    const g = level.bins[b]!;
    return `[${b}:${g.red}r${g.blue}b]`.slice(0, 6).padEnd(6);
  }).join(''));
  return rows.join('\n');
}

export function describeParts(board: Board): string {
  const out: string[] = [];
  for (const [i, p] of board.parts) {
    const at = `(${i % board.w},${Math.floor(i / board.w)})`;
    if (p.type === 'switch' || p.type === 'sorter') {
      const [a, b] = switchArms(p.arms!, p.common!);
      out.push(`${p.type}${at} 공통${SIDE_CH[p.common!]} A${SIDE_CH[a!]} B${SIDE_CH[b!]} 시작 ${p.start}`);
    } else if (p.type === 'motor') out.push(`motor${at} ${p.dir === -1 ? 'ccw' : 'cw'}`);
  }
  return out.join('; ');
}

const layoutText = (l: Layout) =>
  [...l.minos.map((m) => `${m.id} r${m.r} (${m.x},${m.y})`), ...l.parts.map((p) => `${p.type}${p.dir ? ':' + p.dir : ''}${p.pair !== undefined ? ':' + p.pair : ''}${p.common ? ':' + p.common + p.start : ''} (${p.x},${p.y})`)].join(', ');
export { layoutText };

export function built(level: Level, layout?: Layout): { board: Board; result: LiveResult; error: string | null } {
  const b = buildFixed(level);
  const error = layout ? placeSolution(level, b, layout) : null;
  return { board: b.board, result: evaluate(b.board, level), error };
}

const resultText = (level: Level, r: LiveResult) =>
  `${r.cleared ? '클리어' : `${r.home}/${r.total} 마리`} 씨앗 ${r.seeds.size}` +
  (r.cleared ? '' : ` (${r.hams.at(-1)?.why} @${JSON.stringify(r.hams.at(-1)?.blame)})`);

/** 레벨 한 판: 고정 판과 풀이 판 */
export function printLevel(level: Level): string {
  const q = level.queue.map((h) => `${h.color === 'red' ? 'R' : 'B'}${h.inject === 'left' ? '←' : '→'}${h.kind ? ':' + h.kind : ''}`).join(' ');
  const head = [
    `== ${level.id} ${level.name}  ${level.w}x${level.h}  par ${level.par}${level.intro ? '  intro ' + level.intro : ''}`,
    `대기열(←=왼쪽 투입) ${q}`,
    `블록 ${level.allowed.minos.join(' ')} | 부품 ${level.allowed.parts.join(' ') || '-'}${level.supply ? ' | 제한 ' + JSON.stringify(level.supply) : ''}`,
  ];
  const fixed = built(level);
  const out = [...head, '-- 고정만 (숫자 = 낙하·점프·비행 길)', renderBoard(level, fixed.board, fixed.result), resultText(level, fixed.result)];
  if (level.solution) {
    const s = built(level, level.solution);
    out.push('-- 풀이', renderBoard(level, s.board, s.result), resultText(level, s.result), layoutText(level.solution));
    const d = describeParts(s.board);
    if (d) out.push(d);
    if (s.error) out.push('오류: ' + s.error);
  }
  return out.join('\n');
}

// ---------------- 탐색 ----------------

export interface SolveOpts {
  /** 놓는 개수 상한 */
  max: number;
  /** 첫 풀이가 나온 개수에서 멈추지 않고 max 까지 */
  allDepths?: boolean;
  /** 풀이를 이만큼 모으면 멈춤 */
  limit?: number;
  /** 평가 횟수 상한 */
  nodes?: number;
  /** 빔 탐색 폭. 없으면 전부 (개수별 반복 깊이) */
  beam?: number;
}
export interface Solution {
  layout: Layout;
  result: LiveResult;
  /** 햄스터가 지나가지 않는 튜브 블록이 있다 */
  idleTube: boolean;
}
export interface SolveOut {
  solutions: Solution[];
  nodes: number;
  /** 상한에 걸리지 않고 다 봤는가 (빔은 늘 false) */
  exhausted: boolean;
}

interface State {
  layout: Layout;
  board: Board;
}
type Move = { mino: LevelMino } | { part: LevelPart };

/** 모양이 같은 회전은 하나만 */
function rotations(id: string): number[] {
  const seen = new Set<string>();
  return [0, 1, 2, 3].filter((r) => {
    const cells = srsCells(id, r);
    const mx = Math.min(...cells.map((c) => c.x));
    const my = Math.min(...cells.map((c) => c.y));
    const k = cells.map((c) => `${c.x - mx},${c.y - my},${c.cell.kind},${c.cell.inner}`).sort().join(';');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const GEARISH: PartType[] = ['gear', 'motor', 'switch'];

export function solve(level: Level, opts: SolveOpts): SolveOut {
  const rots = new Map(level.allowed.minos.map((id) => [id, rotations(id)]));
  // 분기점을 쓰는 부품이 하나도 없으면 센서·기어·모터는 아무 일도 안 한다
  const hasJunction = [...level.allowed.parts, ...(level.fixed?.parts.map((p) => p.type) ?? [])].includes('switch');
  const has = (t: PartType) => level.allowed.parts.includes(t) || !!level.fixed?.parts.some((p) => p.type === t);
  // 센서나 모터가 없어도 기어 줄은 안 돈다
  const partTypes = level.allowed.parts.filter(
    (t) => !['sensor', 'gear', 'motor'].includes(t) || (hasJunction && has('sensor') && has('motor')),
  );
  const supply = (id: string) => level.supply?.[id] ?? Infinity;
  const limit = opts.limit ?? 2000;
  const nodeCap = opts.nodes ?? 3_000_000;
  const out: Solution[] = [];
  const found = new Set<string>();
  let nodes = 0;
  let capped = false;

  const make = (layout: Layout): Board => {
    const b = buildFixed(level).board;
    for (const m of layout.minos) b.placeCells(m.id, m.r, srsCells(m.id, m.r), m.x, m.y);
    for (const p of layout.parts) placeLevelPart(b, p);
    return b;
  };
  const key = (l: Layout) =>
    l.minos.map((m) => `${m.id}${m.r},${m.x},${m.y}`).sort().join('|') + '/' + l.parts.map((p) => `${p.type}${p.x},${p.y},${p.dir ?? ''}${p.pair ?? ''}${p.common ?? ''}${p.start ?? ''}`).sort().join('|');

  const count = (l: Layout, id: string) => l.minos.filter((m) => m.id === id).length + l.parts.filter((p) => p.type === id).length;

  /** 결과에 영향을 줄 수 있는 칸: 지나간 칸·부딪힌 칸과 그 이웃, 막은 고양이의 시선 */
  const relevant = (board: Board, r: LiveResult): Set<number> => {
    const set = new Set<number>();
    const add = (x: number, y: number) => {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const)
        if (board.inBounds(x + dx, y + dy)) set.add(board.idx(x + dx, y + dy));
    };
    for (const h of r.hams) {
      for (const s of h.steps) add(s.x, s.y);
      if (h.blame) add(h.blame.x, h.blame.y);
      if (h.why === 'cat') for (const c of level.cats ?? []) for (const p of catSight(board, c)) set.add(board.idx(p.x, p.y));
    }
    return set;
  };

  const partMoves = (s: State, rel: Set<number> | null): Move[] => {
    const { board, layout } = s;
    const links = computeLinks(board);
    const moves: Move[] = [];
    for (const type of partTypes) {
      if (count(layout, type) >= supply(type)) continue;
      for (let y = 0; y < board.h; y++)
        for (let x = 0; x < board.w; x++) {
          const i = board.idx(x, y);
          if (partRuleError(board, x, y, type, links)) continue;
          if (rel && !rel.has(i)) continue;
          // 기계 부품은 다른 기계 부품이나 센서 곁에만 의미가 있다 (센서 빼고)
          const base = { x, y, type } as LevelPart;
          if (type === 'tramp') for (const dir of ['left', 'right'] as const) moves.push({ part: { ...base, dir } });
          else if (type === 'motor') for (const dir of ['cw', 'ccw'] as const) moves.push({ part: { ...base, dir } });
          else if (type === 'warp') {
            const n = [0, 1].map((k) => [...board.parts.values()].filter((p) => p.type === 'warp' && p.pair === k).length);
            const pair = n[0] === 1 ? 0 : n[1] === 1 ? 1 : n[0] === 0 ? 0 : n[1] === 0 ? 1 : -1;
            if (pair >= 0) moves.push({ part: { ...base, pair } });
          } else if (type === 'switch' || type === 'sorter') {
            for (const common of ['N', 'E', 'S', 'W'] as const)
              for (const start of ['A', 'B'] as const) moves.push({ part: { ...base, common, start } });
          } else moves.push({ part: base });
        }
    }
    return moves;
  };

  const minoMoves = (s: State, rel: Set<number> | null): Move[] => {
    const moves: Move[] = [];
    for (const id of level.allowed.minos) {
      if (count(s.layout, id) >= supply(id)) continue;
      for (const r of rots.get(id)!) {
        const cells = srsCells(id, r);
        for (const p of landings(s.board, id, r)) {
          if (rel && !cells.some((c) => rel.has(s.board.idx(p.x + c.x, p.y + c.y)))) continue;
          moves.push({ mino: { id, r, x: p.x, y: p.y } });
        }
      }
    }
    return moves;
  };

  /** 놓고 평가. 규칙에 어긋나면 null */
  const apply = (s: State, m: Move): { s: State; r: LiveResult } | null => {
    const layout: Layout =
      'mino' in m ? { minos: [...s.layout.minos, m.mino], parts: s.layout.parts } : { minos: s.layout.minos, parts: [...s.layout.parts, m.part] };
    const board = make(layout);
    if (layout.parts.length !== [...board.parts.keys()].length - (level.fixed?.parts.length ?? 0)) return null;
    if (brokenSwitch(board)) return null;
    nodes++;
    if (nodes >= nodeCap) capped = true;
    return { s: { layout, board }, r: evaluate(board, level) };
  };

  const record = (s: State, r: LiveResult) => {
    const k = key(s.layout);
    if (found.has(k)) return;
    found.add(k);
    const visited = new Set<number>();
    for (const h of r.hams) for (const st of h.steps) if (s.board.inBounds(st.x, st.y)) visited.add(s.board.idx(st.x, st.y));
    const mine = s.board.placed.slice(level.fixed?.minos.length ?? 0);
    const idleTube = mine.some(
      (p) => p.cells.some((c) => c.cell.kind === 'tube') && !p.cells.some((c) => c.cell.kind === 'tube' && visited.has(s.board.idx(p.x + c.x, p.y + c.y))),
    );
    out.push({ layout: s.layout, result: r, idleTube });
  };

  const root: State = { layout: { minos: [], parts: [] }, board: make({ minos: [], parts: [] }) };
  const rootResult = evaluate(root.board, level);

  if (opts.beam) {
    let front = [{ s: root, r: rootResult }];
    const seen = new Set<string>();
    for (let d = 1; d <= opts.max && front.length && !capped; d++) {
      const next: { s: State; r: LiveResult; score: number }[] = [];
      for (const { s, r } of front) {
        const rel = d === opts.max ? relevant(s.board, r) : null;
        const moves = [...(s.layout.parts.length ? [] : minoMoves(s, rel)), ...partMoves(s, rel)];
        for (const m of moves) {
          if (capped) break;
          const a = apply(s, m);
          if (!a) continue;
          const k = key(a.s.layout);
          if (seen.has(k)) continue;
          seen.add(k);
          if (a.r.cleared) record(a.s, a.r);
          else {
            const last = a.r.hams.at(-1)!;
            const depth = Math.max(0, ...last.steps.map((t) => t.y));
            const score = a.r.home * 1000 + last.steps.length * 3 + depth * 5 + a.r.seeds.size * 40 + Math.random();
            next.push({ ...a, score });
          }
        }
      }
      if (out.length && !opts.allDepths) break;
      next.sort((a, b) => b.score - a.score);
      // 같은 길을 내는 상태가 빔을 다 차지하지 않게
      const per = new Map<string, number>();
      front = [];
      for (const n of next) {
        const sig = n.r.hams.map((h) => h.steps.map((t) => `${t.x}.${t.y}`).join()).join('/');
        const c = per.get(sig) ?? 0;
        if (c >= 4) continue;
        per.set(sig, c + 1);
        front.push(n);
        if (front.length >= opts.beam) break;
      }
    }
    return { solutions: out, nodes, exhausted: false };
  }

  for (let d = 1; d <= opts.max; d++) {
    const seen = new Set<string>();
    const dfs = (s: State, r: LiveResult, used: number) => {
      if (capped || out.length >= limit) return;
      const last = used === d - 1;
      const rel = last ? relevant(s.board, r) : null;
      const moves = [...(s.layout.parts.length ? [] : minoMoves(s, rel)), ...partMoves(s, rel)];
      for (const m of moves) {
        if (capped || out.length >= limit) return;
        if (!last) {
          const k = key('mino' in m ? { minos: [...s.layout.minos, m.mino], parts: s.layout.parts } : { minos: s.layout.minos, parts: [...s.layout.parts, m.part] });
          if (seen.has(k)) continue;
          seen.add(k);
        }
        const a = apply(s, m);
        if (!a) continue;
        if (last) {
          if (a.r.cleared) record(a.s, a.r);
        } else if (!a.r.cleared) dfs(a.s, a.r, used + 1);
      }
    };
    dfs(root, rootResult, 0);
    if (capped || out.length >= limit) return { solutions: out, nodes, exhausted: false };
    if (out.length && !opts.allDepths) break;
  }
  return { solutions: out, nodes, exhausted: true };
}

export { MINOS };
