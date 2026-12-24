import { describe, expect, it } from 'vitest';
import { SHOP } from '../src/data/shop';
import { SAVE_KEY, applyBuy, applyClear, createStore, emptySave, mergeSave, parseSave, wallet, type StorageLike } from '../src/shell/save';

const clear = (levelId: string, seeds: number[], extra: Partial<Parameters<typeof applyClear>[1]> = {}) => ({
  levelId,
  seeds,
  pieces: 5,
  crown: false,
  ms: 1000,
  hinted: false,
  ...extra,
});

function fakeStorage(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init));
  const s = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  return { map, s: s as StorageLike };
}

describe('상점', () => {
  it('값 합계 164 (씨앗 108개로 3분의 2)', () => {
    expect(SHOP.reduce((n, i) => n + i.price, 0)).toBe(164);
    expect(SHOP.filter((i) => i.kind === 'hat')).toHaveLength(10);
  });
});

describe('읽기', () => {
  it('없음 · 깨진 JSON · 옛 버전 · 새 버전', () => {
    expect(parseSave(null).status).toBe('empty');
    for (const raw of ['{', '', 'null', '[]', '3', '{"best":{"a":1}}', '{"v":1,"levels":{}}']) {
      expect(parseSave(raw)).toEqual({ data: emptySave(), status: 'broken' });
    }
    expect(parseSave('{"v":3}').status).toBe('newer');
  });
  it('이상한 값은 버린다', () => {
    const { data } = parseSave(
      JSON.stringify({
        v: 2,
        levels: { a: { cleared: 1, seeds: [0, 0, 2, 7, 'x'], bestPieces: -1, bestMs: 'n' }, b: 5 },
        owned: ['hat:cap', 'hat:nope', 3],
        look: { hat: 'crown', skin: 'ice', room: 'x' },
        settings: { sound: 'no', calm: true },
        bonus: -5,
        used: 2.9,
        made: [null, { id: 'm', code: 'c' }],
      }),
    );
    expect(data.levels).toEqual({ a: { cleared: false, seeds: [0, 2], bestPieces: null, crown: false, bestMs: null, hinted: false } });
    expect(data.owned).toEqual(['hat:cap']);
    // 안 산 것은 입을 수 없다
    expect(data.look).toEqual({ hat: null, skin: 'wood', room: 'den' });
    expect(data.settings).toEqual({ sound: true, calm: true, preview: true });
    expect([data.bonus, data.used]).toEqual([0, 2]);
    expect(data.made).toEqual([{ id: 'm', code: 'c', name: '', at: 0 }]);
  });
});

describe('기록과 지갑', () => {
  it('씨앗은 처음 먹은 것만, 기록은 더 좋은 쪽', () => {
    const d = emptySave();
    applyClear(d, clear('1-1', [0, 1], { pieces: 6, ms: 900, hinted: true }));
    applyClear(d, clear('1-1', [1, 2], { pieces: 8, ms: 500, crown: true }));
    expect(d.levels['1-1']).toEqual({ cleared: true, seeds: [0, 1, 2], bestPieces: 6, crown: true, bestMs: 500, hinted: false });
    expect(wallet(d)).toBe(3);
  });
  it('지갑 = 레벨 씨앗 + 모드가 준 것 - 쓴 것', () => {
    const d = emptySave();
    applyClear(d, clear('1-1', [0, 1, 2]));
    d.bonus = 10;
    d.used = 4;
    expect(wallet(d)).toBe(9);
    expect(applyBuy(d, 'hat:straw')).toBe(true); // 8
    expect(wallet(d)).toBe(1);
    expect(applyBuy(d, 'hat:straw')).toBe(false); // 이미 있음
    expect(applyBuy(d, 'hat:flower')).toBe(false); // 3, 모자람
    expect(applyBuy(d, 'skin:wood')).toBe(false); // 처음부터
    expect(applyBuy(d, 'hat:none')).toBe(false);
    expect(wallet(d)).toBe(1);
  });
});

describe('여러 탭', () => {
  it('씨앗·클리어·산 것은 합집합, 차림은 나중 쪽', () => {
    const a = emptySave();
    const b = emptySave();
    applyClear(a, clear('1-1', [0]));
    applyClear(b, clear('1-1', [2], { pieces: 3 }));
    applyClear(b, clear('1-2', [1]));
    a.owned = ['hat:cap'];
    b.owned = ['skin:ice'];
    a.look.hat = 'cap';
    const m = mergeSave(a, b);
    expect(m.levels['1-1']!.seeds).toEqual([0, 2]);
    expect(m.levels['1-1']!.bestPieces).toBe(3);
    expect(Object.keys(m.levels)).toEqual(['1-1', '1-2']);
    expect(m.owned).toEqual(['hat:cap', 'skin:ice']);
    expect(m.look.hat).toBeNull();
  });
  it('지운 만든 레벨과 처음부터는 되살아나지 않는다', () => {
    const a = emptySave();
    a.made = [{ id: 'm', name: '', code: 'c', at: 0 }];
    applyClear(a, clear('1-1', [0]));
    const b = emptySave();
    b.gone = ['m'];
    expect(mergeSave(a, b).made).toEqual([]);
    const reset = emptySave();
    reset.epoch = 1;
    expect(mergeSave(reset, a).levels).toEqual({});
    expect(mergeSave(a, reset).levels).toEqual({});
  });
  it('두 탭이 번갈아 써도 서로 지우지 않는다', () => {
    const { s, map } = fakeStorage();
    const one = createStore(() => s);
    const two = createStore(() => s);
    one.get();
    two.get();
    one.update((d) => applyClear(d, clear('1-1', [0, 1, 2])));
    two.update((d) => applyClear(d, clear('1-2', [0, 1, 2])));
    expect(one.update((d) => applyBuy(d, 'hat:cap'))).toBe(true);
    // 다른 탭은 이미 쓴 씨앗을 다시 쓰지 못한다
    expect(two.update((d) => applyBuy(d, 'hat:acorn'))).toBe(false);
    const saved = parseSave(map.get(SAVE_KEY)!).data;
    expect(Object.keys(saved.levels).sort()).toEqual(['1-1', '1-2']);
    expect(wallet(saved)).toBe(1);
  });
});

describe('저장소 실패', () => {
  it('저장소가 없거나 던져도 메모리로 동작', () => {
    for (const storage of [() => null, () => { throw new Error('denied'); }]) {
      const st = createStore(storage);
      st.update((d) => applyClear(d, clear('1-1', [0])));
      expect(st.get().levels['1-1']!.cleared).toBe(true);
    }
  });
  it('쓰기 실패 뒤에는 메모리의 설정이 이긴다', () => {
    const { s } = fakeStorage({ [SAVE_KEY]: JSON.stringify(emptySave()) });
    const st = createStore(() => ({ getItem: s.getItem, setItem: () => { throw new Error('quota'); } }));
    st.update((d) => void (d.settings.sound = false));
    expect(st.get().settings.sound).toBe(false);
  });
  it('깨진 저장은 백업하고, 새 버전 저장은 덮지 않는다', () => {
    const broken = fakeStorage({ [SAVE_KEY]: '{oops' });
    createStore(() => broken.s).update((d) => void d);
    expect(broken.map.get(`${SAVE_KEY}:broken`)).toBe('{oops');
    const newer = fakeStorage({ [SAVE_KEY]: '{"v":9}' });
    createStore(() => newer.s).update((d) => void (d.bonus = 1));
    expect(newer.map.get(SAVE_KEY)).toBe('{"v":9}');
  });
});
