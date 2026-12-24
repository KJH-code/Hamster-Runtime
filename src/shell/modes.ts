/**
 * 타이틀의 다른 모드 자리. 모드 쪽에서 registerMode 를 부르면 버튼이 생긴다.
 */
export type ModeId = 'daily' | 'rogue' | 'editor';
export const MODE_IDS: readonly ModeId[] = ['daily', 'rogue', 'editor'];

export interface Mode {
  title: string;
  /**
   * root 는 비어 있는 전체 화면. back() 은 타이틀로.
   * 타이머·전역 이벤트·판 화면(openGame)을 걸었으면 정리 함수를 돌려준다 (브라우저 뒤로 가기에도 불린다).
   * 판은 ./play 의 openGame 으로 띄운다. 그동안 방향키·Esc 는 판이 가져간다.
   */
  open(root: HTMLElement, back: () => void): void | (() => void);
  /** 이 접두사의 주소로 들어오면 바로 연다 (예: "#m=") */
  hash?: string;
}

const modes = new Map<ModeId, Mode>();
export function registerMode(id: ModeId, mode: Mode): void {
  modes.set(id, mode);
}
export function getMode(id: ModeId): Mode | undefined {
  return modes.get(id);
}
