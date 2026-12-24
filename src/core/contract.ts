/**
 * v2 공용 계약. 엔진(core)·게임 화면(game)·메뉴(shell)·레벨 도구가 같이 쓰는 타입.
 * 규칙은 docs/V2.md 2절. 이 파일을 바꿔야 하면 혼자 바꾸지 말고 보고한다.
 */
import type { Board } from './board';
import type { DriveResult } from './gears';
import type { Level } from './level';
import type { PartType, Sides } from './types';

export type HamKind = 'normal' | 'tiny' | 'big' | 'brave';
export const HAM_KINDS: readonly HamKind[] = ['normal', 'tiny', 'big', 'brave'];
export type CatLook = 'left' | 'right' | 'both';
export interface Cat {
  x: number;
  y: number;
  look: CatLook;
}
export interface XY {
  x: number;
  y: number;
}

/** 튜브 안 / 낙하 / 대포로 비행 / 트램폴린으로 점프 */
export type MoveMode = 'roll' | 'fall' | 'fly' | 'jump';

/** 한 단계에서 일어난 일. 게임 화면은 이것만 보고 연출한다 */
export type LiveEvent =
  | { t: 'sensor'; x: number; y: number; drive: DriveResult | null }
  | { t: 'seed'; x: number; y: number }
  | { t: 'pop'; x: number; y: number }
  | { t: 'shoo'; cat: number }
  | { t: 'bounce'; x: number; y: number; dir: 1 | -1 }
  | { t: 'fire'; x: number; y: number; dir: 1 | -1 }
  | { t: 'warp'; from: XY; to: XY; pair: number }
  | { t: 'home'; bin: number };

export interface LiveStep {
  /** 이 단계가 끝났을 때의 칸. 시작 전은 y = -1, 집에 들어가면 y = board.h */
  x: number;
  y: number;
  mode: MoveMode;
  /** roll 일 때 들어온 변 (N=위) */
  entry: Sides;
  events: LiveEvent[];
}

export type WaitWhy = 'block' | 'wrongHome' | 'cat' | 'deadEnd' | 'junction' | 'loop' | 'edge';

export interface HamTrace {
  index: number;
  color: 0 | 1;
  kind: HamKind;
  inject: 'left' | 'right';
  /** steps[0] = 투입구(y=-1). 못 온 마리는 실패한 마지막 단계까지 다 들어 있다 */
  steps: LiveStep[];
  outcome: 'home' | 'wait';
  /** outcome = 'wait' 일 때 멈춰 서는 단계 번호 (0 = 투입구) 와 이유 */
  waitAt: number;
  why: WaitWhy | null;
  /** 부딪히려던 칸, 엉뚱한 집 번호 등 (말풍선·빨간 표시용) */
  blame: XY | null;
  bin: number | null;
}

export interface LiveResult {
  /** 집에 온 마리들 + 못 온 첫 마리(있으면). 그 뒤는 없다 */
  hams: HamTrace[];
  home: number;
  total: number;
  cleared: boolean;
  /** 집별 [빨강, 파랑] 도착 수 */
  bins: [number, number][];
  /** 먹은 씨앗 번호. 못 온 마리는 waitAt 단계까지 먹은 것만 */
  seeds: Set<number>;
}

/** live.ts 가 내보내는 함수 */
export type Evaluate = (board: Board, level: Level) => LiveResult;

/** 트레이 한 칸 */
export type TrayItem = { type: 'mino'; id: string; left: number | null } | { type: 'part'; id: PartType; left: number | null };
