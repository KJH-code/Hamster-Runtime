/**
 * v2 엔진: 판이 바뀔 때마다 처음부터 다시 계산하는 순수 함수 evaluate. 규칙은 docs/V2.md 2.1~2.5.
 *
 *  - 대기열 순서대로 한 마리씩. 못 온 첫 마리에서 멈춘다 (앞 마리가 집에 왔을 때만 다음 마리)
 *  - 스위치·잠긴 기어·빠진 마개·도망간 고양이는 다음 마리에게 이어진다
 *  - 판과 레벨을 바꾸지 않는다
 *
 * 한 단계 = LiveStep 하나 = 한 칸 이동(굴은 순간이동). 부딪히는 단계는 칸을 옮기지 않으므로
 * steps 에 넣지 않고 blame 으로 알린다. 엉뚱한 집·루프는 그 칸까지 들어간 단계가 마지막에 있다.
 */
import type { Board } from './board';
import type { Cat, Evaluate, HamKind, HamTrace, LiveEvent, LiveResult, LiveStep, MoveMode, WaitWhy, XY } from './contract';
import { analyze, drive, gridAdjacency, type DriveResult, type GearSystem } from './gears';
import type { Level } from './level';
import { computeLinks, degree, type Links } from './links';
import { activeArm } from './parts';
import {
  BIN_WIDTH,
  binCount,
  E,
  N,
  opposite,
  S,
  sideDelta,
  SIDE_LIST,
  W,
  type Dir,
  type Part,
  type PartType,
  type Sides,
  type SwitchState,
} from './types';

const GEARISH: ReadonlySet<PartType> = new Set<PartType>(['gear', 'motor', 'switch']);
const sideOfDir = (d: Dir): Sides => (d === 1 ? E : W);
const flip = (s: SwitchState): SwitchState => (s === 'A' ? 'B' : 'A');

/** 기어 계열 부품의 칸 목록. 순서 = sensor 이벤트의 DriveResult 에 나오는 노드 번호 */
export function gearCells(board: Board): XY[] {
  const out: XY[] = [];
  for (let y = 0; y < board.h; y++)
    for (let x = 0; x < board.w; x++) {
      const p = board.partAt(x, y);
      if (p && GEARISH.has(p.type)) out.push({ x, y });
    }
  return out;
}

/** 고양이가 보는 칸: 같은 줄에서 블록·판 끝에 막힐 때까지의 빈칸 */
export function catSight(board: Board, cat: Cat): XY[] {
  const out: XY[] = [];
  const scan = (from: number, d: Dir) => {
    for (let x = from; board.inBounds(x, cat.y) && !board.at(x, cat.y); x += d) out.push({ x, y: cat.y });
  };
  if (cat.look !== 'right') scan(cat.x - 1, -1);
  if (cat.look !== 'left') scan(cat.x + 2, 1);
  return out;
}

/** 마리에서 마리로 이어지는 판의 상태 */
class World {
  readonly board: Board;
  readonly nodeOfCell = new Map<number, number>();
  readonly sys: GearSystem;
  /** 칸 → 그 칸이 위험한 고양이 번호들 (보는 칸 + 몸) */
  readonly danger = new Map<number, number[]>();
  switches = new Map<number, SwitchState>(); // 키 = 기어 노드 번호
  locked = new Set<number>();
  readonly popped = new Set<number>(); // 빠진 마개의 칸
  readonly shooed = new Set<number>(); // 도망간 고양이 번호
  links: Links;
  /** 위 상태를 모두 담은 문자열 (루프 판정용) */
  key = '';

  constructor(board: Board, cats: readonly Cat[]) {
    this.board = board;
    const cells = gearCells(board);
    cells.forEach((c, node) => {
      this.nodeOfCell.set(board.idx(c.x, c.y), node);
      const p = board.partAt(c.x, c.y)!;
      if (p.type === 'switch') this.switches.set(node, p.start ?? 'A');
    });
    this.sys = analyze(gridAdjacency(cells));
    cats.forEach((cat, k) => {
      for (const c of [{ x: cat.x, y: cat.y }, { x: cat.x + 1, y: cat.y }, ...catSight(board, cat)]) {
        const i = board.idx(c.x, c.y);
        this.danger.set(i, [...(this.danger.get(i) ?? []), k]);
      }
    });
    this.links = computeLinks(board);
    this.rekey();
  }

  private rekey(): void {
    const nums = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',');
    this.key = `${[...this.switches.values()].join('')}|${nums(this.locked)}|${nums(this.popped)}|${nums(this.shooed)}`;
  }

  /** 그 칸을 위험하게 하는, 아직 남은 고양이 번호 */
  catsAt(x: number, y: number): number[] {
    if (!this.board.inBounds(x, y)) return [];
    return (this.danger.get(this.board.idx(x, y)) ?? []).filter((k) => !this.shooed.has(k));
  }
  shoo(cat: number): void {
    this.shooed.add(cat);
    this.rekey();
  }

  /** 튜브 밖에서 지나갈 수 있는 칸: 빈 자리(판 위 포함), 또는 부품 없는 빈칸 */
  passable(x: number, y: number): boolean {
    const c = this.board.at(x, y);
    return !c || (c.kind === 'empty' && !this.board.partAt(x, y));
  }
  /** 이웃과 이어지지 않고 그 변으로 열린 튜브 끝인가 */
  opensTo(x: number, y: number, side: Sides): boolean {
    return this.board.inBounds(x, y) && this.links.exit[this.board.idx(x, y)] === side;
  }

  /** 마개를 뺀다. onlyIf 를 주면 뺀 뒤에 그 변으로 열릴 때만 */
  pop(x: number, y: number, onlyIf?: Sides): boolean {
    const i = this.board.idx(x, y);
    if (this.board.partAt(x, y)?.type !== 'plug' || this.popped.has(i)) return false;
    this.popped.add(i);
    const links = computeLinks(this.board, this.popped);
    if (onlyIf !== undefined && links.exit[i] !== onlyIf) {
      this.popped.delete(i);
      return false;
    }
    this.links = links;
    this.rekey();
    return true;
  }

  /** 센서: 상하좌우 모터가 돈다. 모터가 없으면 null */
  press(x: number, y: number): DriveResult | null {
    const drives = new Map<number, Dir>();
    for (const s of SIDE_LIST) {
      const [dx, dy] = sideDelta(s);
      const p = this.board.partAt(x + dx, y + dy);
      if (p?.type === 'motor') drives.set(this.nodeOfCell.get(this.board.idx(x + dx, y + dy))!, p.dir!);
    }
    if (drives.size === 0) return null;
    const r = drive(this.sys, drives, this.switches, this.locked);
    this.switches = r.switches;
    this.locked = r.locked;
    this.rekey();
    return r;
  }

  /** 짝 굴의 칸 */
  warpMate(x: number, y: number, pair: number | undefined): XY | null {
    const from = this.board.idx(x, y);
    for (const [i, p] of this.board.parts)
      if (p.type === 'warp' && p.pair === pair && i !== from) return { x: i % this.board.w, y: Math.floor(i / this.board.w) };
    return null;
  }
}

type End = { home: number } | { why: WaitWhy; blame: XY; bin?: number };

/** 한 마리 */
class Runner {
  readonly steps: LiveStep[];
  end: End | null = null;
  private readonly world: World;
  private readonly color: 0 | 1;
  private readonly kind: HamKind;
  /** 그 집에 이 색이 더 들어갈 수 있는가 */
  private readonly welcome: (bin: number) => boolean;
  private x: number;
  private y = -1;
  /** jump = 트램폴린 첫 칸까지 뛴 상태 (다음에 한 칸 더). 다 뛴 뒤는 fall */
  private mode: MoveMode = 'fall';
  private entry: Sides = N;
  private dir: Dir = 1; // fly·jump 방향
  private events: LiveEvent[] = [];
  private readonly seen = new Set<string>();

  constructor(world: World, color: 0 | 1, kind: HamKind, x: number, welcome: (bin: number) => boolean) {
    this.world = world;
    this.color = color;
    this.kind = kind;
    this.x = x;
    this.welcome = welcome;
    this.steps = [{ x, y: -1, mode: 'fall', entry: N, events: [] }];
    this.seen.add(this.stateKey());
  }

  run(): End {
    while (!this.end) {
      this.events = [];
      this.step();
    }
    return this.end;
  }

  private stateKey(): string {
    const how = this.mode === 'roll' ? this.entry : this.mode === 'fall' ? 0 : this.dir;
    return `${this.x},${this.y},${this.mode},${how};${this.world.key}`;
  }

  private step(): void {
    if (this.mode === 'fall') this.fall();
    else if (this.mode === 'fly') this.fly();
    else if (this.mode === 'jump') this.land();
    else this.roll();
  }

  // ---------- 단계 끝내기 ----------
  private stop(why: WaitWhy, x: number, y: number): void {
    this.end = { why, blame: { x, y } };
  }
  private record(mode: MoveMode): void {
    const entry = mode === 'roll' ? this.entry : mode === 'fall' ? N : sideOfDir(-this.dir as Dir);
    this.steps.push({ x: this.x, y: this.y, mode, entry, events: this.events });
  }
  private checkLoop(): void {
    const k = this.stateKey();
    if (this.seen.has(k)) this.stop('loop', this.x, this.y);
    this.seen.add(k);
  }
  /** 튜브 밖의 칸으로. next = 다음 단계의 모드 (보여 줄 모드와 다를 수 있다) */
  private moveOut(x: number, y: number, mode: 'fall' | 'fly' | 'jump', next: MoveMode = mode): void {
    this.x = x;
    this.y = y;
    this.record(mode);
    this.mode = next;
    this.checkLoop();
  }
  private enterTube(x: number, y: number, entry: Sides): void {
    this.x = x;
    this.y = y;
    this.mode = 'roll';
    this.entry = entry;
    const w = this.world;
    const part = w.board.partAt(x, y);
    if (part?.type === 'sensor' && this.kind !== 'tiny') this.events.push({ t: 'sensor', x, y, drive: w.press(x, y) });
    // 마개 끝에 안쪽에서 들어오면 늘 막힌다 → 뚱이는 닿자마자 뺀다
    if (this.kind === 'big' && w.pop(x, y)) this.events.push({ t: 'pop', x, y });
    this.record('roll');
    this.checkLoop();
  }
  private goHome(): void {
    const bin = Math.min(binCount(this.world.board.w) - 1, Math.floor(this.x / BIN_WIDTH));
    this.y = this.world.board.h;
    if (this.welcome(bin)) {
      this.events.push({ t: 'home', bin });
      this.end = { home: bin };
    } else {
      this.end = { why: 'wrongHome', blame: { x: this.x, y: this.y }, bin };
    }
    this.record('fall');
  }

  /** 튜브 밖에서 들어가려는 칸이 고양이 때문에 막히는가. 용감이는 쫓아내고 지나간다 */
  private catStops(x: number, y: number): boolean {
    const cats = this.world.catsAt(x, y);
    if (cats.length === 0) return false;
    if (this.kind !== 'brave') {
      this.stop('cat', x, y);
      return true;
    }
    for (const cat of cats) {
      this.world.shoo(cat);
      this.events.push({ t: 'shoo', cat });
    }
    return false;
  }

  // ---------- 모드별 한 단계 ----------
  private fall(): void {
    const w = this.world;
    const { x } = this;
    const y = this.y + 1;
    if (y >= w.board.h) return this.goHome();
    if (this.catStops(x, y)) return;
    if (w.passable(x, y)) return this.moveOut(x, y, 'fall');
    const part = w.board.partAt(x, y);
    if (part?.type === 'tramp') return this.bounce(x, y, part.dir ?? 1);
    if (this.kind === 'big' && w.pop(x, y, N)) this.events.push({ t: 'pop', x, y });
    if (w.opensTo(x, y, N)) return this.enterTube(x, y, N);
    this.stop('block', x, y);
  }

  /** 트램폴린 (x,y): 지금 (x,y-1) → (x+d,y-2). 다음 단계에 land 로 (x+2d,y-2) */
  private bounce(x: number, y: number, dir: Dir): void {
    this.dir = dir;
    this.events.push({ t: 'bounce', x, y, dir });
    const nx = x + dir;
    const ny = y - 2;
    if (this.sideBlocked(nx, ny)) return;
    if (!this.world.passable(nx, ny)) return this.stop('block', nx, ny);
    this.moveOut(nx, ny, 'jump');
  }
  private land(): void {
    const nx = this.x + this.dir;
    const { y } = this;
    if (this.sideBlocked(nx, y)) return;
    if (this.world.passable(nx, y)) return this.moveOut(nx, y, 'jump', 'fall');
    const facing = sideOfDir(-this.dir as Dir);
    if (this.world.opensTo(nx, y, facing)) return this.enterTube(nx, y, facing);
    this.stop('block', nx, y);
  }
  /** 점프할 칸이 판의 옆 바깥이거나 고양이에게 막히는가 */
  private sideBlocked(x: number, y: number): boolean {
    if (x < 0 || x >= this.world.board.w) {
      this.stop('edge', x, y);
      return true;
    }
    return this.catStops(x, y);
  }

  private fly(): void {
    if (!this.flyAhead()) this.fall(); // 앞이 막히면 그 자리에서 낙하
  }
  /** 앞 칸으로 날아간다. 앞이 막혔거나 판 끝이면 false */
  private flyAhead(): boolean {
    const nx = this.x + this.dir;
    const { y } = this;
    if (!this.world.board.inBounds(nx, y)) return false;
    if (this.catStops(nx, y)) return true;
    const facing = sideOfDir(-this.dir as Dir);
    if (this.world.passable(nx, y)) this.moveOut(nx, y, 'fly');
    else if (this.world.opensTo(nx, y, facing)) this.enterTube(nx, y, facing);
    else return false;
    return true;
  }

  private roll(): void {
    const w = this.world;
    const b = w.board;
    const { x, y } = this;
    const i = b.idx(x, y);
    const part = b.parts.get(i);
    const inner = b.cells[i]!.inner;
    if (part?.type === 'cannon') {
      this.dir = inner === W ? 1 : -1;
      this.events.push({ t: 'fire', x, y, dir: this.dir });
      // 포구 바로 앞이 막히면 아직 튜브 안이라 떨어질 자리가 없다 → 그대로 기다린다
      if (!this.flyAhead()) this.stop(b.inBounds(x + this.dir, y) ? 'block' : 'edge', x + this.dir, y);
      return;
    }
    if (part?.type === 'warp' && this.entry === inner) {
      const to = w.warpMate(x, y, part.pair);
      if (!to) return this.stop('deadEnd', x, y);
      this.events.push({ t: 'warp', from: { x, y }, to, pair: part.pair! });
      // 닫힌 쪽에서 들어온 것으로 두면 다음 단계에 안쪽으로 굴러간다
      return this.enterTube(to.x, to.y, opposite(b.at(to.x, to.y)!.inner));
    }
    const out = this.exitSide(i, part);
    if (typeof out !== 'number') return this.stop(out, x, y);
    const [dx, dy] = sideDelta(out);
    const nx = x + dx;
    const ny = y + dy;
    if (w.links.link[i]! & out) return this.enterTube(nx, ny, opposite(out));
    if (!b.inBounds(nx, ny)) return out === S ? this.goHome() : this.stop('edge', nx, ny);
    if (this.catStops(nx, ny)) return;
    if (w.passable(nx, ny)) return this.moveOut(nx, ny, 'fall');
    this.stop('block', nx, ny);
  }

  /** 지금 칸에서 나갈 변. 멈춰야 하면 이유 */
  private exitSide(i: number, part: Part | undefined): Sides | 'deadEnd' | 'junction' {
    const w = this.world;
    if (part?.type === 'switch') {
      const open = activeArm(part, w.switches.get(w.nodeOfCell.get(i)!)!);
      if (this.entry === part.common) return open;
      return this.entry === open ? part.common! : 'deadEnd';
    }
    if (part?.type === 'sorter') {
      if (this.entry !== part.common) return part.common!;
      const red = part.start ?? 'A';
      return activeArm(part, this.color === 0 ? red : flip(red));
    }
    if (degree(w.links, i) >= 3) return 'junction';
    const avail = (w.links.link[i]! | w.links.exit[i]!) & ~this.entry;
    return SIDE_LIST.find((s) => avail & s) ?? 'deadEnd';
  }
}

/** 못 온 마리가 멈춰 서는 단계 */
function waitStep(steps: readonly LiveStep[], why: WaitWhy): number {
  if (why === 'loop') return steps.length - 2;
  for (let k = steps.length - 1; k > 0; k--) if (steps[k]!.mode === 'roll') return k;
  return 0;
}

export const evaluate: Evaluate = (board: Board, level: Level): LiveResult => {
  const world = new World(board, level.cats ?? []);
  const seedAt = new Map((level.seeds ?? []).map((s, k) => [board.idx(s.x, s.y), k]));
  const bins: [number, number][] = level.bins.map(() => [0, 0]);
  const seeds = new Set<number>();
  const hams: HamTrace[] = [];
  let home = 0;

  for (const [index, q] of level.queue.entries()) {
    const color = q.color === 'red' ? 0 : 1;
    const kind = q.kind ?? 'normal';
    const welcome = (b: number) => bins[b]![color] < level.bins[b]![q.color];
    const runner = new Runner(world, color, kind, q.inject === 'left' ? 0 : board.w - 1, welcome);
    const end = runner.run();
    const { steps } = runner;
    const came = 'home' in end;
    const waitAt = came ? 0 : waitStep(steps, end.why);
    // 씨앗: 못 온 마리는 멈춰 선 단계까지만. 빈칸 블록으로 덮인 씨앗은 못 먹는다
    for (const s of came ? steps : steps.slice(0, waitAt + 1)) {
      if (!board.inBounds(s.x, s.y) || board.at(s.x, s.y)?.kind === 'empty') continue;
      const k = seedAt.get(board.idx(s.x, s.y));
      if (k === undefined || seeds.has(k)) continue;
      seeds.add(k);
      s.events.push({ t: 'seed', x: s.x, y: s.y });
    }
    hams.push({
      index,
      color,
      kind,
      inject: q.inject,
      steps,
      outcome: came ? 'home' : 'wait',
      waitAt,
      why: came ? null : end.why,
      blame: came ? null : end.blame,
      bin: came ? end.home : (end.bin ?? null),
    });
    if (!came) break;
    bins[end.home]![color]++;
    home++;
  }
  const total = level.queue.length;
  return { hams, home, total, cleared: home === total, bins, seeds };
};
