import { describe, expect, it } from 'vitest';
import { rngFrom } from '../src/core/daily';
import { solves, without } from '../src/core/daily2';
import * as R from '../src/core/rogue2';
import { verifyLevel } from '../src/core/verify';

/** 참조 풀이대로 깨고 보상을 고르며 floors 층을 간다 */
function auto(seed: string, floors: number) {
  let st = R.newRun(seed);
  const pick = rngFrom(`${seed}-pick`);
  const log: string[] = [];
  let slowest = 0;
  for (let i = 0; i < floors; i++) {
    const t = performance.now();
    const floor = R.floorLevel(st);
    slowest = Math.max(slowest, performance.now() - t);
    const l = floor.level;
    const where = `${seed} ${st.floor}층`;
    expect(verifyLevel(l).error, where).toBeNull();
    for (const m of l.solution!.minos) expect(st.minos, where).toContain(m.id);
    for (const p of l.solution!.parts) expect(st.parts, where).toContain(p.type);
    // 특별한 규칙이 나온 층은 그 규칙이 실제로 쓰인다
    if (l.queue.some((q) => q.kind)) expect(solves(without(l, 'kinds')), where).toBe(false);
    if (l.cats?.length) expect(st.floor, where).toBeGreaterThanOrEqual(4);
    const spent = R.layoutPrice(l.solution!, R.priceOf(st));
    expect(spent, where).toBeLessThanOrEqual(floor.money);
    log.push(JSON.stringify(l), String(floor.money));
    st = R.clearFloor(st, floor.money, spent, 3);
    expect(R.parseRun(JSON.parse(JSON.stringify(st))), where).toEqual(st);
    st = R.pickReward(st, Math.floor(pick() * st.offer.length));
  }
  return { st, log, slowest };
}

describe('끝없는 굴', () => {
  it('20층 × 3런이 만들어지고 검증을 통과한다', () => {
    let slowest = 0;
    for (const seed of ['a', 'b', 'c']) {
      const run = auto(seed, 20);
      expect(run.st.cleared).toBe(20);
      expect(R.seedReward(run.st)).toBe(6);
      slowest = Math.max(slowest, run.slowest);
    }
    console.log(`층 최대 생성 시간 ${Math.round(slowest)}ms`);
  }, 120_000);

  it('같은 씨앗, 같은 선택이면 같은 런', () => {
    const a = auto('same', 8);
    const b = auto('same', 8);
    expect(b.log).toEqual(a.log);
    expect(b.st).toEqual(a.st);
  }, 60_000);

  it('돈: 남은 돈 + 씨앗당 1원, 유물', () => {
    const st = R.newRun('m');
    expect(R.walletAfter(st, 10, 4, 2)).toBe(8);
    expect(R.walletAfter(st, 3, 9, 0)).toBe(0);
    expect(R.walletAfter({ ...st, relics: ['pouch'] }, 10, 4, 3)).toBe(12);
    expect(R.walletAfter({ ...st, relics: ['piggy', 'allowance'] }, 10, 0, 0)).toBe(14);
    expect(R.priceOf({ ...st, relics: ['hollow', 'mole'] })('O-empty')).toBe(0);
    expect(R.priceOf({ ...st, relics: ['mole'] })('warp')).toBe(0);
    expect(R.priceOf(st)('I-tube')).toBe(2);
  });

  it('보상을 다 모은 뒤에도 계속 내려간다', () => {
    let st = R.newRun('deep');
    for (let i = 0; i < 40; i++) {
      st = R.clearFloor(st, 10, 5, 3);
      expect(st.phase, `${i + 1}층`).toBe(st.offer.length ? 'reward' : 'play');
      if (st.phase === 'reward') st = R.pickReward(st, i % st.offer.length);
      expect(R.parseRun(JSON.parse(JSON.stringify(st)))).toEqual(st);
    }
    expect(st).toMatchObject({ floor: 41, cleared: 40, phase: 'play', offer: [] });
    const { level } = R.floorLevel(st);
    expect(verifyLevel(level).error).toBeNull();
  }, 30_000);
  it('고를 것 없는 보상 단계로 저장돼 있으면 그 층부터 이어 한다', () => {
    const st = { ...R.newRun('x'), floor: 5, phase: 'reward' as const, offer: [] };
    expect(R.parseRun(st)).toEqual({ ...st, phase: 'play' });
    expect(R.parseRun({ ...st, lives: 0 })).toBeNull();
  });

  it('층 포기는 목숨 하나, 다 쓰면 끝', () => {
    let st = R.newRun('s');
    st = R.skipFloor(R.skipFloor(st));
    expect(st).toMatchObject({ floor: 3, lives: 1, phase: 'play' });
    expect(R.skipFloor(st)).toMatchObject({ lives: 0, phase: 'over' });
  });

  it('깨진 저장은 버린다', () => {
    const ok = R.newRun('x');
    expect(R.parseRun(ok)).toEqual(ok);
    for (const broken of [
      null,
      'x',
      [],
      { ...ok, v: 1 },
      { ...ok, floor: 0 },
      { ...ok, floor: 1.5 },
      { ...ok, wallet: -1 },
      { ...ok, lives: 0 },
      { ...ok, minos: ['nope'] },
      { ...ok, minos: ['O-empty'] },
      { ...ok, parts: ['laser'] },
      { ...ok, relics: ['nope'] },
      { ...ok, offer: [{ kind: 'mino', id: 'nope' }] },
      { ...ok, offer: [null] },
      { ...ok, phase: 'win' },
    ])
      expect(R.parseRun(broken), JSON.stringify(broken)).toBeNull();
    expect(R.parseRogue(undefined)).toEqual({ run: null, best: 0 });
    expect(R.parseRogue({ run: 1, best: -3 })).toEqual({ run: null, best: 0 });
    expect(R.parseRogue({ run: ok, best: 7 })).toEqual({ run: ok, best: 7 });
  });
});
