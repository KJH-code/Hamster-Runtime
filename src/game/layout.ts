/**
 * 화면 크기 → 판·정보판·트레이 자리와 칸 크기. 순수 함수.
 * 판 덩어리 = 위 투입구 한 칸 + 판 + 집 두 칸 + 아래 막대, 양옆 기둥.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface GameLayout {
  mode: 'wide' | 'tall';
  /** 한 칸 (px) */
  cell: number;
  /** 판의 칸 (0,0) 왼쪽 위 */
  x: number;
  y: number;
  /** 기둥 폭, 아래 막대 높이 (칸 단위) */
  post: number;
  bar: number;
  /** 투입구부터 아래 막대까지 */
  frame: Rect;
  info: Rect;
  tray: Rect;
}

/** 판 위 투입구 자리 (칸) */
export const HOPPER_ROWS = 1.05;
/** 판 아래 집 자리 (칸) */
export const HOUSE_ROWS = 2;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** dpr = 화면 배율. 칸과 판 자리를 기기 px 에 맞춘다 */
export function computeLayout(W: number, H: number, w: number, h: number, dpr = 1): GameLayout {
  return W < H ? tall(W, H, w, h, dpr) : wide(W, H, w, h, dpr);
}

function place(area: Rect, w: number, h: number, post: number, bar: number, mode: GameLayout['mode'], dpr: number) {
  const cols = w + post * 2;
  const rows = HOPPER_ROWS + h + HOUSE_ROWS + bar;
  // 기기 px 로 정수여야 칸 사이에 실금이 안 보인다 (윈도우 배율 125% 처럼 dpr 이 정수가 아닐 때도)
  const cell = Math.max(4, Math.floor(Math.min(area.w / cols, area.h / rows) * dpr) / dpr);
  const fw = cols * cell;
  const fh = rows * cell;
  const x = Math.round((area.x + (area.w - fw) / 2 + post * cell) * dpr) / dpr;
  const y = Math.round((area.y + (area.h - fh) / 2 + HOPPER_ROWS * cell) * dpr) / dpr;
  return { mode, cell, post, bar, x, y, frame: { x: x - post * cell, y: y - HOPPER_ROWS * cell, w: fw, h: fh } };
}

function wide(W: number, H: number, w: number, h: number, dpr: number): GameLayout {
  const pad = clamp(H * 0.014, 4, 14);
  const gap = clamp(W * 0.014, 6, 22);
  const sideMin = clamp(W * 0.21, 130, 300);
  const post = H < 500 ? 0.4 : 0.6;
  const area = { x: sideMin + gap * 2, y: pad, w: W - (sideMin + gap * 2) * 2, h: H - pad * 2 };
  const b = place(area, w, h, post, H < 500 ? 0.35 : 0.6, 'wide', dpr);
  const side = Math.min(b.frame.x - gap * 2, 430);
  const top = Math.max(pad, Math.min(b.frame.y + b.cell * 0.3, H * 0.05));
  const height = H - top * 2;
  return {
    ...b,
    info: { x: b.frame.x - gap - side, y: top, w: side, h: height },
    tray: { x: b.frame.x + b.frame.w + gap, y: top, w: side, h: height },
  };
}

function tall(W: number, H: number, w: number, h: number, dpr: number): GameLayout {
  const pad = 6;
  const infoH = 84;
  const min = H < 700 ? 134 : 156;
  const post = 0.32;
  const bar = 0.28;
  const area = (trayH: number): Rect => ({ x: pad, y: infoH + 2, w: W - pad * 2, h: H - infoH - trayH - 8 });
  let trayH = min;
  let b = place(area(trayH), w, h, post, bar, 'tall', dpr);
  // 폭이 모자라 판 위아래가 남으면 트레이를 키운다
  const spare = area(trayH).h - b.frame.h;
  if (spare > 0) {
    trayH = Math.min(250, trayH + spare * 0.6);
    b = place(area(trayH), w, h, post, bar, 'tall', dpr);
  }
  return {
    ...b,
    info: { x: 0, y: 0, w: W, h: infoH },
    tray: { x: 0, y: H - trayH, w: W, h: trayH },
  };
}
