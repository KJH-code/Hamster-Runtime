/**
 * v2 플레이 상태. 순수 로직 — 게임 화면은 이 객체만 부른다.
 *  - 판이 바뀔 때마다 result 를 다시 계산한다 (실행 버튼 없음)
 *  - 든 블록(held)은 떠 있고, 놓기 = 그 자리에서 곧장 아래로
 *  - 실패는 { ok: false, reason }, 상태는 그대로
 *  - 집어서(lift) 놓기까지가 무르기 한 번. 집은 채 letGo 하면 그 블록은 치워진다
 *  - uid 는 무르기·다시하기를 해도 그대로다. board 객체도 바뀌지 않는다
 */
import { MINOS, type MinoDef } from '../data/minos';
import type { Board, Placed } from './board';
import type { HamTrace, LiveResult, TrayItem, XY } from './contract';
import { brokenSwitch, buildFixed, fromPart, toPart, type Layout, type Level, type LevelPart } from './level';
import { computeLinks } from './links';
import { evaluate } from './live';
import { defaultCommon, isJunctionPart, PART_NAMES, partRuleError, validCommon, WARP_PAIRS, warpCount } from './parts';
import type { Fixed } from './price';
import { dropped, insideBoard, nearest, poseCells, rotated, shift, topPose, type Pose } from './reach';
import { rotateSides, SWITCH_STATES, type Dir, type Part, type PartType, type Sides, type SwitchState } from './types';

export type Result = { ok: true } | { ok: false; reason: string };
const OK: Result = { ok: true };
const fail = (reason: string): Result => ({ ok: false, reason });

export interface Held extends Pose {
  defId: string;
}
export interface Wallet {
  money: number;
  /** 미노 id 또는 부품 종류 → 가격 */
  prices: (id: string) => number;
}
export interface PartOptions {
  /** motor: 1 = 시계, tramp: 1 = 오른쪽 */
  dir?: Dir;
  /** switch·sorter. 생략하거나 못 쓰는 변이면 알아서 고른다 */
  common?: Sides;
  start?: SwitchState;
}

/** 내가 놓은 것 (놓은 순서) */
interface Snapshot {
  minos: { uid: number; defId: string; r: number; x: number; y: number }[];
  parts: [number, Part][];
}

const NOT_HELD = '손에 든 블록이 없다';

export class Session {
  readonly level: Level;
  readonly board: Board;
  /** 손에 든 블록 */
  held: Held | null = null;
  /** 지금 판의 결과 (항상 최신. 든 블록은 판에 없는 것으로 친다) */
  result: LiveResult;
  private readonly defs: MinoDef[];
  private readonly wallet: Wallet | null;
  private readonly fixed: Fixed;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  /** 놓인 블록을 집어 든 상태: 집기 전의 판과 그 블록 */
  private lifted: { before: Snapshot; uid: number } | null = null;
  private previewed: { key: string; result: LiveResult; trace: HamTrace | null } | null = null;

  constructor(level: Level, opts: { wallet?: Wallet; defs?: MinoDef[] } = {}) {
    this.level = level;
    this.defs = opts.defs ?? MINOS;
    this.wallet = opts.wallet ?? null;
    const built = buildFixed(level, this.defs);
    this.board = built.board;
    this.fixed = built.fixed;
    this.result = evaluate(this.board, level);
  }

  // ---------- 상태 ----------
  private mine(): Placed[] {
    return this.board.placed.filter((p) => !this.fixed.minos.has(p.uid));
  }
  private myParts(): [number, Part][] {
    return [...this.board.parts].filter(([i]) => !this.fixed.parts.has(i));
  }
  /** 내가 놓은 블록 + 부품 개수 (든 것은 빼고) */
  get pieces(): number {
    return this.mine().length + this.myParts().length;
  }
  /** 판에 놓은 것의 값. 지갑이 없으면 0 */
  get spent(): number {
    let sum = 0;
    for (const p of this.mine()) sum += this.price(p.defId);
    for (const [, p] of this.myParts()) sum += this.price(p.type);
    return sum;
  }
  /** 남은 돈. 지갑이 없으면 null */
  get money(): number | null {
    return this.wallet ? this.wallet.money - this.spent : null;
  }
  private price(id: string): number {
    return this.wallet ? this.wallet.prices(id) : 0;
  }
  private placedCount(id: string): number {
    return this.mine().filter((p) => p.defId === id).length + this.myParts().filter(([, p]) => p.type === id).length;
  }
  /** 하나 더 놓을 수 없으면 이유 (든 블록은 세지 않는다) */
  private shortage(id: string): string | null {
    const max = this.level.supply?.[id];
    if (max !== undefined && this.placedCount(id) >= max) return '다 썼다';
    if (this.money !== null && this.price(id) > this.money) return '돈이 모자란다';
    return null;
  }

  /** 블록 → 부품 순서. left = 남은 개수 (든 것은 이미 꺼낸 것으로), null = 무제한 */
  tray(): TrayItem[] {
    const left = (id: string): number | null => {
      const max = this.level.supply?.[id];
      return max === undefined ? null : Math.max(0, max - this.placedCount(id) - (this.held?.defId === id ? 1 : 0));
    };
    return [
      ...this.level.allowed.minos.map((id): TrayItem => ({ type: 'mino', id, left: left(id) })),
      ...this.level.allowed.parts.map((id): TrayItem => ({ type: 'part', id, left: left(id) })),
    ];
  }

  // ---------- 스냅샷과 편집 ----------
  private snap(): Snapshot {
    return {
      minos: this.mine().map((p) => ({ uid: p.uid, defId: p.defId, r: p.rot, x: p.x, y: p.y })),
      parts: this.myParts().map(([i, p]) => [i, { ...p }]),
    };
  }
  private restore(s: Snapshot): void {
    for (const [i] of this.myParts()) this.board.parts.delete(i);
    for (const p of this.mine()) this.board.removeUid(p.uid);
    for (const m of s.minos) this.board.placeCells(m.defId, m.r, poseCells(m.defId, m.r, this.defs), m.x, m.y, m.uid);
    for (const [i, p] of s.parts) this.board.parts.set(i, { ...p });
  }
  private refresh(): void {
    this.result = evaluate(this.board, this.level);
  }
  private commit(before: Snapshot): void {
    this.undoStack.push(before);
    this.redoStack = [];
    this.refresh();
  }
  /** 판을 바꾸는 편집 하나. 실패하거나 분기점의 갈래가 바뀌면 원래대로 */
  private edit(change: () => string | null): Result {
    const before = this.snap();
    const error = change() ?? brokenSwitch(this.board);
    if (error) {
      this.restore(before);
      return fail(error);
    }
    this.commit(before);
    return OK;
  }

  get canUndo(): boolean {
    return this.lifted !== null || this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.lifted === null && this.redoStack.length > 0;
  }
  /** 집어 든 블록이 있으면 제자리로. 아니면 마지막 편집을 무른다 (트레이에서 든 블록은 내려놓는다) */
  undo(): Result {
    if (this.lifted) {
      this.restore(this.lifted.before);
    } else {
      const s = this.undoStack.pop();
      if (!s) return fail('무를 것이 없다');
      this.redoStack.push(this.snap());
      this.restore(s);
    }
    this.lifted = null;
    this.held = null;
    this.refresh();
    return OK;
  }
  redo(): Result {
    if (!this.canRedo) return fail('다시 할 것이 없다');
    this.undoStack.push(this.snap());
    this.restore(this.redoStack.pop()!);
    this.held = null;
    this.refresh();
    return OK;
  }
  /** 처음부터 (무를 수 있다) */
  reset(): Result {
    const before = this.lifted?.before ?? this.snap();
    this.held = null;
    this.lifted = null;
    if (before.minos.length + before.parts.length === 0) return OK;
    this.restore({ minos: [], parts: [] });
    this.commit(before);
    return OK;
  }

  /** 내가 놓은 것 (놓은 순서, 참조 풀이와 같은 형식) */
  layout(): Layout {
    const s = this.snap();
    return {
      minos: s.minos.map((m) => ({ id: m.defId, r: m.r, x: m.x, y: m.y })),
      parts: s.parts.map(([i, p]) => fromPart(i % this.board.w, Math.floor(i / this.board.w), p)),
    };
  }
  /** 저장용. 집어 든 블록이 있으면 집기 전의 배치 */
  snapshot(): Layout {
    if (!this.lifted) return this.layout();
    const now = this.snap();
    this.restore(this.lifted.before);
    const out = this.layout();
    this.restore(now);
    return out;
  }
  /** 내 배치를 통째로 바꾼다 (무르기 한 번). 규칙에 안 맞으면 거부 */
  load(layout: Layout): Result {
    const now = this.snap();
    const before = this.lifted?.before ?? now;
    const error = this.loadError(layout);
    if (error) {
      this.restore(now);
      return fail(error);
    }
    this.held = null;
    this.lifted = null;
    this.commit(before);
    return OK;
  }
  private loadError(layout: Layout): string | null {
    this.restore({ minos: [], parts: [] });
    const { allowed } = this.level;
    for (const m of layout.minos) {
      if (!allowed.minos.includes(m.id)) return `${m.id}: 이 판에서 쓸 수 없는 블록`;
      const short = this.shortage(m.id);
      if (short) return `${m.id}: ${short}`;
      if (!this.board.placeCells(m.id, m.r, poseCells(m.id, m.r, this.defs), m.x, m.y)) return `${m.id}: (${m.x},${m.y}) 에 놓을 수 없다`;
    }
    // 분기점의 갈래는 마개·대포·굴까지 놓여야 정해진다
    const last = (p: LevelPart) => (isJunctionPart(p.type) ? 1 : 0);
    for (const lp of [...layout.parts].sort((a, b) => last(a) - last(b))) {
      const error = this.partError(lp.x, lp.y, lp.type);
      if (error) return error;
      const part = toPart(lp, this.board);
      if (part.type === 'warp' && warpCount(this.board, part.pair!) >= 2) return `짝 ${part.pair} 의 굴은 이미 둘이다`;
      if (isJunctionPart(part.type) && !validCommon(part.arms!, part.common!)) return `${PART_NAMES[part.type]}의 공통 갈래가 맞지 않는다`;
      this.board.parts.set(this.board.idx(lp.x, lp.y), part);
    }
    return brokenSwitch(this.board);
  }

  // ---------- 든 블록 ----------
  /** 트레이에서 집는다. 이미 든 것은 내려놓는다 */
  hold(defId: string, r = 0): Result {
    if (!this.level.allowed.minos.includes(defId)) return fail('이 판에서 쓸 수 없는 블록');
    const short = this.shortage(defId);
    if (short) return fail(short);
    const pose = topPose(this.board, defId, r, this.defs);
    if (!pose) return fail('판보다 넓은 블록');
    this.letGo();
    this.held = { defId, ...pose };
    return OK;
  }
  /** 든 블록을 트레이로 돌려보낸다. 판에서 집은 것이면 치운 것이 된다 (무를 수 있다) */
  letGo(): void {
    this.held = null;
    if (!this.lifted) return;
    const { before } = this.lifted;
    this.lifted = null;
    this.commit(before);
  }
  private moveTo(p: Pose | null, reason: string): Result {
    if (!p) return fail(reason);
    this.held = { defId: this.held!.defId, r: p.r, x: p.x, y: p.y };
    return OK;
  }
  /** 한 칸씩 (dx,dy) 만큼. 중간에 막히면 움직이지 않는다 */
  moveHeld(dx: number, dy: number): Result {
    if (!this.held) return fail(NOT_HELD);
    return this.moveTo(shift(this.board, this.held.defId, this.held, dx, dy, this.defs), '막혀 있다');
  }
  /** 1 = 시계, -1 = 반시계 */
  rotateHeld(dir: 1 | -1): Result {
    if (!this.held) return fail(NOT_HELD);
    return this.moveTo(rotated(this.board, this.held.defId, this.held, dir, this.defs), '돌릴 자리가 없다');
  }
  /** 블록 한가운데가 (px,py) (칸 단위 소수) 에 가장 가까운, 갈 수 있는 자세로 */
  dragHeld(px: number, py: number): Result {
    if (!this.held) return fail(NOT_HELD);
    return this.moveTo(nearest(this.board, this.held.defId, this.held, px, py, this.defs), '막혀 있다');
  }
  /** 지금 놓으면 떨어질 자세. 놓을 수 없는 자세일 수도 있다 → dropError */
  ghost(): Held | null {
    return this.held && { defId: this.held.defId, ...dropped(this.board, this.held.defId, this.held, this.defs) };
  }
  /** 고스트 자리에 놓은 판으로 f 를 부르고 되돌린다. 못 놓으면 이유 */
  private withDropped<T>(f: () => T): { error: string } | { value: T } {
    const g = this.ghost();
    if (!g) return { error: NOT_HELD };
    if (!insideBoard(g.defId, g, this.defs)) return { error: '판 위로 삐져나온다' };
    const short = this.shortage(g.defId);
    if (short) return { error: short };
    const p = this.board.placeCells(g.defId, g.r, poseCells(g.defId, g.r, this.defs), g.x, g.y);
    if (!p) return { error: '막혀 있다' };
    const error = brokenSwitch(this.board);
    const out = error ? { error } : { value: f() };
    this.board.removeUid(p.uid);
    return out;
  }
  /** 지금 놓을 수 없으면 이유, 놓을 수 있으면 null */
  dropError(): string | null {
    const r = this.withDropped(() => null);
    return 'error' in r ? r.error : null;
  }
  /** 지금 놓으면 처음으로 달라지는 마리의 흔적. 달라지지 않거나 놓을 수 없으면 null */
  preview(): HamTrace | null {
    const g = this.ghost();
    if (!g) return null;
    const key = `${g.defId},${g.r},${g.x},${g.y}`;
    if (this.previewed?.key === key && this.previewed.result === this.result) return this.previewed.trace;
    const r = this.withDropped(() => evaluate(this.board, this.level));
    const trace = 'error' in r ? null : (r.value.hams.find((h, k) => !sameTrace(h, this.result.hams[k])) ?? null);
    this.previewed = { key, result: this.result, trace };
    return trace;
  }
  drop(): Result {
    const g = this.ghost();
    if (!g) return fail(NOT_HELD);
    const error = this.dropError();
    if (error) return fail(error);
    const { lifted } = this;
    const before = lifted?.before ?? this.snap();
    const was = before.minos.find((m) => m.uid === lifted?.uid);
    this.board.placeCells(g.defId, g.r, poseCells(g.defId, g.r, this.defs), g.x, g.y, lifted?.uid);
    this.held = null;
    this.lifted = null;
    if (was && was.r === g.r && was.x === g.x && was.y === g.y && before.parts.length === this.myParts().length) {
      // 제자리에 도로 놓았으면 달라진 것이 없다 (무르기에 남기지 않는다)
      this.restore(before);
      this.refresh();
    } else this.commit(before);
    return OK;
  }

  // ---------- 집기 ----------
  /** 못 집으면 이유 */
  private liftError(uid: number): string | null {
    if (this.fixed.minos.has(uid)) return '고정 블록은 집을 수 없다';
    if (!this.board.placed.some((p) => p.uid === uid)) return '그런 블록이 없다';
    const now = this.snap();
    this.board.removeUid(uid);
    const error = this.mine().some((p) => this.floats(p)) ? '위에 얹힌 블록이 있다' : brokenSwitch(this.board);
    this.restore(now);
    return error;
  }
  /** 모든 칸 아래가 비어 있는가. 바닥·다른 블록·고양이는 받침 */
  private floats(p: Placed): boolean {
    const b = this.board;
    return p.cells.every((c) => {
      const x = p.x + c.x;
      const y = p.y + c.y + 1;
      return y < b.h && (b.isFree(x, y) || b.owner[b.idx(x, y)] === p.uid);
    });
  }
  /** 지금 집을 수 있는 내 블록의 uid (놓은 순서) */
  liftable(): number[] {
    return this.mine().map((p) => p.uid).filter((uid) => this.liftError(uid) === null);
  }
  /** 놓인 블록을 그 자리에서 집는다. 위의 부품은 사라진다. 이미 든 것은 내려놓는다 */
  lift(uid: number): Result {
    const error = this.liftError(uid);
    if (error) return fail(error);
    this.letGo();
    const p = this.board.placed.find((q) => q.uid === uid)!;
    this.lifted = { before: this.snap(), uid };
    this.board.removeUid(uid);
    this.held = { defId: p.defId, r: p.rot, x: p.x, y: p.y };
    this.refresh();
    return OK;
  }

  // ---------- 부품 ----------
  /** 새 부품을 놓을 수 없으면 이유 (놓은 뒤 분기점이 바뀌는 것은 따로 본다) */
  private partError(x: number, y: number, type: PartType): string | null {
    if (!this.level.allowed.parts.includes(type)) return '이 판에서 쓸 수 없는 부품';
    return this.shortage(type) ?? partRuleError(this.board, x, y, type);
  }
  /** 다음 굴의 짝 번호: 짝이 비어 있는 쪽 먼저, 없으면 새 쌍. 다 찼으면 null */
  private nextPair(): number | null {
    const counts = WARP_PAIRS.map((k) => warpCount(this.board, k));
    const k = counts.includes(1) ? counts.indexOf(1) : counts.indexOf(0);
    return k < 0 ? null : WARP_PAIRS[k]!;
  }
  private newPart(x: number, y: number, type: PartType, opts: PartOptions): Part | string {
    const error = this.partError(x, y, type);
    if (error) return error;
    const part: Part = { type };
    if (type === 'motor' || type === 'tramp') part.dir = opts.dir ?? 1;
    if (type === 'warp') {
      const pair = this.nextPair();
      if (pair === null) return '굴은 두 쌍까지';
      part.pair = pair;
    }
    if (isJunctionPart(type)) {
      const i = this.board.idx(x, y);
      part.arms = computeLinks(this.board).link[i]!;
      part.common = defaultCommon(part.arms, opts.common ?? this.board.cells[i]!.inner);
      part.start = opts.start ?? 'A';
    }
    return part;
  }
  /** 지금 이 부품을 놓을 수 있는 칸 전부 */
  partSpots(type: PartType): XY[] {
    const b = this.board;
    const out: XY[] = [];
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const part = this.newPart(x, y, type, {});
        if (typeof part === 'string') continue;
        b.parts.set(b.idx(x, y), part);
        if (!brokenSwitch(b)) out.push({ x, y });
        b.parts.delete(b.idx(x, y));
      }
    return out;
  }
  placePart(x: number, y: number, type: PartType, opts: PartOptions = {}): Result {
    return this.editPart(() => {
      const part = this.newPart(x, y, type, opts);
      if (typeof part === 'string') return part;
      this.board.parts.set(this.board.idx(x, y), part);
      return null;
    });
  }
  /** 부품 편집. 판에서 집어 든 블록이 있으면 먼저 놓거나 내려놓아야 한다 */
  private editPart(change: () => string | null): Result {
    return this.lifted ? fail('집은 블록을 먼저 놓아야 한다') : this.edit(change);
  }
  /** 내가 놓은 부품이 있는 칸인가 */
  canEditPart(x: number, y: number): boolean {
    return this.board.partAt(x, y) !== undefined && !this.fixed.parts.has(this.board.idx(x, y));
  }
  /** 모터·트램폴린: 방향 뒤집기. 스위치·색깔 문: (공통 갈래, 시작 상태) 를 차례로 */
  turnPart(x: number, y: number, dir: 1 | -1): Result {
    return this.editPart(() => {
      if (!this.canEditPart(x, y)) return '바꿀 수 있는 부품이 없다';
      const p = this.board.partAt(x, y)!;
      if (p.type === 'motor' || p.type === 'tramp') {
        p.dir = p.dir === -1 ? 1 : -1;
        return null;
      }
      if (!isJunctionPart(p.type)) return '방향이 없는 부품';
      const states = junctionStates(p.arms!);
      const k = states.findIndex((s) => s.common === p.common && s.start === (p.start ?? 'A'));
      Object.assign(p, states[(k + dir + states.length) % states.length]!);
      return null;
    });
  }
  removePart(x: number, y: number): Result {
    return this.editPart(() => {
      if (!this.canEditPart(x, y)) return '치울 수 있는 부품이 없다';
      this.board.parts.delete(this.board.idx(x, y));
      return null;
    });
  }
}

/** 분기점 부품이 가질 수 있는 상태 전부: 위에서부터 시계 방향 공통 갈래마다 A, B */
function junctionStates(arms: Sides): { common: Sides; start: SwitchState }[] {
  const out: { common: Sides; start: SwitchState }[] = [];
  for (let k = 0, s: Sides = 1; k < 4; k++, s = rotateSides(s))
    if (validCommon(arms, s)) for (const start of SWITCH_STATES) out.push({ common: s, start });
  return out;
}

function sameTrace(a: HamTrace, b: HamTrace | undefined): boolean {
  if (!b || a.outcome !== b.outcome || a.waitAt !== b.waitAt || a.why !== b.why || a.steps.length !== b.steps.length) return false;
  if (a.blame?.x !== b.blame?.x || a.blame?.y !== b.blame?.y) return false;
  return a.steps.every((s, k) => {
    const t = b.steps[k]!;
    return (
      s.x === t.x && s.y === t.y && s.mode === t.mode && s.entry === t.entry &&
      s.events.length === t.events.length && s.events.every((e, n) => e.t === t.events[n]!.t)
    );
  });
}
