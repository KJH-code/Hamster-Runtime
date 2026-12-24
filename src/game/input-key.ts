/**
 * 키보드. 글자판 언어와 상관없게 event.code 만 본다.
 * KeyInput 은 시간만 받는 순수한 상태 기계이고, bindKeys 가 창의 이벤트를 이어 준다.
 */
export const DAS = 150;
export const ARR = 40;
export const RESET_HOLD = 400;

export type Dir4 = 'left' | 'right' | 'up' | 'down';
export type KeyAction =
  | { t: 'arrow'; dir: Dir4; repeat: boolean }
  | { t: 'digit'; n: number }
  | { t: 'cycle'; dir: 1 | -1 }
  | { t: 'rotate'; dir: 1 | -1 }
  | { t: 'drop' | 'confirm' | 'cancel' | 'mode' | 'delete' | 'undo' | 'redo' | 'reset' | 'hint' | 'sound' | 'help' }
  /** R 을 누르고 있는 정도 0~1 (고리 표시용). 떼면 0 */
  | { t: 'resetHold'; k: number };

const ARROWS: Record<string, Dir4> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
export interface Mods {
  shift?: boolean;
  /** Ctrl 또는 Cmd */
  ctrl?: boolean;
}

export class KeyInput {
  private readonly emit: (a: KeyAction) => void;
  /** 누르고 있는 반복 키 → 다음에 반복할 시각 */
  private readonly held = new Map<string, number>();
  private resetAt: number | null = null;

  constructor(emit: (a: KeyAction) => void) {
    this.emit = emit;
  }

  /** 처리했으면 true (브라우저 기본 동작을 막는다) */
  down(code: string, mods: Mods, auto: boolean, now: number): boolean {
    if (mods.ctrl) {
      if (code !== 'KeyZ' && code !== 'KeyY') return false;
      this.emit({ t: code === 'KeyY' || mods.shift ? 'redo' : 'undo' });
      return true;
    }
    const dir = ARROWS[code];
    if (dir) {
      if (auto || this.held.has(code)) return true; // 반복은 여기서 센다
      // 반대쪽을 누르면 나중 것이 이긴다
      if (dir === 'left') this.held.delete('ArrowRight');
      if (dir === 'right') this.held.delete('ArrowLeft');
      this.held.set(code, now + DAS);
      this.emit({ t: 'arrow', dir, repeat: false });
      return true;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      if (!auto) this.emit({ t: 'digit', n: Number(digit[1]) });
      return true;
    }
    if (code === 'Backspace') {
      this.emit({ t: mods.shift ? 'redo' : 'undo' }); // 꾹 누르면 계속 무른다
      return true;
    }
    if (code === 'KeyR') {
      if (!auto && this.resetAt === null) {
        this.resetAt = now;
        this.emit({ t: 'resetHold', k: 0.01 });
      }
      return true;
    }
    const a = this.single(code);
    if (!a) return false;
    if (!auto) this.emit(a);
    return true;
  }
  private single(code: string): KeyAction | null {
    switch (code) {
      case 'KeyQ':
        return { t: 'cycle', dir: -1 };
      case 'KeyE':
        return { t: 'cycle', dir: 1 };
      case 'KeyX':
        return { t: 'rotate', dir: 1 };
      case 'KeyZ':
        return { t: 'rotate', dir: -1 };
      case 'Space':
        return { t: 'drop' };
      case 'Enter':
      case 'NumpadEnter':
        return { t: 'confirm' };
      case 'Escape':
        return { t: 'cancel' };
      case 'Tab':
        return { t: 'mode' };
      case 'Delete':
        return { t: 'delete' };
      case 'KeyH':
        return { t: 'hint' };
      case 'KeyM':
        return { t: 'sound' };
      case 'Slash':
        return { t: 'help' };
      default:
        return null;
    }
  }

  up(code: string): void {
    this.held.delete(code);
    if (code === 'KeyR' && this.resetAt !== null) {
      this.resetAt = null;
      this.emit({ t: 'resetHold', k: 0 });
    }
  }

  /** 프레임마다. 프레임이 늦어도 지난 시간만큼 반복한다 */
  tick(now: number): void {
    for (const [code, at] of [...this.held]) {
      const dir = ARROWS[code]!;
      if (dir === 'up') continue; // 회전은 반복하지 않는다
      let next = at;
      for (let n = 0; now >= next && n < 12; n++, next += ARR) this.emit({ t: 'arrow', dir, repeat: true });
      // 반복이 불러온 일로 손을 뗀 것으로 바뀌었을 수 있다
      if (this.held.has(code)) this.held.set(code, now >= next ? now + ARR : next);
    }
    if (this.resetAt === null) return;
    const k = (now - this.resetAt) / RESET_HOLD;
    if (k >= 1) {
      this.resetAt = null;
      this.emit({ t: 'resetHold', k: 0 });
      this.emit({ t: 'reset' });
    } else this.emit({ t: 'resetHold', k: Math.max(0.01, k) });
  }

  /** 창이 포커스를 잃었다 */
  clear(): void {
    this.held.clear();
    if (this.resetAt !== null) this.emit({ t: 'resetHold', k: 0 });
    this.resetAt = null;
  }
}

/** 창의 키 이벤트를 잇는다. 돌려주는 함수를 부르면 끊는다 */
export function bindKeys(input: KeyInput, first: () => void): () => void {
  const down = (e: KeyboardEvent) => {
    if (e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
    first();
    if (input.down(e.code, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }, e.repeat, performance.now())) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => input.up(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
  };
}
