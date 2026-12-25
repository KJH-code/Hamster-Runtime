/** 판 화면의 작은 DOM 도우미와 아이콘 */
type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) if (c) e.append(c);
  return e;
}
export function btn(cls: string, label: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const b = el('button', cls, ...children);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.addEventListener('click', onClick);
  return b;
}

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  sound: '<path d="M3 9.500h3.500L12 5v14l-5.500-4.500H3z" fill="currentColor"/><path d="M16 9q2.500 3 0 6M19 6.500q4.500 5.500 0 11"/>',
  mute: '<path d="M3 9.500h3.500L12 5v14l-5.500-4.500H3z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>',
  help: '<path d="M8.500 9a3.600 3.600 0 1 1 5.200 3.200c-1.200.6-1.700 1.300-1.700 2.600"/><path d="M12 19v.1"/>',
  undo: '<path d="M8.500 4.500L4 9l4.500 4.500"/><path d="M4.500 9H14a5.300 5.300 0 0 1 0 10.600H9"/>',
  redo: '<path d="M15.500 4.500L20 9l-4.500 4.500"/><path d="M19.500 9H10a5.300 5.300 0 0 0 0 10.600h5"/>',
  reset: '<path d="M5.200 12a7 7 0 1 0 2.300-5.200"/><path d="M7.500 2.500v4.600h4.600"/>',
  hint: '<path d="M12 3a6 6 0 0 0-3.300 11c.6.5.8 1 .8 2h5c0-1 .2-1.500.8-2A6 6 0 0 0 12 3z"/><path d="M10 20h4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  eye: '<path d="M2.500 12Q12 3 21.500 12Q12 21 2.500 12z"/><circle cx="12" cy="12" r="2.600" fill="currentColor"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
} as const;
export type IconName = keyof typeof ICONS;
export function icon(name: IconName): HTMLElement {
  const s = el('span', 'g-ic');
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return s;
}
/** 그림 칸. draw 는 CSS px 좌표로 */
export function canvas(cls: string): HTMLCanvasElement {
  const c = el('canvas', cls);
  c.setAttribute('aria-hidden', 'true');
  return c;
}
/** 캔버스를 그리는 배율. 브라우저를 확대·축소하면 바뀐다 */
export const ratio = (): number => Math.min(2, window.devicePixelRatio || 1);
export function paintCanvas(cv: HTMLCanvasElement, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
  const dpr = ratio();
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (cv.width !== W || cv.height !== H) {
    cv.width = W;
    cv.height = H;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  }
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  draw(ctx);
}
export const keycap = (label: string, cls = ''): HTMLElement => el('kbd', `g-key ${cls}`, label);
