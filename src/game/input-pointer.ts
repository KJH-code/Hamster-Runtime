/**
 * 마우스·펜·터치 (Pointer Events 하나로). 여기서는 무엇을 눌렀고 어떻게 움직였는지만 정리하고,
 * 실제로 무엇을 할지는 PointerHost 가 정한다. 처음 닿은 포인터 하나만 따라간다.
 */
export const TAP_MOVE = 8;
export const TAP_MS = 200;
export const LONG_MS = 480;

export interface Press {
  /** 트레이 칸 번호. 판이면 null */
  tray: number | null;
  /** 누른 자리와 지금 자리 (화면 px) */
  x0: number;
  y0: number;
  x: number;
  y: number;
  touch: boolean;
}
export interface PointerHost {
  /** 눌렀다. false 면 관심 없는 자리 */
  press(p: Press): boolean;
  /** 끌기 시작. false 면 끌 것이 없다 */
  grab(p: Press): boolean;
  dragged(p: Press): void;
  drop(p: Press): void;
  tap(p: Press): void;
  /** 오래 누름 (움직이지 않고) */
  long(p: Press): boolean;
  /** 끊김: 원래대로 */
  abort(): void;
  /** 끄는 중 휠·우클릭 */
  rotate(dir: 1 | -1): void;
  /** 트레이가 넘쳐서 밀 수 있는 방향 */
  scrollAxis(): 'x' | 'y' | null;
  scrollBy(d: number): void;
  hover(x: number, y: number): void;
}

type Phase = 'idle' | 'pressed' | 'drag' | 'scroll' | 'dead';

/** 화면과 떨어진 상태 기계 (시험하기 쉽게) */
export class PointerTrack {
  private readonly host: PointerHost;
  private phase: Phase = 'idle';
  private id = -1;
  private t0 = 0;
  private p: Press = { tray: null, x0: 0, y0: 0, x: 0, y: 0, touch: false };
  private pending = false;

  constructor(host: PointerHost) {
    this.host = host;
  }
  get active(): number | null {
    return this.phase === 'idle' ? null : this.id;
  }
  get dragging(): boolean {
    return this.phase === 'drag';
  }

  down(id: number, x: number, y: number, tray: number | null, touch: boolean, now: number): boolean {
    if (this.phase !== 'idle') return false;
    const p = { tray, x0: x, y0: y, x, y, touch };
    if (!this.host.press(p)) return false;
    this.p = p;
    this.id = id;
    this.t0 = now;
    this.phase = 'pressed';
    return true;
  }
  move(id: number, x: number, y: number): void {
    if (id !== this.id || this.phase === 'idle') return;
    const { p } = this;
    const before = { x: p.x, y: p.y };
    p.x = x;
    p.y = y;
    if (this.phase === 'drag') {
      this.pending = true;
      return;
    }
    const axis = p.tray === null ? null : this.host.scrollAxis();
    if (this.phase === 'scroll') {
      const across = axis === 'x' ? Math.abs(y - p.y0) : Math.abs(x - p.x0);
      // 밀다가 트레이 바깥쪽으로 빼면 집는다
      if (across > 44 && this.host.grab(p)) {
        this.phase = 'drag';
        this.pending = true;
      } else this.host.scrollBy(axis === 'x' ? before.x - x : before.y - y);
      return;
    }
    if (this.phase !== 'pressed' || Math.hypot(x - p.x0, y - p.y0) < TAP_MOVE) return;
    const along = axis === 'x' ? Math.abs(x - p.x0) : Math.abs(y - p.y0);
    const across = axis === 'x' ? Math.abs(y - p.y0) : Math.abs(x - p.x0);
    if (axis && p.touch && along > across * 1.4) {
      this.phase = 'scroll';
      this.host.scrollBy(axis === 'x' ? before.x - x : before.y - y);
    } else if (this.host.grab(p)) {
      this.phase = 'drag';
      this.pending = true;
    } else this.phase = 'dead';
  }
  up(id: number, x: number, y: number): void {
    if (id !== this.id || this.phase === 'idle') return;
    this.p.x = x;
    this.p.y = y;
    const was = this.phase;
    this.phase = 'idle';
    this.pending = false;
    if (was === 'drag') {
      this.host.dragged(this.p);
      this.host.drop(this.p);
    } else if (was === 'pressed') this.host.tap(this.p);
  }
  cancel(id = this.id): void {
    if (id !== this.id || this.phase === 'idle') return;
    const was = this.phase;
    this.phase = 'idle';
    this.pending = false;
    if (was === 'drag') this.host.abort();
  }
  /** 끌던 것을 손에서 뗀다. 남은 움직임과 떼기는 아무 일도 하지 않는다 */
  release(): void {
    if (this.phase === 'drag') this.phase = 'dead';
    this.pending = false;
  }
  /** 프레임마다: 밀린 움직임을 한 번에, 오래 누름 */
  tick(now: number): void {
    if (this.phase === 'drag' && this.pending) {
      this.pending = false;
      this.host.dragged(this.p);
    }
    if (this.phase === 'pressed' && now - this.t0 >= LONG_MS && this.host.long(this.p)) this.phase = 'dead';
  }
  /** 끄는 물건이 바뀌어서 같은 자리라도 다시 맞춰야 할 때 */
  refresh(): void {
    if (this.phase === 'drag') this.pending = true;
  }
  rotate(dir: 1 | -1): boolean {
    if (this.phase !== 'drag') return false;
    this.host.rotate(dir);
    this.pending = true;
    return true;
  }
}

/** root 의 포인터 이벤트를 잇는다. 돌려주는 함수를 부르면 끊는다 */
export function bindPointer(root: HTMLElement, track: PointerTrack, host: PointerHost, first: (target: HTMLElement) => void): () => void {
  const off: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o: AddEventListenerOptions = {}) => {
    root.addEventListener(t, f, o);
    off.push(() => root.removeEventListener(t, f, o));
  };
  let wheel = 0;
  on('pointerdown', (e) => {
    first(e.target as HTMLElement);
    if (e.button !== 0) return;
    const el = e.target as HTMLElement;
    // 버튼·창은 제 클릭으로 처리한다
    if (el.closest('button:not([data-tray]), .g-pop, .g-veil')) return;
    const tray = el.closest<HTMLElement>('[data-tray]');
    if (!track.down(e.pointerId, e.clientX, e.clientY, tray ? Number(tray.dataset.tray) : null, e.pointerType !== 'mouse', performance.now())) return;
    e.preventDefault();
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* 이미 떨어진 포인터 */
    }
  });
  on('pointermove', (e) => {
    // 왼쪽을 누른 채 오른쪽을 누르면 pointerdown 이 아니라 pointermove 로 온다
    if (e.button === 2 && e.buttons & 2 && track.rotate(1)) return;
    if (track.active === null) host.hover(e.clientX, e.clientY);
    else track.move(e.pointerId, e.clientX, e.clientY);
  });
  on('pointerup', (e) => track.up(e.pointerId, e.clientX, e.clientY));
  on('pointercancel', (e) => track.cancel(e.pointerId));
  on('lostpointercapture', (e) => track.cancel(e.pointerId));
  on('contextmenu', (e) => e.preventDefault());
  on('wheel', (e) => {
    const px = e.deltaMode === 0 ? 1 : 40;
    if (!track.dragging) {
      // 넘친 트레이는 휠로 민다. 가로로 넘쳤어도 보통 휠은 세로로만 온다
      if (!host.scrollAxis() || !(e.target as HTMLElement).closest('.g-tray')) return;
      e.preventDefault();
      return host.scrollBy((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * px);
    }
    e.preventDefault();
    // 트랙패드는 잘게 온다
    wheel += e.deltaY * px;
    if (Math.abs(wheel) < 40) return;
    track.rotate(wheel > 0 ? 1 : -1);
    wheel = 0;
  }, { passive: false });
  return () => off.forEach((f) => f());
}
