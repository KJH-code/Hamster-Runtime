import { describe, expect, it } from 'vitest';
import type { Level } from '../src/core/level';
import { parseLevel } from '../src/core/level';
import { evaluate } from '../src/core/live';
import { Session, type Wallet } from '../src/core/session';
import { E, S } from '../src/core/types';
import { RULE_MINOS as defs } from './fixtures/minos';
import sample from './fixtures/level2.json';
import { live } from './helpers';

const game = (lv: Level, wallet?: Wallet) => new Session(lv, { defs, wallet });
const example = () => parseLevel(structuredClone(sample));
/** 블록의 왼쪽 위 상자를 (x) 에 맞춰 떨어뜨린다 */
function dropAt(s: Session, id: string, r: number, x: number) {
  expect(s.hold(id, r)).toEqual({ ok: true });
  expect(s.moveHeld(x - s.held!.x, 0)).toEqual({ ok: true });
  const res = s.drop();
  return res;
}
const uidAt = (s: Session, x: number, y: number) => s.board.owner[s.board.idx(x, y)]!;

describe('놓기', () => {
  it('집어서 옮기고 놓으면 결과가 바로 바뀐다. 클리어까지', () => {
    const s = game(example());
    expect(s.result).toMatchObject({ cleared: false, home: 0 });
    expect(s.tray()[0]).toEqual({ type: 'mino', id: 'O-empty', left: 1 });
    expect(s.hold('O-empty')).toEqual({ ok: true });
    expect(s.held).toEqual({ defId: 'O-empty', r: 0, x: 3, y: 0 });
    expect(s.tray()[0]).toMatchObject({ left: 0 });
    expect(s.moveHeld(-3, 0).ok).toBe(true);
    expect(s.ghost()).toEqual({ defId: 'O-empty', r: 0, x: 0, y: 6 });
    expect(s.drop()).toEqual({ ok: true });
    expect(s.held).toBeNull();
    expect(s.placePart(0, 6, 'tramp')).toEqual({ ok: true });
    expect(s.result.cleared).toBe(true);
    expect(s.result.seeds.size).toBe(3);
    expect(s.pieces).toBe(2);
    expect(s.spent).toBe(0);
    expect(s.money).toBeNull();
    expect(s.layout()).toEqual(sample.solution);
  });
  it('실패는 이유와 함께, 상태는 그대로', () => {
    const s = game(example());
    for (const r of [s.drop(), s.moveHeld(1, 0), s.rotateHeld(1), s.dragHeld(1, 1), s.undo(), s.redo(), s.hold('T-tube-a'), s.placePart(0, 0, 'plug'), s.placePart(0, 0, 'tramp'), s.placePart(-1, 99, 'tramp'), s.lift(7), s.removePart(0, 0), s.turnPart(0, 0, 1)])
      expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/./) });
    expect(s.pieces).toBe(0);
    expect(s.canUndo).toBe(false);
    s.hold('O-empty');
    const held = { ...s.held! };
    expect(s.moveHeld(-9, 0).ok).toBe(false);
    expect(s.held).toEqual(held);
    expect(s.hold('없는것').ok).toBe(false);
    expect(s.held).toEqual(held);
  });
  it('supply 를 다 쓰면 거부, 적히지 않은 종류는 무제한', () => {
    const s = game(example());
    dropAt(s, 'O-empty', 0, 0);
    expect(s.hold('O-empty')).toMatchObject({ ok: false });
    expect(s.tray().map((t) => t.left)).toEqual([0, null, 1, null, null, null]);
    s.placePart(0, 6, 'tramp');
    expect(s.placePart(1, 6, 'tramp').ok).toBe(false);
    expect(s.partSpots('tramp')).toEqual([]);
  });
  it('판 위로 삐져나오면 못 놓고 손에 남는다', () => {
    const s = game(live(4, 4));
    expect(dropAt(s, 'O-empty', 0, 0).ok).toBe(true);
    expect(dropAt(s, 'O-empty', 0, 0).ok).toBe(true);
    s.hold('O-empty');
    s.moveHeld(-1, 0);
    expect(s.held).toMatchObject({ x: 0, y: -2 });
    expect(s.dropError()).toMatch(/판 위/);
    expect(s.preview()).toBeNull();
    expect(s.drop().ok).toBe(false);
    expect(s.held).toMatchObject({ x: 0, y: -2 });
    expect(s.pieces).toBe(2);
  });
  it('끌기: 갈 수 있는 곳 중 포인터에 가장 가까운 자세. 놓으면 거기서 아래로', () => {
    const s = game(live(8, 8, { fixed: { minos: [{ id: 'I-empty', r: 0, x: 0, y: 3 }], parts: [] } })); // 처마 (0..3,4)
    s.hold('O-tube');
    s.dragHeld(1, 6);
    expect(s.held).toMatchObject({ x: 0, y: 5 });
    expect(s.drop().ok).toBe(true);
    expect(uidAt(s, 0, 7)).not.toBe(0);
  });
  it('고양이 위에 얹히고, 고양이 칸에는 못 놓는다', () => {
    const s = game(live(8, 8, { cats: [{ x: 0, y: 7, look: 'right' }] }));
    dropAt(s, 'O-empty', 0, 0);
    expect(s.layout().minos).toEqual([{ id: 'O-empty', r: 0, x: 0, y: 5 }]);
    expect(s.liftable()).toHaveLength(1);
  });
});

describe('미리보기', () => {
  it('지금 놓으면 처음으로 달라지는 마리의 흔적. 판은 그대로', () => {
    const queue: Level['queue'] = [{ color: 'red', inject: 'left' }, { color: 'red', inject: 'right' }];
    const s = game(live(8, 8, { queue }));
    s.hold('I-tube', 0); // 가로 (0줄)
    s.moveHeld(2, 0); // 열 4~7 → 바닥에 닿아 오른쪽 마리를 막는다
    const before = s.result;
    expect(s.preview()).toMatchObject({ index: 1, why: 'block', blame: { x: 7, y: 7 } });
    expect(s.result).toBe(before);
    expect(s.pieces).toBe(0);
    s.moveHeld(-2, 0); // 열 2~5: 아무도 안 지나간다
    expect(s.preview()).toBeNull();
    s.moveHeld(-2, 0);
    expect(s.preview()).toMatchObject({ index: 0, why: 'block' });
  });
});

describe('무르기 · 다시하기 · 처음부터', () => {
  it('배치와 결과가 되돌아오고 uid 는 그대로', () => {
    const s = game(live(8, 8));
    dropAt(s, 'O-empty', 0, 0);
    const uid = uidAt(s, 0, 7);
    s.placePart(0, 6, 'tramp');
    s.turnPart(0, 6, 1);
    expect(s.result.hams[0]!.why).toBe('edge');
    s.undo();
    expect(s.result.hams[0]!.bin).toBe(1);
    s.undo();
    s.undo();
    expect([s.pieces, s.canUndo, s.canRedo]).toEqual([0, false, true]);
    while (s.canRedo) s.redo();
    expect(uidAt(s, 0, 7)).toBe(uid);
    expect(s.board.partAt(0, 6)).toEqual({ type: 'tramp', dir: -1 });
    expect(s.result).toEqual(evaluate(s.board, s.level));
    s.reset();
    expect([s.pieces, s.canRedo]).toEqual([0, false]);
    s.undo();
    expect(s.pieces).toBe(2);
    s.undo();
    dropAt(s, 'O-empty', 0, 6); // 새 편집을 하면 다시하기는 사라진다
    expect(s.canRedo).toBe(false);
  });
});

describe('집기', () => {
  it('빼면 다른 내 블록이 뜨는 것은 못 집는다. 고정 블록도', () => {
    const s = game(live(8, 8, { fixed: { minos: [{ id: 'O-empty', r: 0, x: 6, y: 6 }], parts: [] } }));
    dropAt(s, 'O-empty', 0, 0); // 바닥
    dropAt(s, 'O-empty', 0, 0); // 그 위
    dropAt(s, 'O-empty', 0, 6); // 고정 블록 위
    const [low, high, onFixed] = [uidAt(s, 0, 7), uidAt(s, 0, 5), uidAt(s, 6, 5)];
    expect(s.liftable()).toEqual([high, onFixed]);
    expect(s.lift(low).ok).toBe(false);
    expect(s.lift(uidAt(s, 6, 7))).toMatchObject({ ok: false, reason: expect.stringContaining('고정') });
    expect(s.lift(high).ok).toBe(true);
    expect(s.liftable()).toContain(low);
  });
  it('받침이 둘이면 하나는 뺄 수 있다', () => {
    const s = game(live(8, 8));
    dropAt(s, 'O-empty', 0, 0);
    dropAt(s, 'O-empty', 0, 2);
    dropAt(s, 'I-empty', 0, 0); // 가로 (0..3,5)
    expect(s.liftable()).toHaveLength(3);
    s.lift(uidAt(s, 0, 7));
    s.letGo();
    expect(s.liftable()).toEqual([uidAt(s, 0, 5)]);
  });
  it('집으면 부품은 사라지고, 옮겨 놓기까지가 무르기 한 번', () => {
    const s = game(live(8, 8));
    dropAt(s, 'O-empty', 0, 0);
    s.placePart(0, 6, 'tramp');
    const uid = uidAt(s, 0, 7);
    expect(s.lift(uid).ok).toBe(true);
    expect(s.held).toEqual({ defId: 'O-empty', r: 0, x: 0, y: 6 });
    expect(s.pieces).toBe(0);
    expect(s.result.hams[0]!.bin).toBe(0);
    expect(s.snapshot().parts).toHaveLength(1); // 저장은 집기 전 배치
    expect(s.layout().minos).toEqual([]);
    expect(s.placePart(0, 0, 'gear').ok).toBe(false);
    s.moveHeld(0, -3);
    s.moveHeld(4, 0);
    s.drop();
    expect(uidAt(s, 4, 7)).toBe(uid);
    expect(s.pieces).toBe(1);
    s.undo();
    expect(uidAt(s, 0, 7)).toBe(uid);
    expect(s.pieces).toBe(2);
  });
  it('집은 채 무르면 제자리로, 내려놓으면 치워진다, 제자리에 놓으면 무르기에 안 남는다', () => {
    const s = game(live(8, 8));
    dropAt(s, 'O-empty', 0, 0);
    const uid = uidAt(s, 0, 7);
    s.lift(uid);
    s.undo();
    expect([s.pieces, s.held]).toEqual([1, null]);
    s.lift(uid);
    s.drop();
    s.lift(uid);
    s.letGo();
    expect(s.pieces).toBe(0);
    s.undo();
    expect(s.pieces).toBe(1);
    s.undo(); // 처음 놓은 것
    expect([s.pieces, s.canUndo]).toEqual([0, false]);
  });
});

/** 열 4: 세로 I 둘, 오른쪽 가로 I (5..8,3). (4,3) = 북·동·남. 왼쪽 받침 O (0,4) */
const junction = () =>
  live(9, 8, {
    fixed: {
      minos: [
        { id: 'I-tube', r: 1, x: 2, y: 0 },
        { id: 'I-tube', r: 1, x: 2, y: 4 },
        { id: 'I-tube', r: 0, x: 5, y: 2 },
        { id: 'O-empty', r: 0, x: 0, y: 4 },
      ],
      parts: [],
    },
  });

describe('부품', () => {
  it('놓을 수 있는 칸, 방향, 치우기', () => {
    const s = game(live(8, 8));
    dropAt(s, 'O-empty', 0, 0);
    const all = [{ x: 0, y: 6 }, { x: 1, y: 6 }, { x: 0, y: 7 }, { x: 1, y: 7 }];
    expect(s.partSpots('motor')).toEqual(all);
    expect(s.partSpots('cannon')).toEqual([]);
    s.placePart(0, 6, 'motor', { dir: -1 });
    expect(s.partSpots('motor')).toEqual(all.slice(1));
    s.turnPart(0, 6, 1);
    expect(s.board.partAt(0, 6)).toEqual({ type: 'motor', dir: 1 });
    expect(s.canEditPart(0, 6)).toBe(true);
    expect(s.canEditPart(0, 7)).toBe(false);
    s.placePart(1, 6, 'gear');
    expect(s.turnPart(1, 6, 1).ok).toBe(false);
    expect(s.removePart(0, 6).ok).toBe(true);
    expect(s.pieces).toBe(2);
  });
  it('스위치·색깔 문: 갈래가 바뀌는 놓기·부품은 거부, 3갈래는 시작 상태만 바뀐다', () => {
    for (const type of ['switch', 'sorter'] as const) {
      const s = game(junction());
      expect(s.partSpots(type)).toEqual([{ x: 4, y: 3 }]);
      s.placePart(4, 3, type);
      expect(s.board.partAt(4, 3)).toMatchObject({ common: E, start: 'A' });
      s.turnPart(4, 3, 1);
      expect(s.board.partAt(4, 3)).toMatchObject({ common: E, start: 'B' });
      s.turnPart(4, 3, 1);
      expect(s.board.partAt(4, 3)).toMatchObject({ common: E, start: 'A' });
      expect(s.placePart(5, 3, 'plug').ok).toBe(false);
      expect(s.partSpots('plug')).not.toContainEqual({ x: 5, y: 3 });
      expect(s.partSpots('plug')).toContainEqual({ x: 8, y: 3 });
      s.hold('I-tube');
      s.moveHeld(-2, 0); // (0..3) 가로 → 받침 위 3행 → (4,3) 의 서쪽 갈래가 생긴다
      expect(s.ghost()).toMatchObject({ x: 0, y: 2 });
      expect(s.dropError()).toMatch(/갈래/);
      expect(s.drop().ok).toBe(false);
      expect(s.held).not.toBeNull();
      expect(s.pieces).toBe(1);
      s.removePart(4, 3);
      expect(s.drop().ok).toBe(true);
      // 4갈래: 공통 북 → 동 → 남 → 서, 갈래마다 A, B
      s.placePart(4, 3, type, { common: E, start: 'B' });
      s.turnPart(4, 3, 1);
      expect(s.board.partAt(4, 3)).toMatchObject({ common: S, start: 'A' });
      s.turnPart(4, 3, -1);
      expect(s.board.partAt(4, 3)).toMatchObject({ common: E, start: 'B' });
      // 갈래를 이루는 블록은 집을 수 없다
      expect(s.liftable()).toEqual([]);
    }
  });
  it('굴 짝 자동: 빈 짝을 먼저 채우고 두 쌍이면 거부', () => {
    const s = game(junction());
    const pairs = () => [...s.board.parts.values()].map((p) => p.pair);
    for (const [x, y] of [[4, 0], [4, 7], [8, 3]] as const) expect(s.placePart(x, y, 'warp').ok).toBe(true);
    expect(pairs()).toEqual([0, 0, 1]);
    s.removePart(4, 0);
    s.placePart(4, 0, 'warp'); // 0 과 1 이 하나씩 → 0 먼저
    expect(s.board.partAt(4, 0)!.pair).toBe(0);
    s.placePart(5, 3, 'warp');
    expect(s.board.partAt(5, 3)!.pair).toBe(1);
    expect(s.placePart(4, 4, 'warp').ok).toBe(false);
    expect(s.partSpots('warp')).toEqual([]);
  });
  it('고정 부품은 못 건드린다', () => {
    const lv = junction();
    lv.fixed!.parts = [{ x: 0, y: 4, type: 'motor', dir: 'cw' }];
    const s = game(lv);
    expect(s.canEditPart(0, 4)).toBe(false);
    expect([s.turnPart(0, 4, 1).ok, s.removePart(0, 4).ok]).toEqual([false, false]);
    expect(s.pieces).toBe(0);
    s.reset();
    expect(s.board.partAt(0, 4)).toBeDefined();
  });
});

describe('지갑', () => {
  const prices = (id: string) => (id === 'tramp' ? 4 : 3);
  it('못 사면 거부, 집으면 (위의 부품 값까지) 환불', () => {
    const s = game(live(8, 8), { money: 8, prices });
    dropAt(s, 'O-empty', 0, 0);
    s.placePart(0, 6, 'tramp');
    expect([s.spent, s.money]).toEqual([7, 1]);
    expect(s.hold('O-empty')).toMatchObject({ ok: false, reason: expect.stringContaining('돈') });
    expect(s.placePart(1, 6, 'tramp').ok).toBe(false);
    s.lift(uidAt(s, 0, 7));
    expect([s.spent, s.money]).toEqual([0, 8]);
    s.drop();
    expect(s.spent).toBe(3);
    s.undo();
    expect(s.spent).toBe(7);
  });
  it('든 뒤에 돈이 떨어지면 놓을 때 거부', () => {
    const s = game(live(8, 8), { money: 8, prices });
    dropAt(s, 'O-empty', 0, 0);
    s.hold('O-empty');
    s.placePart(0, 6, 'tramp');
    expect(s.drop().ok).toBe(false);
    expect(s.held).not.toBeNull();
  });
});

describe('저장과 불러오기', () => {
  it('snapshot → load 왕복, 무를 수 있다', () => {
    const a = game(junction());
    dropAt(a, 'O-empty', 0, 0);
    a.placePart(4, 3, 'sorter', { start: 'B' });
    a.placePart(8, 3, 'warp');
    const saved = JSON.parse(JSON.stringify(a.snapshot()));
    const b = game(junction());
    expect(b.load(saved)).toEqual({ ok: true });
    // 분기점 부품은 마지막에 놓이므로 부품 순서만 다를 수 있다
    expect(b.layout().minos).toEqual(saved.minos);
    expect(b.layout().parts).toHaveLength(2);
    expect(b.layout().parts).toEqual(expect.arrayContaining(saved.parts));
    expect(b.result).toEqual(a.result);
    b.undo();
    expect(b.pieces).toBe(0);
  });
  it('안 맞는 배치는 거부하고 그대로 둔다', () => {
    const s = game(example());
    dropAt(s, 'O-empty', 0, 4);
    const now = s.layout();
    const O = { id: 'O-empty', r: 0, x: 0, y: 6 };
    const none: never[] = [];
    for (const bad of [
      { minos: [O, { ...O, x: 2 }], parts: none }, // 개수 제한
      { minos: [{ ...O, x: 7 }], parts: none }, // 판 밖
      { minos: [{ ...O, id: 'L-tube' }], parts: none },
      { minos: none, parts: [{ x: 0, y: 6, type: 'tramp' as const, dir: 'left' as const }] },
      { minos: none, parts: [{ x: 99, y: 6, type: 'warp' as const, pair: 0 }] },
    ]) {
      expect(s.load(bad).ok).toBe(false);
      expect(s.layout()).toEqual(now);
    }
    expect(s.load({ minos: none, parts: none }).ok).toBe(true);
  });
});
