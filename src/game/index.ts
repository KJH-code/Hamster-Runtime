/** 판 화면. mountGame 하나로 판이 뜬다 (계약은 contract.ts) */
import './game.css';
import type { LiveEvent, TrayItem, XY } from '../core/contract';
import type { Level } from '../core/level';
import { gearCells } from '../core/live';
import { insideBoard, poseCells, poseCenter } from '../core/reach';
import { Session } from '../core/session';
import type { Part, PartType } from '../core/types';
import { roomUrl } from '../art/names';
import { artUrl } from '../art/url';
import { clearCard, focusMain, type Card } from './clear';
import type { ClearReport, GameHandle, GameHost, GameSettings, MountGame } from './contract';
import { canvas, el } from './dom';
import { bounds, Pieces, Scene, type Frame, type HeldView, type PartView } from './draw';
import { Fx } from './fx';
import { nextHint, type Hint } from './hint';
import { Hud, type HudAct } from './hud';
import { bindKeys, KeyInput, type Dir4, type KeyAction } from './input-key';
import { bindPointer, PointerTrack, type PointerHost, type Press } from './input-pointer';
import { computeLayout, HOUSE_ROWS, type GameLayout } from './layout';
import { Runner, type Passed } from './runner';
import { Sound } from './sound';
import { loadSprites, toneOf, type Sprites } from './sprites';
import { demoPopup, Guide, helpPopup, topicsOf, type GuideCue, type Popup } from './teach';
import { findDef } from '../core/board';
import { worldAt, type WorldView } from './world';

/** 낙하 연출이 끝나고 쿵 하는 때 */
const LAND_MS = 60;
/** 클리어 뒤 카드가 뜨기까지 */
const CARD_MS = 640;
/** 터치로 끌 때 손가락 위로 띄우는 높이 (칸) */
const TOUCH_LIFT = 1.5;
/** 손에 든 것의 캔버스 한 변 (칸). 네 칸짜리 막대가 돌고 그림자가 져도 들어간다 */
const HAND = 6.4;

type Drag =
  | { what: 'mino'; dx: number; dy: number; over: boolean; x: number; y: number }
  | { what: 'part'; part: Part; from: XY | null; spots: XY[]; over: XY | null; x: number; y: number };

class Game implements GameHandle, PointerHost {
  readonly session: Session;
  readonly runner: Runner;
  readonly scene: Scene;
  private readonly root: HTMLElement;
  private readonly level: Level;
  private readonly host: GameHost;
  private readonly settings: GameSettings;
  private readonly box: HTMLElement;
  // 매 프레임 바뀌는 캔버스가 크면 브라우저가 그 넓이를 매번 다시 합성한다. 그래서 셋으로 나눈다
  /** 판과 틀 */
  private readonly cv = canvas('g-cv');
  private readonly ctx = this.cv.getContext('2d')!;
  /** 손에 든 것. 블록만 한 캔버스를 통째로 옮긴다 */
  private readonly handCv = canvas('g-cv g-held');
  private readonly handCtx = this.handCv.getContext('2d')!;
  /** 창 전체. 색종이와 날아가는 씨앗이 있을 때만 켠다 */
  private readonly skyCv = canvas('g-cv');
  private readonly skyCtx = this.skyCv.getContext('2d')!;
  /** cv 의 왼쪽 위 (CSS px) */
  private at = { x: 0, y: 0 };
  private readonly hud: Hud;
  private readonly fx = new Fx();
  private readonly sound: Sound;
  private readonly keys = new KeyInput((a) => this.onKey(a));
  private readonly track = new PointerTrack(this);
  private readonly guide: Guide | null;
  private readonly note = el('div', 'g-note');
  private readonly off: (() => void)[] = [];
  private readonly pieces: Pieces;
  private lay: GameLayout;
  private world: WorldView;
  private raf = 0;
  private last = performance.now();
  private input: 'key' | 'pointer';

  /** 트레이에서 돌려 둔 모양 */
  private readonly rot: Record<string, number> = {};
  private readonly partLook: Partial<Record<PartType, Part>> = {};
  private mode: 'mino' | 'part' = 'mino';
  private partAt = 0;
  private lastPick = -1;
  private cursorUid: number | null = null;
  private cursorCell: XY | null = null;
  private hoverUid: number | null = null;
  private liftCache: number[] | null = null;
  private spotCache: { type: PartType; list: XY[] } | null = null;

  private held: HeldView | null = null;
  /** 막혔을 때 튕기는 방향 */
  private bump = { x: 0, y: 0 };
  private drag: Drag | null = null;
  private landing: { at: number; run: () => void } | null = null;
  private flying = new Set<number>();
  private hint: { key: string; stage: number; hint: Hint } | null = null;
  private hinted = false;
  private flashUntil = 0;
  private resetK = 0;
  private elapsed = 0;
  private stepCount = 0;
  private woke = 0;
  /** 마지막으로 무언가 움직인 때, 마지막으로 그린 때 */
  private stirred = 0;
  private drawn = 0;

  private partyAt: number | null = null;
  private card: Card | null = null;
  private best: { pieces: number; seeds: number } | null = null;
  private pop: Popup | null = null;
  private dead = false;
  /** 프레임 계산 시간 (ms, 시험용) */
  readonly cost: number[] = [];

  constructor(root: HTMLElement, level: Level, host: GameHost, sp: Sprites) {
    this.root = root;
    this.level = level;
    this.host = host;
    this.settings = { ...host.settings };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.settings.calm = true;
    this.input = document.documentElement.dataset.input === 'key' ? 'key' : document.documentElement.dataset.input === 'pointer' || matchMedia('(pointer: coarse)').matches ? 'pointer' : 'key';
    this.session = new Session(level, host.wallet ? { wallet: host.wallet } : {});
    const fixed = new Set(this.session.board.placed.map((p) => p.uid));
    this.pieces = new Pieces(sp, host.look.skin);
    this.scene = new Scene(level, this.session.board, this.pieces, host.look, fixed);
    this.runner = new Runner(level.h);
    this.sound = new Sound(this.settings.sound);
    this.fx.calm = this.settings.calm;
    this.hud = new Hud(level, host, sp, this.pieces, this.session.tray(), (a) => this.act(a));
    this.guide = level.intro === 'drop' && level.solution ? new Guide() : null;
    this.note.hidden = true;

    this.box = el('div', `g g-room-${host.look.room}`, this.hud.info, this.hud.tray, this.cv, this.skyCv, this.handCv, this.note, this.guide?.el);
    this.box.style.setProperty('--room', `url("${new URL(artUrl(roomUrl(host.look.room)), document.baseURI).href}")`);
    this.box.dataset.input = this.input;
    root.replaceChildren(this.box);
    this.lay = computeLayout(1, 2, level.w, level.h);
    this.resize();
    this.world = worldAt(level, this.session.board, []);
    this.runner.set(this.session.result, gearCells(this.session.board));

    const size = new ResizeObserver(() => this.resize());
    size.observe(this.box);
    const onWindow = (t: string, f: () => void) => {
      window.addEventListener(t, f);
      this.off.push(() => window.removeEventListener(t, f));
    };
    const letGo = () => {
      this.keys.clear();
      this.track.cancel();
    };
    onWindow('blur', letGo);
    const seen = () => {
      const { hidden } = document;
      this.sound.pause(hidden);
      cancelAnimationFrame(this.raf);
      if (hidden) letGo();
      else {
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.frame);
      }
    };
    document.addEventListener('visibilitychange', seen);
    const fonts = () => this.resize();
    void document.fonts?.ready.then(() => !this.dead && fonts());
    // 글자 조각은 처음 쓰일 때 따로 온다. 글자 폭이 바뀌면 다시 잰다
    document.fonts?.addEventListener('loadingdone', fonts);
    this.off.push(
      () => document.fonts?.removeEventListener('loadingdone', fonts),
      () => size.disconnect(),
      () => document.removeEventListener('visibilitychange', seen),
      bindKeys(this.keys, () => this.wake('key')),
      bindPointer(this.box, this.track, this, (target) => {
        this.wake('pointer');
        if (this.pop && !target.closest('.g-pop button') && (this.pop.light || !target.closest('.g-pop'))) this.closePop();
      }),
    );
    if (level.intro && level.intro !== 'drop') this.openDemo(level.intro);
    if (!document.hidden) this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
    this.card?.destroy();
    this.sound.destroy();
    this.box.remove();
  }

  private wake(input: 'key' | 'pointer'): void {
    this.sound.wake();
    this.woke = this.stirred = performance.now();
    if (this.input === input) return;
    this.input = input;
    this.box.dataset.input = input;
    document.documentElement.dataset.input = input;
    if (input === 'pointer') this.cursorUid = this.cursorCell = null;
  }
  private resize(): void {
    const w = this.box.clientWidth || window.innerWidth;
    const h = this.box.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.lay = computeLayout(w, h, this.level.w, this.level.h, dpr);
    this.box.classList.toggle('tall', this.lay.mode === 'tall');
    const fit = (cv: HTMLCanvasElement, cw: number, ch: number) => {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
      cv.style.width = `${cv.width / dpr}px`;
      cv.style.height = `${cv.height / dpr}px`;
    };
    const { x, y, cell: c, post, bar } = this.lay;
    // 기기 px 에 맞춰야 흐려지지 않는다
    const snap = (v: number) => Math.floor(v * dpr) / dpr;
    // 위로는 말풍선까지, 옆으로는 기둥까지
    const left = snap(Math.max(0, x - (post + 0.12) * c));
    const top = snap(Math.max(0, y - 1.2 * c - 1.2 * Math.max(c * 1.05, 34)));
    this.at = { x: left, y: top };
    fit(this.cv, Math.min(w, x + (this.level.w + post + 0.12) * c) - left, Math.min(h, y + (this.level.h + HOUSE_ROWS + bar + 0.2) * c) - top);
    this.cv.style.left = `${left}px`;
    this.cv.style.top = `${top}px`;
    fit(this.handCv, c * HAND, c * HAND);
    fit(this.skyCv, w, h);
    this.stirred = performance.now();
    this.scene.top = this.lay.mode === 'tall' ? this.lay.info.h : 0;
    this.scene.post = this.lay.post;
    this.scene.bar = this.lay.bar;
    this.scene.place(this.lay.x, this.lay.y, this.lay.cell, dpr);
    this.hud.place(this.lay);
  }
  /** 움직이는 것이 있으면 매 프레임, 햄스터가 숨만 쉬면 초당 30번쯤만 그린다 */
  private restful(now: number): boolean {
    const busy =
      !this.runner.settled || this.held !== null || this.drag !== null || this.landing !== null || this.partyAt !== null || this.pop !== null || this.guide !== null || this.resetK > 0 || this.fx.busy;
    if (busy) this.stirred = now;
    return now - this.stirred > 900 && now - this.drawn < 28;
  }

  // ================= 판이 바뀔 때 =================
  private uids(): Set<number> {
    return new Set(this.session.board.placed.map((p) => p.uid));
  }
  /** 바뀐 판을 화면에 알린다. before = 바뀌기 전의 블록들, quiet = 손으로 들어 올린 것이라 먼지를 내지 않는 블록 */
  private changed(before: Set<number>, quiet: number | null = null, land?: { uid: number; from: number }): void {
    const now = performance.now();
    this.stirred = now;
    this.liftCache = null;
    this.spotCache = null;
    this.hint = null;
    this.note.hidden = true;
    this.closeCard();
    this.partyAt = null;
    this.scene.changed();
    for (const p of this.session.board.placed) if (!before.has(p.uid) && p.uid !== land?.uid && p.uid !== quiet) this.scene.wobble(p.uid, now, 1.5);
    if (this.cursorUid !== null && !this.uids().has(this.cursorUid)) this.cursorUid = null;
    if (land) this.scene.dropBlock(land.uid, land.from, now);
    this.landing?.run();
    if (!land) this.landing = null;
    if (!land) this.follow();
  }
  private follow(): void {
    this.runner.set(this.session.result, gearCells(this.session.board));
    if (this.runner.rewinding) {
      this.sound.play('rewind');
      this.stepCount = 0;
    }
  }
  /** 실패하면 거절, 성공하면 화면에 반영 */
  private edit(f: () => { ok: boolean }): boolean {
    const before = this.uids();
    const r = f();
    if (r.ok) this.changed(before);
    else this.sound.play('no');
    return r.ok;
  }

  // ================= 든 블록 =================
  private pickFromTray(id: string): boolean {
    const lifted = this.session.held;
    const before = this.uids();
    const old = this.session.result;
    const r = this.session.hold(id, this.rot[id] ?? 0);
    if (!r.ok) {
      this.sound.play('no');
      this.hud.nudge(id);
      return false;
    }
    // 집어 든 블록을 두고 다른 것을 집으면 판이 바뀐다
    if (lifted && old !== this.session.result) this.changed(before);
    this.sound.play('pick');
    this.cursorUid = null;
    this.lastPick = this.level.allowed.minos.indexOf(id);
    this.hud.reveal(id);
    this.takeUp(true);
    return true;
  }
  /** 보기용 블록을 session.held 자리에서 시작한다 */
  private takeUp(fromAbove: boolean): void {
    const h = this.session.held!;
    const c = poseCenter(h.defId, h);
    this.held = { defId: h.defId, r: h.r, x: c.x, y: c.y - (fromAbove ? 0.35 : 0), rot: 0, lift: fromAbove ? 0.4 : 0 };
  }
  private liftUp(uid: number): boolean {
    const before = this.uids();
    const had = this.session.held;
    const r = this.session.lift(uid);
    if (!r.ok) {
      this.sound.play('no');
      this.scene.shake(uid, performance.now());
      return false;
    }
    if (had) before.add(-1);
    this.sound.play('pick');
    this.changed(before, uid);
    this.cursorUid = null;
    this.takeUp(false);
    return true;
  }
  private rotateHeld(dir: 1 | -1): void {
    const { held } = this.session;
    if (!held) return;
    const r = this.session.rotateHeld(dir);
    if (!r.ok || !this.held) {
      this.sound.play('no');
      if (this.held) this.held.rot += dir * 0.18;
      return;
    }
    this.held.r = this.session.held!.r;
    this.held.rot -= (dir * Math.PI) / 2;
    this.sound.play('rotate');
  }
  private moveHeld(dx: number, dy: number, repeat: boolean): void {
    const r = this.session.moveHeld(dx, dy);
    if (r.ok) return this.sound.play('move');
    if (repeat) return;
    this.bump = { x: dx * 0.16, y: dy * 0.12 };
    this.sound.play('move');
  }
  private dropHeld(): void {
    const { held } = this.session;
    if (!held) return;
    const before = this.uids();
    const ghost = this.session.ghost()!;
    const from = this.held ? this.held.y : poseCenter(held.defId, held).y;
    const joints = new Set(this.scene.joints().map((j) => j.key));
    const r = this.session.drop();
    if (!r.ok) {
      this.sound.play('no');
      this.bump = { x: 0.14, y: 0 };
      return;
    }
    const now = performance.now();
    this.held = null;
    const first = poseCells(ghost.defId, ghost.r)[0]!;
    const { board } = this.session;
    const uid = board.owner[board.idx(ghost.x + first.x, ghost.y + first.y)]!;
    const dist = Math.max(0, poseCenter(ghost.defId, ghost).y - from);
    this.changed(before, null, { uid, from: dist });
    this.landing = { at: now + LAND_MS, run: () => this.land(uid, joints, dist) };
  }
  /** 쿵 */
  private land(uid: number, oldJoints: Set<string>, dist: number): void {
    this.landing = null;
    const now = performance.now();
    const { board } = this.session;
    const p = board.placed.find((q) => q.uid === uid);
    if (p) {
      const { c } = this.scene;
      const b = bounds(p.cells);
      this.fx.thud(this.scene.px(p.x + b.x), this.scene.px(p.x + b.x + b.w), this.scene.py(p.y + b.y + b.h), c, toneOf(findDef(p.defId).piece, false));
      this.fx.shake(1.5 + Math.min(3, dist * 0.35));
      this.sound.play('thud');
      const near = new Set<number>();
      for (const q of p.cells)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]] as const) {
          const x = p.x + q.x + dx;
          const y = p.y + q.y + dy;
          const o = board.inBounds(x, y) ? board.owner[board.idx(x, y)]! : 0;
          if (o && o !== uid) near.add(o);
        }
      if (!this.settings.calm) for (const o of near) this.scene.wobble(o, now);
      // 새로 이어진 이음매가 차례로 반짝
      this.scene
        .joints()
        .filter((j) => !oldJoints.has(j.key))
        .forEach((j, k) => {
          this.fx.glint(this.scene.px(j.x), this.scene.py(j.y), c, 0.05 + k * 0.08);
          window.setTimeout(() => !this.dead && this.sound.play('joint', k), 50 + k * 80);
        });
    }
    this.follow();
  }
  /** 손에 든 것을 내려놓는다. back = 집었던 자리로 되돌린다 */
  private putDown(back: boolean): void {
    if (!this.session.held) return;
    const before = this.uids();
    const old = this.session.result;
    const h = this.held;
    if (back) this.restoreLifted();
    else {
      const n = this.session.pieces;
      const could = this.session.canUndo;
      this.session.letGo();
      if (h && (n !== this.session.pieces || could !== this.session.canUndo)) this.fx.puff(this.scene.px(h.x), this.scene.py(h.y), this.scene.c, 6);
    }
    this.held = null;
    this.sound.play('undo');
    if (old !== this.session.result || before.size !== this.uids().size) this.changed(before);
  }
  /** 판에서 집은 블록이면 제자리로, 트레이에서 든 것이면 그냥 내려놓는다 */
  private restoreLifted(): void {
    if (this.isLifted()) this.session.undo();
    else this.session.letGo();
  }
  /** 판에서 집은 동안에는 다시하기가 막히고 부품 편집이 거부된다 → 배치 비교로 알아낸다 */
  private isLifted(): boolean {
    return this.session.held !== null && this.session.snapshot().minos.length !== this.session.layout().minos.length;
  }
  private liftable(): number[] {
    return (this.liftCache ??= this.session.liftable());
  }

  // ================= 부품 =================
  private get partTypes(): PartType[] {
    return this.level.allowed.parts;
  }
  private trayPart(type: PartType): Part {
    return (this.partLook[type] ??= type === 'motor' || type === 'tramp' ? { type, dir: 1 } : { type });
  }
  private partSpots(type: PartType): XY[] {
    if (this.spotCache?.type !== type) this.spotCache = { type, list: this.session.partSpots(type) };
    return this.spotCache.list;
  }
  private placePart(at: XY, look: Part): boolean {
    const ok = this.edit(() => this.session.placePart(at.x, at.y, look.type, { dir: look.dir, common: look.common, start: look.start }));
    if (ok) this.partPlaced(at);
    return ok;
  }
  private partPlaced(at: XY): void {
    this.sound.play('place');
    this.scene.shakePart(this.session.board.idx(at.x, at.y), performance.now());
    this.fx.puff(this.scene.px(at.x + 0.5), this.scene.py(at.y + 0.5), this.scene.c, 5, '#f1e6c8');
  }
  private turnPart(at: XY, dir: 1 | -1): void {
    const p = this.session.board.partAt(at.x, at.y);
    if (this.edit(() => this.session.turnPart(at.x, at.y, dir))) this.sound.play('rotate');
    else if (p) this.scene.shakePart(this.session.board.idx(at.x, at.y), performance.now());
  }
  private removePart(at: XY): void {
    if (!this.edit(() => this.session.removePart(at.x, at.y))) return;
    this.sound.play('undo');
    this.fx.puff(this.scene.px(at.x + 0.5), this.scene.py(at.y + 0.5), this.scene.c);
  }
  /** 놓인 부품을 옮길 수 있는 칸: 그 부품이 없는 판에서 찾는다 */
  private moveSpots(from: XY, type: PartType): XY[] {
    const s = new Session(this.level, this.host.wallet ? { wallet: this.host.wallet } : {});
    const lay = this.session.layout();
    const r = s.load({ minos: lay.minos, parts: lay.parts.filter((p) => p.x !== from.x || p.y !== from.y) });
    return r.ok ? s.partSpots(type) : [];
  }
  private movePart(from: XY, to: XY): void {
    const lay = this.session.layout();
    const before = this.uids();
    // 배치를 통째로 바꾸면 무르기 한 번이 된다
    const parts = lay.parts.map((p) => (p.x === from.x && p.y === from.y ? { ...p, x: to.x, y: to.y } : p));
    let r = this.session.load({ minos: lay.minos, parts });
    if (r.ok) {
      // uid 가 새로 매겨진다. 새 블록처럼 흔들리지 않게
      for (const u of this.uids()) before.add(u);
      this.changed(before);
    } else {
      // 갈래가 다른 분기점으로 옮긴다: 치우고 새로 놓는다
      const { type } = this.session.board.partAt(from.x, from.y)!;
      r = this.session.removePart(from.x, from.y);
      if (r.ok && !this.session.placePart(to.x, to.y, type).ok) this.session.undo();
      this.changed(before);
    }
    this.partPlaced(to);
  }

  // ================= 키보드 =================
  private onKey(a: KeyAction): void {
    if (a.t === 'resetHold') {
      this.resetK = this.card || this.pop ? 0 : a.k;
      return;
    }
    if (this.card) return this.cardKey(a);
    // 클리어하고 카드가 뜨기까지: 사라진 손의 블록에 하려던 키가 놓인 블록을 집거나 판을 나가게 하지 않는다
    if (this.partyAt !== null && this.cardDue && (a.t === 'arrow' || a.t === 'drop' || a.t === 'rotate' || a.t === 'cancel')) return;
    if (this.pop) {
      const { light, keys } = this.pop;
      if (keys?.(a)) return;
      this.closePop();
      if (!light || a.t === 'cancel' || a.t === 'confirm' || a.t === 'drop' || a.t === 'help') return;
    }
    switch (a.t) {
      case 'arrow':
        return this.arrow(a.dir, a.repeat);
      case 'digit':
        return this.digit(a.n - 1);
      case 'cycle':
        return this.cycle(a.dir);
      case 'rotate':
        if (this.session.held) return this.rotateHeld(a.dir);
        if (this.mode === 'part' && this.cursorCell) return this.turnPart(this.cursorCell, a.dir);
        return;
      case 'drop':
        return this.space();
      case 'cancel':
        if (this.session.held) return this.putDown(false);
        if (this.mode === 'part') return this.setMode('mino');
        if (this.cursorUid !== null) {
          this.cursorUid = null;
          return;
        }
        return this.host.exit();
      case 'mode':
        return this.setMode(this.mode === 'mino' ? 'part' : 'mino');
      case 'delete':
        if (this.mode === 'part' && this.cursorCell) this.removePart(this.cursorCell);
        return;
      case 'confirm':
        return;
      default:
        return this.act(a.t);
    }
  }
  private cardKey(a: KeyAction): void {
    const card = this.card!;
    if (a.t === 'confirm' || a.t === 'drop') card.go();
    else if (a.t === 'arrow' && !a.repeat) card.move(a.dir === 'left' || a.dir === 'up' ? -1 : 1);
    else if (a.t === 'mode') card.move(1);
    else if (a.t === 'cancel') this.closeCard();
    else if (a.t === 'undo' || a.t === 'reset' || a.t === 'sound') {
      if (a.t !== 'sound') this.closeCard();
      this.act(a.t);
    }
  }
  private setMode(m: 'mino' | 'part'): void {
    if (m === 'part' && this.partTypes.length === 0) return this.sound.play('no');
    if (this.session.held) this.putDown(true);
    this.mode = m;
    this.cursorUid = null;
    this.cursorCell = null;
    this.sound.play('move');
    if (m === 'part') this.choosePart(this.partAt);
  }
  private choosePart(k: number): void {
    if (!this.partTypes[k]) return;
    this.partAt = k;
    this.hud.reveal(this.partTypes[k]!);
    this.sound.play('move');
    const stops = this.partStops();
    const c = this.cursorCell;
    if (!c || !stops.some((s) => s.x === c.x && s.y === c.y)) this.cursorCell = this.nearestStop(stops, c ?? { x: (this.level.w - 1) / 2, y: 0 });
  }
  private nearestStop(stops: XY[], c: XY): XY | null {
    let best: XY | null = null;
    for (const s of stops) if (!best || Math.hypot(s.x - c.x, s.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y)) best = s;
    return best;
  }
  /** 부품 커서가 멈추는 칸: 놓을 수 있는 칸 + 내가 놓은 부품 */
  private partStops(): XY[] {
    const type = this.partTypes[this.partAt];
    if (!type) return [];
    const { board } = this.session;
    const mine = [...board.parts.keys()].map((i) => ({ x: i % board.w, y: Math.floor(i / board.w) })).filter((c) => this.session.canEditPart(c.x, c.y));
    return [...this.partSpots(type), ...mine];
  }
  private digit(k: number): void {
    if (this.mode === 'part') return this.choosePart(k);
    const id = this.level.allowed.minos[k];
    if (id) this.pickFromTray(id);
  }
  private cycle(dir: 1 | -1): void {
    if (this.mode === 'part') return this.choosePart((this.partAt + dir + this.partTypes.length) % this.partTypes.length);
    const ids = this.level.allowed.minos;
    const left = new Map(this.session.tray().map((t) => [t.id, t.left]));
    let k = this.lastPick;
    if (k < 0 && dir < 0) k = 0;
    for (let n = 0; n < ids.length; n++) {
      k = (k + dir + ids.length) % ids.length;
      const id = ids[k]!;
      if (left.get(id) !== 0 && this.pickFromTray(id)) return;
    }
  }
  private arrow(dir: Dir4, repeat: boolean): void {
    if (this.mode === 'mino' && this.session.held) {
      if (dir === 'up') return this.rotateHeld(1);
      return this.moveHeld(dir === 'left' ? -1 : dir === 'right' ? 1 : 0, dir === 'down' ? 1 : 0, repeat);
    }
    if (this.mode === 'part') {
      const next = pickToward(this.partStops().map((s) => ({ ...s, id: s })), this.cursorCell, dir);
      if (next) {
        this.cursorCell = { x: next.x, y: next.y };
        this.sound.play('move');
      }
      return;
    }
    const spots = this.liftable().map((uid) => {
      const p = this.session.board.placed.find((q) => q.uid === uid)!;
      const b = bounds(p.cells);
      return { id: uid, x: p.x + b.x + b.w / 2, y: p.y + b.y + b.h / 2 };
    });
    const now = spots.find((s) => s.id === this.cursorUid) ?? null;
    const next = now ? pickToward(spots, now, dir) : spots[spots.length - 1];
    if (!next) return;
    this.cursorUid = next.id;
    this.sound.play('move');
  }
  private space(): void {
    if (this.session.held) return this.dropHeld();
    if (this.mode === 'part') {
      const type = this.partTypes[this.partAt];
      const c = this.cursorCell;
      if (!type || !c) return this.sound.play('no');
      if (this.session.board.partAt(c.x, c.y)) return this.sound.play('no');
      if (!this.placePart(c, this.trayPart(type))) this.hud.nudge(type);
      return;
    }
    if (this.cursorUid !== null) this.liftUp(this.cursorUid);
  }

  // ================= 버튼 =================
  private act(a: HudAct): void {
    this.closePop();
    const before = this.uids();
    switch (a) {
      case 'exit':
        return this.host.exit();
      case 'help':
        return this.openHelp();
      case 'sound':
        this.settings.sound = !this.settings.sound;
        this.sound.setOn(this.settings.sound);
        return this.host.settingsChanged({ ...this.settings, calm: this.host.settings.calm });
      case 'hint':
        return this.giveHint();
      case 'undo':
      case 'redo': {
        if (this.track.dragging) return;
        const old = new Map(this.session.board.placed.map((p) => [p.uid, p]));
        const r = a === 'undo' ? this.session.undo() : this.session.redo();
        if (!r.ok) {
          this.hud.refuse(a);
          return this.sound.play('no');
        }
        this.held = null;
        const left = this.uids();
        for (const [uid, p] of old) if (!left.has(uid)) this.puffBlock(p.x, p.y, p.cells);
        this.sound.play('undo');
        return this.changed(before);
      }
      case 'reset': {
        if (this.track.dragging) return;
        if (this.session.pieces === 0 && !this.session.held) return this.hud.refuse('reset');
        const old = [...this.session.board.placed];
        this.session.reset();
        this.held = null;
        const left = this.uids();
        for (const p of old) if (!left.has(p.uid)) this.puffBlock(p.x, p.y, p.cells);
        this.sound.play('undo');
        this.fx.shake(2);
        return this.changed(before);
      }
    }
  }
  private puffBlock(x: number, y: number, cells: readonly XY[]): void {
    for (const q of cells) this.fx.puff(this.scene.px(x + q.x + 0.5), this.scene.py(y + q.y + 0.5), this.scene.c, 3);
  }

  // ---------- 힌트 ----------
  private findHint(): Hint | null {
    const { board } = this.session;
    const mine = new Set(board.placed.map((p) => p.uid).filter((u) => !this.sceneFixed.has(u)));
    return nextHint(this.level, board, mine, (x, y) => this.session.canEditPart(x, y));
  }
  private get sceneFixed(): ReadonlySet<number> {
    return this.scene.fixedUids;
  }
  private giveHint(): void {
    if (this.isLifted()) this.putDown(true);
    const h = this.findHint();
    if (!h || this.partyAt !== null) {
      this.hud.refuse('hint');
      return this.sound.play('no');
    }
    this.hinted = true;
    this.sound.play('hint');
    const key = JSON.stringify(h);
    const stage = this.hint?.key === key ? Math.min(2, this.hint.stage + 1) : 1;
    this.hint = { key, stage, hint: h };
    const now = performance.now();
    this.flashUntil = now + 2600;
    if (h.t === 'mino') this.hud.reveal(h.mino.id);
    if (h.t === 'part' || h.t === 'turn') this.hud.reveal(h.part.type);
    if (h.t === 'blockMino') {
      const p = this.session.board.placed.find((q) => q.uid === h.uid)!;
      const b = bounds(p.cells);
      this.scene.shake(h.uid, now);
      this.say('치워 볼까?', p.x + b.x + b.w / 2, p.y + b.y);
    } else if (h.t === 'blockPart') {
      this.scene.shakePart(this.session.board.idx(h.x, h.y), now);
      this.say('치워 볼까?', h.x + 0.5, h.y);
    } else if (h.t === 'turn') {
      this.scene.shakePart(this.session.board.idx(h.part.x, h.part.y), now);
      this.say('돌려 볼까?', h.part.x + 0.5, h.part.y);
    }
  }
  private say(text: string, x: number, y: number): void {
    this.note.textContent = text;
    this.note.hidden = false;
    this.note.style.left = `${this.scene.px(x)}px`;
    this.note.style.top = `${this.scene.py(y)}px`;
  }

  // ---------- 창 ----------
  private openPop(p: Popup | null): void {
    this.closePop();
    if (!p) return;
    this.pop = p;
    this.keys.clear();
    this.box.append(p.el);
    if (this.input === 'key') p.focus?.();
  }
  private closePop(): void {
    this.pop?.el.remove();
    this.pop = null;
  }
  private openDemo(key: string): void {
    this.openPop(demoPopup(key, this.pieces, this.host.look, this.settings.calm));
  }
  private openHelp(): void {
    this.openPop(helpPopup(topicsOf(this.level), (k) => this.openDemo(k), () => this.closePop(), this.input === 'pointer' && matchMedia('(hover: none)').matches));
  }

  // ================= 포인터 =================
  private toCell(p: { x: number; y: number }): XY {
    return { x: (p.x - this.scene.x) / this.scene.c, y: (p.y - this.scene.y) / this.scene.c };
  }
  private item(p: Press): TrayItem | null {
    return p.tray === null ? null : (this.session.tray()[p.tray] ?? null);
  }
  /** 그 자리의 내 부품. 터치는 조금 빗나가도 된다 */
  private partNear(p: Press): XY | null {
    const q = this.toCell({ x: p.x0, y: p.y0 });
    const at = { x: Math.floor(q.x), y: Math.floor(q.y) };
    if (this.session.canEditPart(at.x, at.y)) return at;
    if (!p.touch || this.session.board.at(at.x, at.y)) return null;
    for (const [dx, dy] of [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]] as const) {
      const c = { x: Math.floor(q.x + dx), y: Math.floor(q.y + dy) };
      if (this.session.canEditPart(c.x, c.y)) return c;
    }
    return null;
  }
  private uidAt(x: number, y: number): number {
    const c = this.toCell({ x, y });
    const { board } = this.session;
    const cx = Math.floor(c.x);
    const cy = Math.floor(c.y);
    return board.inBounds(cx, cy) ? board.owner[board.idx(cx, cy)]! : 0;
  }

  press(p: Press): boolean {
    if (this.card) return false;
    this.hoverUid = null;
    const q = this.toCell({ x: p.x0, y: p.y0 });
    return p.tray !== null || (q.x > -1 && q.x < this.level.w + 1 && q.y > -2 && q.y < this.level.h + 2);
  }
  tap(p: Press): void {
    const item = this.item(p);
    if (item?.type === 'mino') {
      this.mode = 'mino';
      this.rot[item.id] = ((this.rot[item.id] ?? 0) + 1) % 4;
      this.hud.spin(item.id, 1);
      return this.sound.play('rotate');
    }
    if (item) {
      const type = item.id as PartType;
      const look = this.trayPart(type);
      if (look.dir) this.partLook[type] = { ...look, dir: look.dir === 1 ? -1 : 1 };
      else this.hud.nudge(type);
      return this.sound.play('rotate');
    }
    const at = this.partNear(p);
    if (at) return this.turnPart(at, 1);
    const uid = this.uidAt(p.x0, p.y0);
    if (uid) this.scene.wobble(uid, performance.now(), 1.5);
  }
  long(p: Press): boolean {
    const item = this.item(p);
    if (item?.type !== 'part') return false;
    this.openDemo(item.id);
    return this.pop !== null;
  }
  grab(p: Press): boolean {
    if (this.session.held) this.putDown(true);
    this.note.hidden = true;
    const c = this.toCell(p);
    const item = this.item(p);
    if (item?.type === 'mino') {
      this.mode = 'mino';
      if (!this.pickFromTray(item.id)) return false;
      this.drag = { what: 'mino', dx: 0, dy: p.touch ? -TOUCH_LIFT : 0, over: false, x: c.x, y: c.y };
      Object.assign(this.held!, { x: c.x, y: c.y });
      return true;
    }
    if (item) {
      const type = item.id as PartType;
      if (item.left === 0) {
        this.sound.play('no');
        this.hud.nudge(type);
        return false;
      }
      this.sound.play('pick');
      this.drag = { what: 'part', part: { ...this.trayPart(type) }, from: null, spots: [...this.partSpots(type)], over: null, x: c.x, y: c.y };
      return true;
    }
    const at = this.partNear(p);
    if (at) {
      const part = this.session.board.partAt(at.x, at.y)!;
      this.sound.play('pick');
      this.drag = { what: 'part', part: { ...part }, from: at, spots: [at, ...this.moveSpots(at, part.type)], over: at, x: c.x, y: c.y };
      return true;
    }
    const uid = this.uidAt(p.x0, p.y0);
    if (!uid) return false;
    if (this.sceneFixed.has(uid)) {
      this.scene.wobble(uid, performance.now());
      return false;
    }
    if (!this.liftUp(uid)) return false;
    const h = this.held!;
    const s = this.toCell({ x: p.x0, y: p.y0 });
    this.drag = { what: 'mino', dx: h.x - s.x, dy: p.touch ? Math.min(h.y - s.y, 0) - TOUCH_LIFT * 0.6 : h.y - s.y, over: true, x: h.x, y: h.y };
    return true;
  }
  dragged(p: Press): void {
    const d = this.drag;
    if (!d) return;
    const q = this.toCell(p);
    if (d.what === 'part') {
      d.x = q.x;
      // 놓여 있던 부품은 손가락 밑 그대로, 새 부품은 조금 띄워서
      d.y = q.y - (p.touch && !d.from ? 1.1 : 0);
      let best: XY | null = null;
      let dist = 0.95;
      for (const s of d.spots) {
        const r = Math.hypot(s.x + 0.5 - d.x, s.y + 0.5 - d.y);
        if (r < dist) {
          dist = r;
          best = s;
        }
      }
      if (best && (best.x !== d.over?.x || best.y !== d.over.y)) this.sound.play('move');
      d.over = best;
      return;
    }
    const { held } = this.session;
    if (!held) return;
    d.x = q.x + d.dx;
    d.y = q.y + d.dy;
    d.over = this.overBoard(d.x, d.y);
    if (!d.over) return;
    const was = `${held.x},${held.y}`;
    this.session.dragHeld(d.x, d.y);
    const now = this.session.held!;
    if (`${now.x},${now.y}` !== was) this.sound.play('move');
  }
  private overBoard(x: number, y: number): boolean {
    return x > -0.9 && x < this.level.w + 0.9 && y > -3.2 && y < this.level.h + 1.1;
  }
  drop(): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.what === 'mino') {
      if (!d.over) return this.putDown(false);
      if (this.session.dropError() !== null) {
        this.sound.play('no');
        return this.putDown(true);
      }
      return this.dropHeld();
    }
    const { from, over } = d;
    if (!from) {
      if (over) this.placePart(over, d.part);
      else this.sound.play('undo');
      return;
    }
    if (over) {
      if (over.x !== from.x || over.y !== from.y) this.movePart(from, over);
      return;
    }
    const inside = d.x > 0 && d.x < this.level.w && d.y > -0.5 && d.y < this.level.h;
    if (!inside) this.removePart(from);
    else this.sound.play('no');
  }
  abort(): void {
    this.drag = null;
    this.putDown(true);
  }
  rotate(dir: 1 | -1): void {
    const d = this.drag;
    if (d?.what === 'mino') {
      // 판 밖에서는 자리 걱정 없이 돈다
      if (d.over) return this.rotateHeld(dir);
      const h = this.session.held;
      if (!h || !this.held) return;
      const r = (h.r + dir + 4) % 4;
      if (this.isLifted() || !this.session.hold(h.defId, r).ok) return this.rotateHeld(dir);
      this.held.r = r;
      this.held.rot -= (dir * Math.PI) / 2;
      this.sound.play('rotate');
    } else if (d?.part.dir && !d.from) {
      d.part = { ...d.part, dir: d.part.dir === 1 ? -1 : 1 };
      this.sound.play('rotate');
    }
  }
  scrollAxis(): 'x' | 'y' | null {
    return this.hud.overflow();
  }
  scrollBy(d: number): void {
    this.hud.scrollBy(d);
  }
  hover(x: number, y: number): void {
    const uid = this.uidAt(x, y);
    this.stirred = performance.now();
    this.hoverUid = uid && this.liftable().includes(uid) && !this.card ? uid : null;
    this.box.classList.toggle('can-grab', this.hoverUid !== null);
  }

  // ================= 매 프레임 =================
  private readonly frame = (now: number): void => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const t0 = performance.now();
    // rAF 의 시각은 입력보다 앞설 수 있다
    now = Math.max(now, this.last, this.woke);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.keys.tick(now);
    this.track.tick(now);
    if (this.dead) return;
    if (this.landing && now >= this.landing.at) this.landing.run();
    if (this.partyAt === null) this.elapsed += dt;
    this.advance(dt, now);
    this.moveHand(dt);
    if (!this.restful(now)) {
      this.drawn = now;
      this.render(now, dt);
    }
    this.pop?.frame(now);
    this.cost.push(performance.now() - t0);
    if (this.cost.length > 600) this.cost.splice(0, 300);
  };

  private advance(dt: number, now: number): void {
    // 마지막 마리가 들어가기 직전 0.25초쯤 느려진다
    const slow = this.runner.lastLeft < 1.4 && this.runner.lastLeft > 0 && !this.settings.calm ? 0.3 : 1;
    const wasRunning = !this.runner.settled;
    const t = this.runner.tick(dt * slow);
    this.world = worldAt(this.level, this.session.board, this.runner.actors);
    for (const p of t.events) this.happen(p, now);
    if (t.cells > 0) this.sound.play('step', (this.stepCount += t.cells));
    if (this.runner.settled) {
      this.stepCount = 0;
      if (wasRunning && !this.runner.cleared && this.session.result.hams.length > 0) this.sound.play('stop');
    }
    if (this.partyAt === null && this.runner.cleared && !this.landing && this.emptyHand()) this.party(now);
    if (this.partyAt !== null && !this.card && this.cardDue && now - this.partyAt > CARD_MS) this.showCard();
  }
  private happen({ actor, e }: Passed, now: number): void {
    const { scene } = this;
    const p = scene.hamPos(actor);
    const x = scene.px(p.x);
    const y = scene.py(p.y);
    const play = (e: LiveEvent): void => {
      switch (e.t) {
        case 'sensor':
          this.sound.play('sensor');
          if (e.drive && e.drive.dirs.size > 0) this.sound.play('gear');
          else if (e.drive) this.sound.play('no');
          return;
        case 'seed': {
          const k = (this.level.seeds ?? []).findIndex((s) => s.x === e.x && s.y === e.y);
          if (k < 0) return;
          scene.puffCheeks(actor);
          this.sound.play('seed', this.world.seeds.size - 1);
          this.fx.puff(scene.px(e.x + 0.5), scene.py(e.y + 0.5), scene.c, 6, '#f0d48c');
          const to = this.hud.seedAt(k);
          const box = this.box.getBoundingClientRect();
          this.flying.add(k);
          this.fx.fly(scene.px(e.x + 0.5), scene.py(e.y + 0.5), to.x - box.x, to.y - box.y, scene.c, () => {
            this.flying.delete(k);
            if (this.world.seeds.has(k)) this.hud.popSeed(k);
          });
          return;
        }
        case 'pop':
          this.sound.play('pop');
          return this.fx.puff(x, y, scene.c, 9, '#cfa77c');
        case 'shoo':
          this.sound.play('shoo');
          return this.fx.puff(x, y, scene.c, 4);
        case 'bounce':
          scene.bounceTramp(e.x, e.y, now);
          return this.sound.play('tramp');
        case 'fire':
          scene.fireCannon(e.x, e.y, now);
          this.sound.play('cannon');
          this.fx.shake(2);
          return this.fx.puff(scene.px(e.x + 0.5 + e.dir * 0.6), scene.py(e.y + 0.5), scene.c, 8);
        case 'warp':
          this.sound.play('warp');
          this.fx.puff(scene.px(e.from.x + 0.5), scene.py(e.from.y + 0.5), scene.c, 5, '#cfc0e6');
          return this.fx.puff(scene.px(e.to.x + 0.5), scene.py(e.to.y + 0.5), scene.c, 5, '#cfc0e6');
        case 'home':
          scene.bumpRoof(e.bin, now);
          this.sound.play('home', this.world.home - 1);
          return this.fx.hearts(scene.px(e.bin * 2 + 1), scene.py(this.level.h + 0.4), scene.c);
      }
    };
    play(e);
  }

  // ---------- 클리어 ----------
  private cardDue = false;
  /**
   * 클리어하는 순간 손에 든 것은 내려놓는다. 클리어해도 되면 true.
   * 이미 깬 판을 고치려고 놓인 블록을 집은 동안만 기다린다 (집을 때마다 카드가 뜨면 고칠 수가 없다)
   */
  private emptyHand(): boolean {
    if (this.best && this.isLifted()) return false;
    this.track.release();
    this.drag = null;
    if (this.session.held) {
      this.keys.clear();
      this.putDown(false);
    }
    return this.runner.cleared;
  }
  private party(now: number): void {
    this.partyAt = now;
    this.sound.play('clear');
    const { scene } = this;
    this.level.bins.forEach((b, k) => {
      if (b.red + b.blue > 0) this.fx.confetti(scene.px(k * 2 + 1), scene.py(this.level.h + 0.6), scene.c, 16, k * 0.05);
    });
    this.cardDue = true;
    this.lastReport = this.report();
    const r = this.lastReport;
    const better = !this.best || r.pieces < this.best.pieces || r.seeds.length > this.best.seeds;
    if (!better) return;
    this.best = { pieces: Math.min(r.pieces, this.best?.pieces ?? Infinity), seeds: Math.max(r.seeds.length, this.best?.seeds ?? 0) };
    this.host.cleared(r);
  }
  private lastReport: ClearReport | null = null;
  private report(): ClearReport {
    const { pieces } = this.session;
    return {
      levelId: this.level.id,
      seeds: [...this.session.result.seeds].sort(),
      pieces,
      crown: this.level.par !== undefined && pieces <= this.level.par,
      ms: Math.round(this.elapsed * 1000),
      hinted: this.hinted,
      layout: this.session.layout(),
    };
  }
  private showCard(): void {
    this.cardDue = false;
    this.closePop();
    this.sound.play('card');
    this.card = clearCard(this.lastReport!, this.level.par, this.host, this.scene.sprites, {
      again: () => {
        this.closeCard();
        this.act('reset');
        this.elapsed = 0;
      },
      close: () => this.closeCard(),
      seed: (n) => this.sound.play('seed', n),
      crown: () => this.sound.play('home', 5),
    });
    this.box.append(this.card.el);
    focusMain(this.card);
  }
  private closeCard(): void {
    this.cardDue = false;
    this.card?.destroy();
    this.card = null;
  }

  // ---------- 손 ----------
  private moveHand(dt: number): void {
    const s = this.session.held;
    const h = this.held;
    if (!s || !h) {
      if (h && !s) this.held = null;
      return;
    }
    const d = this.drag?.what === 'mino' ? this.drag : null;
    let to = poseCenter(s.defId, s);
    let lift = 1;
    if (d && !d.over) to = { x: d.x, y: d.y };
    else if (d) {
      // 붙은 자리에서 손가락 쪽으로 살짝 끌린다
      const pull = (v: number) => Math.max(-0.22, Math.min(0.22, v * 0.35));
      to = { x: to.x + pull(d.x - to.x), y: to.y + pull(d.y - to.y) };
    }
    if (this.settings.calm) lift = 0.4;
    // 40ms 안에 95%
    const k = 1 - Math.exp(-dt / 0.013);
    const vx = (to.x - h.x) / Math.max(dt, 1 / 120);
    h.x += (to.x + this.bump.x - h.x) * k;
    h.y += (to.y + this.bump.y - h.y) * k;
    this.bump.x *= Math.exp(-dt / 0.04);
    this.bump.y *= Math.exp(-dt / 0.04);
    h.lift += (lift - h.lift) * (1 - Math.exp(-dt / 0.045));
    // 회전 80ms, 옮길 때 기울기
    const tilt = this.settings.calm ? 0 : Math.max(-0.13, Math.min(0.13, vx * 0.006));
    h.rot += (tilt - h.rot) * (1 - Math.exp(-dt / 0.027));
  }

  // ---------- 그리기 ----------
  private render(now: number, dt: number): void {
    const { ctx, scene, session, at } = this;
    const { dpr } = scene;
    const off = this.fx.tick(dt);
    const d = this.drag;
    const over = session.held !== null && (d?.what !== 'mino' || d.over);
    let ghost: Frame['ghost'] = null;
    let trail: Frame['trail'] = null;
    if (over) {
      const g = session.ghost()!;
      const ok = session.dropError() === null;
      if (insideBoard(g.defId, g)) ghost = { ...g, ok };
      if (ok && this.settings.preview) trail = session.preview();
    }
    const hint = this.hint;
    let hintMino: Frame['hintMino'] = null;
    let hintPart: PartView | null = null;
    if (hint && hint.stage >= 2 && !session.held) {
      if (hint.hint.t === 'mino') hintMino = { defId: hint.hint.mino.id, r: hint.hint.mino.r, x: hint.hint.mino.x, y: hint.hint.mino.y };
    }
    // 힌트 자리는 블록을 들고 있는 동안에도 남아 있어야 따라 놓을 수 있다
    if (hint && hint.stage >= 2 && session.held && hint.hint.t === 'mino') hintMino = { defId: hint.hint.mino.id, r: hint.hint.mino.r, x: hint.hint.mino.x, y: hint.hint.mino.y };
    if (hint && ((hint.stage >= 2 && hint.hint.t === 'part') || hint.hint.t === 'turn')) hintPart = this.hintPartView((hint.hint as { part: { x: number; y: number; type: PartType; dir?: string } }).part);
    const cue = this.cue();
    if (this.guide && cue.t === 'none' && d?.what === 'mino') {
      const h = this.findHint();
      if (h?.t === 'mino') hintMino = { defId: h.mino.id, r: h.mino.r, x: h.mino.x, y: h.mino.y };
    }
    const keyPart = this.mode === 'part' && this.input === 'key' ? this.partTypes[this.partAt] : undefined;
    let partHeld: PartView | null = null;
    if (d?.what === 'part') {
      const o = d.over;
      partHeld = { type: d.part.type, part: d.part, x: o ? o.x + 0.5 : d.x, y: o ? o.y + 0.5 : d.y };
    }
    const f: Frame = {
      now,
      calm: this.settings.calm,
      world: this.world,
      actors: this.runner.actors,
      running: !this.runner.settled,
      rewinding: this.runner.rewinding,
      partyAt: this.partyAt,
      held: this.held,
      ghost,
      trail,
      hintMino,
      hintPart,
      spots: d?.what === 'part' ? d.spots : keyPart ? this.partSpots(keyPart) : null,
      cursorUid: this.cursorUid ?? (this.track.active === null ? this.hoverUid : null),
      cursorCell: d?.what === 'part' ? d.over : keyPart ? this.cursorCell : null,
      partHeld,
      hidePart: d?.what === 'part' && d.from ? session.board.idx(d.from.x, d.from.y) : null,
      eaten: this.host.eaten,
    };
    const from = (dx: number, dy: number) => ctx.setTransform(dpr, 0, 0, dpr, Math.round((dx - at.x) * dpr), Math.round((dy - at.y) * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    from(off.x, off.y);
    scene.draw(ctx, f);
    from(0, 0);
    this.fx.draw(ctx);
    this.paintSky(now, off, dpr);
    this.paintHand(f, dpr);
    this.guide?.frame(cue, now);
    this.syncHud(now);
  }
  private paintSky(now: number, off: XY, dpr: number): void {
    const { skyCv, skyCtx: g, scene, cv, at } = this;
    const cats = scene.escaping(at.x, at.x + cv.width / dpr);
    skyCv.hidden = !this.fx.aloft && cats.length === 0;
    if (skyCv.hidden) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, skyCv.width, skyCv.height);
    if (cats.length > 0) {
      // 판 캔버스가 이미 그린 곳은 빼고, 이어지는 바깥만
      g.save();
      g.beginPath();
      g.rect(0, 0, skyCv.width, skyCv.height);
      g.rect(Math.round(at.x * dpr), Math.round(at.y * dpr), cv.width, cv.height);
      g.clip('evenodd');
      g.setTransform(dpr, 0, 0, dpr, Math.round(off.x * dpr), Math.round(off.y * dpr));
      scene.live(g, () => cats.forEach((paint) => paint(g, now)));
      g.restore();
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    scene.live(g, () => this.fx.drawSky(g, (x, y, size, rot) => scene.sprites.mid(g, 'seed', x, y, size, { rot })));
  }
  private paintHand(f: Frame, dpr: number): void {
    const { handCv, handCtx: g, scene } = this;
    const h = f.held ?? f.partHeld;
    handCv.hidden = !h;
    if (!h) return;
    const px = (v: number) => Math.round(v * dpr);
    const x = px(scene.px(h.x)) - handCv.width / 2;
    const y = px(scene.py(h.y)) - handCv.height / 2;
    handCv.style.transform = `translate(${Math.round(x) / dpr}px, ${Math.round(y) / dpr}px)`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, handCv.width, handCv.height);
    g.setTransform(dpr, 0, 0, dpr, -Math.round(x), -Math.round(y));
    scene.drawHeld(g, f);
  }
  private hintPartView(p: { x: number; y: number; type: PartType; dir?: string }): PartView {
    const dir = p.dir === 'ccw' || p.dir === 'left' ? -1 : 1;
    const now = this.session.board.partAt(p.x, p.y);
    return { type: p.type, part: now ? { ...now, dir } : { type: p.type, dir }, x: p.x, y: p.y };
  }
  private syncHud(now: number): void {
    const { session, runner } = this;
    const h = this.hint?.hint;
    const flash = h && now < this.flashUntil ? (h.t === 'mino' ? h.mino.id : h.t === 'part' ? h.part.type : null) : null;
    const seeds = new Set([...this.world.seeds].filter((k) => !this.flying.has(k)));
    const front = runner.actors.findIndex((a) => !this.scene.isHome(a));
    const waits = runner.settled && session.result.hams.some((q) => q.outcome === 'wait');
    this.hud.sync({
      tray: session.tray(),
      rot: this.rot,
      part: (t) => this.trayPart(t.id as PartType),
      keys: this.input === 'key' ? this.mode : null,
      picked: session.held?.defId ?? (this.drag?.what === 'part' ? this.drag.part.type : this.mode === 'part' && this.input === 'key' ? (this.partTypes[this.partAt] ?? null) : null),
      flash,
      seeds,
      pieces: session.pieces,
      home: this.world.home,
      current: this.partyAt !== null ? -1 : front < 0 ? this.world.home : front,
      canUndo: session.canUndo,
      canRedo: session.canRedo,
      canReset: session.pieces > 0,
      sound: this.settings.sound,
      money: session.money,
      resetK: this.resetK,
      mood: this.partyAt !== null ? 'cheer' : this.flying.size > 0 ? 'wow' : now - this.woke > 60000 && waits ? 'sleep' : waits ? 'think' : 'cheer',
    });
  }

  /** 첫 판: 지금 할 것 하나 */
  private cue(): GuideCue {
    if (!this.guide || this.partyAt !== null || this.pop || this.landing || this.drag || !this.runner.settled) return { t: 'none' };
    const h = this.findHint();
    if (h?.t !== 'mino') return { t: 'none' };
    const { mino } = h;
    const { scene } = this;
    const box = this.box.getBoundingClientRect();
    const tile = this.hud.tile(mino.id)!.getBoundingClientRect();
    const tx = tile.x - box.x + tile.width / 2;
    const ty = tile.y - box.y + tile.height / 2;
    const goal = poseCenter(mino.id, mino);
    const same = (r: number) => shapeKey(mino.id, r) === shapeKey(mino.id, mino.r);
    if (this.input === 'pointer') {
      if (!same(this.rot[mino.id] ?? 0)) return { t: 'tap', x: tx, y: ty };
      return { t: 'drag', x: tx, y: ty, tx: scene.px(goal.x), ty: scene.py(goal.y) };
    }
    const held = this.session.held;
    if (held?.defId !== mino.id) return { t: 'key', label: String(this.level.allowed.minos.indexOf(mino.id) + 1), x: tx, y: ty + tile.height / 2 + 14 };
    const at = poseCenter(held.defId, held);
    const b = bounds(poseCells(held.defId, held.r));
    const y = scene.py(at.y + b.h / 2) + scene.c * 0.9;
    if (!same(held.r)) return { t: 'key', label: '↑', x: scene.px(at.x), y };
    if (Math.abs(at.x - goal.x) > 0.1) {
      const left = goal.x < at.x;
      return { t: 'key', label: left ? '←' : '→', x: scene.px(at.x + (left ? -1 : 1) * (b.w / 2 + 0.8)), y: scene.py(at.y) };
    }
    return { t: 'key', label: 'Space', x: scene.px(at.x), y };
  }
}

/** 돌려도 똑같은 모양인지 견주는 열쇠 */
function shapeKey(id: string, r: number): string {
  const cells = poseCells(id, r);
  const b = bounds(cells);
  return cells.map((c) => `${c.x - b.x},${c.y - b.y},${c.cell.inner}`).sort().join(' ');
}

/** 지금 자리에서 그 방향으로 가장 가까운 것 */
function pickToward<T extends { x: number; y: number }>(all: T[], from: XY | null, dir: Dir4): T | null {
  if (!from) return all[0] ?? null;
  let best: T | null = null;
  let score = Infinity;
  for (const s of all) {
    const dx = s.x - from.x;
    const dy = s.y - from.y;
    const main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
    if (main < 0.01) continue;
    const side = Math.abs(dir === 'left' || dir === 'right' ? dy : dx);
    const v = main + side * 2.2;
    if (v < score) {
      score = v;
      best = s;
    }
  }
  return best;
}

export const mountGame: MountGame = (root, level, host): GameHandle & { game: Game | null } => {
  const out: GameHandle & { game: Game | null } = { game: null, destroy: () => undefined };
  let dead = false;
  out.destroy = () => {
    dead = true;
    out.game?.destroy();
  };
  root.replaceChildren(el('div', `g g-room-${host.look.room} g-wait`));
  void loadSprites()
    .then(async (sp) => {
      await Promise.all([sp.atlas?.need(host.look.skin), host.look.hat && sp.atlas?.need('dress')]).catch(() => undefined);
      if (!dead) out.game = new Game(root, level, host, sp);
    })
    .catch((e: unknown) => {
      console.error(e);
      if (!dead) host.exit();
    });
  return out;
};
