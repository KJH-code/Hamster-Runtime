/**
 * 메뉴(shell) ↔ 판 화면(game) 계약. 메뉴는 mountGame 만 부르고, 판 화면은 GameHost 로만 알린다.
 * 이 파일을 바꿔야 하면 혼자 바꾸지 말고 보고한다.
 */
import type { HatId, Room, Skin } from '../art/names';
import type { Layout, Level } from '../core/level';

export interface Look {
  hat: HatId | null;
  skin: Skin;
  room: Room;
}
export interface GameSettings {
  sound: boolean;
  /** 흔들림·확대 줄이기 */
  calm: boolean;
  /** 햄스터 발자국 미리보기 */
  preview: boolean;
}
export interface ClearReport {
  levelId: string;
  /** 먹은 씨앗 번호 (0~2) */
  seeds: number[];
  /** 놓은 블록 + 부품 개수 */
  pieces: number;
  crown: boolean;
  ms: number;
  hinted: boolean;
  /** 깬 순간의 배치 (Session.layout()). 레벨 만들기가 풀이로 쓴다 */
  layout?: Layout;
}
export interface GameHost {
  /** 왼쪽 위 작은 글자 ("3장 · 놀이터", "오늘의 퍼즐 · 쉬움") */
  subtitle: string;
  look: Look;
  settings: GameSettings;
  /** 이미 먹은 씨앗 (흐리게 표시) */
  eaten: number[];
  /** 클리어 카드의 다음 버튼. null = 다음이 없음 */
  next: (() => void) | null;
  exit: () => void;
  cleared: (r: ClearReport) => void;
  /** 게임 화면에서 소리·설정을 바꿨을 때 */
  settingsChanged: (s: GameSettings) => void;
  /** 로그라이크용: 가격 표시와 지갑. 없으면 개수(왕관)만 */
  wallet?: { money: number; prices: (id: string) => number };
  /** 클리어 카드에 덧붙일 것 (로그라이크 보상, 데일리 공유 등) */
  clearExtra?: (card: HTMLElement, r: ClearReport) => void;
}
export interface GameHandle {
  destroy(): void;
}
/** src/game/index.ts 가 내보낸다 */
export type MountGame = (root: HTMLElement, level: Level, host: GameHost) => GameHandle;
