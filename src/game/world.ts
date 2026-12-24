/**
 * 세계 되짚기: 화면에 보이는 위치까지의 이벤트만 적용한 판의 상태. 순수 함수.
 * 되감는 동안에도 그 위치에 맞는 상태가 나온다.
 */
import type { Board } from '../core/board';
import type { HamTrace, XY } from '../core/contract';
import type { Level } from '../core/level';
import type { SwitchState } from '../core/types';
import { eventPos } from './path';

export interface Shown {
  trace: HamTrace;
  pos: number;
  nodes: readonly XY[];
}
/** 칸 번호 = y * w + x */
export interface WorldView {
  /** 기어 계열 칸 → 돈 횟수 (시계 +1, 반시계 -1. 한 번 = 90도) */
  turns: Map<number, number>;
  switches: Map<number, SwitchState>;
  /** 지금 햄스터가 밟고 있는 센서 */
  pressed: Set<number>;
  popped: Set<number>;
  /** 도망간 고양이 번호 */
  shooed: Set<number>;
  seeds: Set<number>;
  bins: [number, number][];
  home: number;
}

export function worldAt(level: Level, board: Board, shown: readonly Shown[]): WorldView {
  const w: WorldView = {
    turns: new Map(),
    switches: new Map(),
    pressed: new Set(),
    popped: new Set(),
    shooed: new Set(),
    seeds: new Set(),
    bins: level.bins.map(() => [0, 0]),
    home: 0,
  };
  for (const [i, p] of board.parts) if (p.type === 'switch') w.switches.set(i, p.start ?? 'A');
  const idx = (c: XY) => c.y * level.w + c.x;
  for (const { trace, pos, nodes } of shown) {
    for (let i = 0; i <= Math.min(Math.ceil(pos), trace.steps.length - 1); i++) {
      for (const e of trace.steps[i]!.events) {
        if (pos < eventPos(e, i)) continue;
        switch (e.t) {
          case 'sensor':
            if (pos - i < 0.6) w.pressed.add(idx(e));
            for (const [node, dir] of e.drive?.dirs ?? []) {
              const c = nodes[node];
              if (c) w.turns.set(idx(c), (w.turns.get(idx(c)) ?? 0) + dir);
            }
            for (const [node, state] of e.drive?.switches ?? []) {
              const c = nodes[node];
              if (c && w.switches.has(idx(c))) w.switches.set(idx(c), state);
            }
            break;
          case 'seed': {
            const k = (level.seeds ?? []).findIndex((s) => s.x === e.x && s.y === e.y);
            if (k >= 0) w.seeds.add(k);
            break;
          }
          case 'pop':
            w.popped.add(idx(e));
            break;
          case 'shoo':
            w.shooed.add(e.cat);
            break;
          case 'home':
            w.bins[e.bin]![trace.color]++;
            w.home++;
            break;
        }
      }
    }
  }
  return w;
}
