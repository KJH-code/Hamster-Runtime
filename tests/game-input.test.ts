import { beforeEach, describe, expect, it } from 'vitest';
import { ARR, DAS, KeyInput, RESET_HOLD, type KeyAction } from '../src/game/input-key';
import { LONG_MS, PointerTrack, type PointerHost } from '../src/game/input-pointer';

describe('키보드', () => {
  let log: KeyAction[];
  let k: KeyInput;
  beforeEach(() => {
    log = [];
    k = new KeyInput((a) => log.push(a));
  });
  const arrows = () => log.filter((a) => a.t === 'arrow').length;

  it('누르는 즉시 한 번, 150ms 뒤부터 40ms 마다', () => {
    k.down('ArrowLeft', {}, false, 0);
    expect(arrows()).toBe(1);
    k.tick(DAS - 1);
    expect(arrows()).toBe(1);
    k.tick(DAS);
    expect(arrows()).toBe(2);
    k.tick(DAS + ARR - 1);
    expect(arrows()).toBe(2);
    k.tick(DAS + ARR);
    expect(arrows()).toBe(3);
  });
  it('프레임이 늦어도 지난 시간만큼 간다', () => {
    k.down('ArrowRight', {}, false, 0);
    k.tick(DAS + ARR * 3);
    expect(arrows()).toBe(1 + 4);
  });
  it('운영체제의 반복은 무시하고, 떼면 멈춘다', () => {
    k.down('ArrowLeft', {}, false, 0);
    k.down('ArrowLeft', {}, true, 30);
    expect(arrows()).toBe(1);
    k.up('ArrowLeft');
    k.tick(1000);
    expect(arrows()).toBe(1);
  });
  it('반대쪽을 누르면 나중 것만 반복한다. 위(회전)는 반복하지 않는다', () => {
    k.down('ArrowLeft', {}, false, 0);
    k.down('ArrowRight', {}, false, 10);
    k.tick(DAS + 10);
    expect(log.at(-1)).toMatchObject({ dir: 'right', repeat: true });
    k.clear();
    log.length = 0;
    k.down('ArrowUp', {}, false, 0);
    k.tick(2000);
    expect(arrows()).toBe(1);
  });
  it('포커스를 잃으면 눌린 키를 잊는다', () => {
    k.down('ArrowLeft', {}, false, 0);
    k.down('KeyR', {}, false, 0);
    k.clear();
    k.tick(5000);
    expect(arrows()).toBe(1);
    expect(log.some((a) => a.t === 'reset')).toBe(false);
    expect(log.at(-1)).toEqual({ t: 'resetHold', k: 0 });
  });
  it('R 은 0.4초 꾹 눌러야 처음부터, 한 번만', () => {
    k.down('KeyR', {}, false, 0);
    k.tick(RESET_HOLD - 1);
    expect(log.some((a) => a.t === 'reset')).toBe(false);
    k.tick(RESET_HOLD);
    k.tick(RESET_HOLD + 900);
    expect(log.filter((a) => a.t === 'reset')).toHaveLength(1);
    log.length = 0;
    k.up('KeyR');
    k.down('KeyR', {}, false, 2000);
    k.up('KeyR');
    k.tick(5000);
    expect(log.some((a) => a.t === 'reset')).toBe(false);
  });
  it('나머지 키', () => {
    const one = (code: string, mods = {}) => {
      log.length = 0;
      const used = k.down(code, mods, false, 0);
      return used ? log[0] : null;
    };
    expect(one('Digit1')).toEqual({ t: 'digit', n: 1 });
    expect(one('Numpad9')).toEqual({ t: 'digit', n: 9 });
    expect(one('Digit0')).toBeNull();
    expect(one('KeyQ')).toEqual({ t: 'cycle', dir: -1 });
    expect(one('KeyX')).toEqual({ t: 'rotate', dir: 1 });
    expect(one('KeyZ')).toEqual({ t: 'rotate', dir: -1 });
    expect(one('KeyZ', { ctrl: true })).toEqual({ t: 'undo' });
    expect(one('KeyZ', { ctrl: true, shift: true })).toEqual({ t: 'redo' });
    expect(one('KeyY', { ctrl: true })).toEqual({ t: 'redo' });
    expect(one('Backspace')).toEqual({ t: 'undo' });
    expect(one('Backspace', { shift: true })).toEqual({ t: 'redo' });
    expect(one('KeyR', { ctrl: true })).toBeNull(); // 새로 고침은 브라우저 것
    expect(one('Tab')).toEqual({ t: 'mode' });
    expect(one('Slash')).toEqual({ t: 'help' });
    expect(one('F5')).toBeNull();
  });
});

describe('포인터', () => {
  let log: string[];
  let axis: 'x' | 'y' | null;
  let can: boolean;
  let t: PointerTrack;
  beforeEach(() => {
    log = [];
    axis = null;
    can = true;
    const host: PointerHost = {
      press: () => true,
      grab: () => (log.push('grab'), can),
      dragged: (p) => log.push(`drag ${p.x},${p.y}`),
      drop: () => log.push('drop'),
      tap: () => log.push('tap'),
      long: () => (log.push('long'), true),
      abort: () => log.push('abort'),
      rotate: (d) => log.push(`rotate ${d}`),
      scrollAxis: () => axis,
      scrollBy: (d) => log.push(`scroll ${d}`),
      hover: () => undefined,
    };
    t = new PointerTrack(host);
  });
  it('8px 미만이면 탭', () => {
    t.down(1, 0, 0, 0, false, 0);
    t.move(1, 7, 0);
    t.up(1, 7, 0);
    expect(log).toEqual(['tap']);
  });
  it('손에서 떼어 내면 남은 움직임과 떼기는 아무 일도 없다', () => {
    t.down(1, 0, 0, 0, false, 0);
    t.move(1, 20, 0);
    t.release();
    log.length = 0;
    t.move(1, 40, 0);
    t.tick(5000);
    t.up(1, 40, 0);
    expect(log).toEqual([]);
    t.down(1, 0, 0, 0, false, 6000);
    t.up(1, 0, 0);
    expect(log).toEqual(['tap']);
  });
  it('8px 부터 끌기. 움직임은 프레임마다 한 번, 놓을 때 마지막 자리까지', () => {
    t.down(1, 0, 0, 0, false, 0);
    t.move(1, 8, 0);
    t.move(1, 20, 5);
    t.move(1, 30, 9);
    expect(log).toEqual(['grab']);
    t.tick(16);
    t.move(1, 40, 9);
    t.up(1, 41, 9);
    expect(log).toEqual(['grab', 'drag 30,9', 'drag 41,9', 'drop']);
  });
  it('두 번째 손가락은 무시한다', () => {
    t.down(1, 0, 0, 0, true, 0);
    expect(t.down(2, 50, 50, 1, true, 5)).toBe(false);
    t.move(2, 90, 90);
    t.up(2, 90, 90);
    expect(log).toEqual([]);
    t.move(1, 0, 20);
    t.up(1, 0, 20);
    expect(log.at(-1)).toBe('drop');
  });
  it('끊기면(pointercancel, 포커스 잃음) 되돌리고, 놓지 않는다', () => {
    t.down(1, 0, 0, 0, true, 0);
    t.move(1, 0, 20);
    t.cancel();
    t.up(1, 0, 20);
    expect(log).toEqual(['grab', 'abort']);
    t.down(1, 0, 0, 0, true, 0);
    t.cancel();
    expect(log).toEqual(['grab', 'abort']);
  });
  it('집지 못했으면 아무 일도 없다', () => {
    can = false;
    t.down(1, 0, 0, null, false, 0);
    t.move(1, 30, 0);
    t.move(1, 60, 0);
    t.up(1, 60, 0);
    expect(log).toEqual(['grab']);
  });
  it('오래 누르면 한 번만 알리고, 떼도 탭이 아니다', () => {
    t.down(1, 0, 0, 3, true, 0);
    t.tick(LONG_MS - 1);
    expect(log).toEqual([]);
    t.tick(LONG_MS);
    t.tick(LONG_MS + 50);
    t.up(1, 0, 0);
    expect(log).toEqual(['long']);
  });
  it('넘치는 트레이: 따라 밀면 스크롤, 밖으로 빼면 집기', () => {
    axis = 'x';
    t.down(1, 100, 0, 0, true, 0);
    t.move(1, 80, 2);
    t.move(1, 70, 3);
    expect(log).toEqual(['scroll 20', 'scroll 10']);
    t.move(1, 68, -50);
    expect(log.at(-1)).toBe('grab');
    t.up(1, 68, -90);
    expect(log.at(-1)).toBe('drop');
    log.length = 0;
    t.down(1, 100, 0, 0, true, 0);
    t.move(1, 100, -12);
    expect(log).toEqual(['grab']);
  });
  it('회전은 끄는 중에만', () => {
    expect(t.rotate(1)).toBe(false);
    t.down(1, 0, 0, 0, false, 0);
    t.move(1, 20, 0);
    expect(t.rotate(-1)).toBe(true);
    expect(log.at(-1)).toBe('rotate -1');
  });
});
