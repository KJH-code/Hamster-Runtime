import { describe, expect, it } from 'vitest';
import { buildFixed } from '../src/core/level';
import { evaluate } from '../src/core/live';
import { fits } from '../src/core/reach';
import type { LiveEvent } from '../src/core/contract';
import { DEMOS } from '../src/game/demos';

const play = (key: string, scene = 0) => {
  const level = DEMOS[key]!.scenes[scene]!.level;
  return evaluate(buildFixed(level).board, level);
};
const events = (key: string, scene = 0, ham = 0): LiveEvent['t'][] => play(key, scene).hams[ham]!.steps.flatMap((s) => s.events.map((e) => e.t));

describe('시연 창: 실제 엔진으로 그 요소가 작동한다', () => {
  it('맡은 이름이 모두 있다', () => {
    expect(Object.keys(DEMOS).sort()).toEqual('big brave cannon cat eave gear lift motor plug sensor sorter switch tiny tramp warp'.split(' '));
  });
  it('마지막 장면은 모두 집에 간다', () => {
    for (const [k, d] of Object.entries(DEMOS)) expect(play(k, d.scenes.length - 1).cleared, k).toBe(true);
  });
  it('요소마다 제 일이 일어난다', () => {
    expect(events('tramp')).toContain('bounce');
    expect(events('cannon')).toContain('fire');
    expect(events('warp')).toContain('warp');
    expect(events('sensor')).toContain('sensor');
    expect(events('big')).toContain('pop');
    expect(events('brave')).toContain('shoo');
    expect(events('tiny', 0, 0)).not.toContain('sensor');
    expect(events('tiny', 0, 1)).toContain('sensor');
    expect(play('plug', 0).hams[0]!.why).toBe('junction');
    expect(play('cat', 0).hams[0]!.why).toBe('cat');
    expect(play('sorter').hams.map((h) => h.bin)).toEqual([0, 1]);
    expect(new Set(play('switch').hams.map((h) => h.bin)).size).toBe(2);
  });
  it('손에 든 블록은 막히지 않는 길로 한 칸씩 간다', () => {
    for (const k of ['lift', 'eave']) {
      const { level, held } = DEMOS[k]!.scenes[0]!;
      const { board } = buildFixed(level);
      held!.path.forEach(([x, y], i) => {
        expect(fits(board, held!.id, { r: held!.r, x, y }), `${k} ${i}`).toBe(true);
        const p = held!.path[i - 1];
        if (p) expect(Math.abs(p[0] - x) + Math.abs(p[1] - y)).toBe(1);
      });
    }
  });
});
