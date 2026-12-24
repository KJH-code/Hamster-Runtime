/**
 * 화면 속 햄스터들. 엔진은 결과를 한 번에 주고, 여기서 그 길을 시간에 맞춰 보여 준다.
 *  - 새 결과가 오면 처음으로 달라진 마리의 마지막 공통 단계까지 되감고, 새 길로 달린다
 *  - 그 뒤 마리들은 투입구로 돌아간다. 되감기는 모두 한꺼번에
 */
import type { HamTrace, LiveEvent, LiveResult, LiveStep, XY } from '../core/contract';
import { eventPos, goalOf, segCost } from './path';

export const RUN_SPEED = 11;
export const RUN_MAX = 16;
export const REWIND_SPEED = 40;
/** 길이 아무리 길어도 되감기는 이 시간(초) 안에 */
export const REWIND_LIMIT = 0.6;
/** 앞 마리가 들어가고 다음 마리가 나오기까지 (초) */
const GAP = 0.07;

export interface Actor {
  trace: HamTrace;
  pos: number;
  /** 기어 노드 번호 → 칸 (이 흔적을 계산했을 때의 판) */
  nodes: XY[];
  /** 되감는 중이면 목표 단계 */
  back: number | null;
  /** 되감은 뒤에 이어서 갈 길. null = 투입구로 돌아가 사라짐 */
  next: { trace: HamTrace; nodes: XY[] } | null;
}
export interface Passed {
  actor: Actor;
  e: LiveEvent;
}
export interface Ticked {
  events: Passed[];
  /** 이번에 지나간 칸 수 (달리는 소리용) */
  cells: number;
  /** 되감기가 끝났다 */
  rewound: boolean;
}

const eventKey = (e: LiveEvent): string => {
  if (e.t === 'seed') return ''; // 씨앗은 길이 아니다
  if (e.t !== 'sensor') return e.t;
  return e.drive ? `s${[...e.drive.dirs].join()}|${[...e.drive.switches].join()}|${e.drive.newlyLocked.join()}` : 's';
};
const stepKey = (s: LiveStep): string => `${s.x},${s.y},${s.mode},${s.entry},${s.events.map(eventKey).join('')}`;

/** 두 길이 처음부터 똑같은 마지막 단계 번호 */
export function commonSteps(a: HamTrace, b: HamTrace): number {
  const n = Math.min(a.steps.length, b.steps.length);
  let k = 0;
  while (k < n && stepKey(a.steps[k]!) === stepKey(b.steps[k]!)) k++;
  return Math.max(0, k - 1);
}

export class Runner {
  actors: Actor[] = [];
  private result: LiveResult | null = null;
  private run = 0;
  private gap = 0;
  private rewindSpeed = REWIND_SPEED;
  private readonly h: number;

  constructor(h: number) {
    this.h = h;
  }

  set(result: LiveResult, nodes: XY[]): void {
    this.result = result;
    let changed = false;
    let longest = 0;
    const next: Actor[] = [];
    const n = Math.max(this.actors.length, result.hams.length);
    for (let i = 0; i < n; i++) {
      const a = this.actors[i];
      const trace = result.hams[i];
      if (!a) {
        next.push({ trace: trace!, pos: 0, nodes, back: null, next: null });
        continue;
      }
      next.push(a);
      // 길이 같아도 새 길에서 기다릴 자리를 지나쳤으면 거기까지 돌아온다
      const keep = trace && !changed ? Math.min(commonSteps(a.trace, trace), goalOf(trace)) : 0;
      if (a.pos > keep) {
        a.back = keep;
        a.next = trace ? { trace, nodes } : null;
        longest = Math.max(longest, a.pos - keep);
        changed = true;
      } else if (trace) {
        a.trace = trace;
        a.nodes = nodes;
        a.back = null;
        a.next = null;
        if (a.pos < goalOf(trace)) changed = true;
      } else {
        a.back = 0;
        a.next = null;
        changed = true;
      }
    }
    this.actors = next;
    if (longest > 0) {
      this.rewindSpeed = Math.max(REWIND_SPEED, longest / REWIND_LIMIT);
      this.run = 0;
    }
  }

  get rewinding(): boolean {
    return this.actors.some((a) => a.back !== null);
  }
  /** 지금 달리거나 기다리는 마리. 모두 집에 갔으면 null */
  get front(): Actor | null {
    return this.actors.find((a) => a.back !== null || a.pos < goalOf(a.trace) || a.trace.outcome === 'wait') ?? null;
  }
  /** 보여 줄 것이 더 없다 */
  get settled(): boolean {
    return !this.rewinding && this.actors.every((a) => a.pos >= goalOf(a.trace));
  }
  /** 모두 집에 들어간 모습까지 보였다 */
  get cleared(): boolean {
    return this.settled && this.result?.cleared === true;
  }
  /** 마지막 마리가 들어가기까지 남은 단계. 클리어가 아니면 무한 */
  get lastLeft(): number {
    if (!this.result?.cleared || this.rewinding) return Infinity;
    const last = this.actors[this.actors.length - 1];
    return last ? goalOf(last.trace) - last.pos : Infinity;
  }
  /** 연출을 건너뛰고 끝으로 */
  finish(): void {
    if (!this.result) return;
    this.actors = this.result.hams.map((trace, i) => ({ trace, nodes: this.actors[i]?.next?.nodes ?? this.actors[i]?.nodes ?? [], pos: goalOf(trace), back: null, next: null }));
  }

  /** dt 초만큼 진행 */
  tick(dt: number): Ticked {
    const out: Ticked = { events: [], cells: 0, rewound: false };
    if (this.rewinding) {
      for (const a of this.actors) {
        if (a.back === null) continue;
        a.pos = Math.max(a.back, a.pos - this.rewindSpeed * dt);
        if (a.pos > a.back) continue;
        a.back = null;
        if (a.next) Object.assign(a, a.next);
        else a.pos = -1;
        a.next = null;
      }
      this.actors = this.actors.filter((a) => a.pos >= 0);
      out.rewound = !this.rewinding;
      return out;
    }
    let left = dt;
    while (left > 1e-9) {
      if (this.gap > 0) {
        const used = Math.min(this.gap, left);
        this.gap -= used;
        left -= used;
        continue;
      }
      const a = this.actors.find((q) => q.pos < goalOf(q.trace));
      if (!a) {
        this.run = 0;
        break;
      }
      const i = Math.floor(a.pos) + 1;
      const speed = Math.min(RUN_MAX, RUN_SPEED + this.run * 0.09) / segCost(a.trace.steps, i, this.h);
      const from = a.pos;
      const to = Math.min(i, from + speed * left);
      // 반올림 때문에 제자리에 서지 않게
      left -= Math.max(1e-6, (to - from) / speed);
      a.pos = i - to < 1e-9 ? i : to;
      for (const e of a.trace.steps[i]!.events) {
        const at = eventPos(e, i);
        if (from < at && a.pos >= at) out.events.push({ actor: a, e });
      }
      if (a.pos === i) {
        out.cells++;
        this.run++;
        if (i >= goalOf(a.trace) && a.trace.outcome === 'home') this.gap = GAP;
      }
    }
    return out;
  }
}
