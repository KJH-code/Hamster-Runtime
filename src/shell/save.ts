/**
 * v2 저장. localStorage 키 하나에 통째로 둔다 (옛 v1 키는 건드리지 않는다).
 * 여러 탭: 모든 변경은 "다시 읽기 → 합치기 → 바꾸기 → 쓰기" 한 번으로 한다.
 * 씨앗·클리어·산 물건은 합집합, 기록은 더 좋은 쪽, 차림·설정은 저장소에 있는(나중) 쪽.
 */
import { HATS, ROOMS, SKINS, type HatId, type Room, type Skin } from '../art/names';
import { SHOP, shopItem } from '../data/shop';
import type { ClearReport, GameSettings, Look } from '../game/contract';

export const SAVE_KEY = 'hamster-runtime:v2';
export const SAVE_VERSION = 2;

export interface LevelRecord {
  cleared: boolean;
  /** 지금까지 먹은 씨앗 번호 (0~2) */
  seeds: number[];
  bestPieces: number | null;
  crown: boolean;
  bestMs: number | null;
  /** 힌트 없이 깬 적이 한 번도 없음 */
  hinted: boolean;
}
export interface MadeLevel {
  id: string;
  name: string;
  /** 공유 코드 (#m=…) */
  code: string;
  at: number;
}
export interface SaveData {
  v: typeof SAVE_VERSION;
  /** "처음부터" 를 할 때마다 1 증가. 다른 탭의 옛 기록이 되살아나지 않게 */
  epoch: number;
  levels: Record<string, LevelRecord>;
  /** 산 물건 ("hat:cap") */
  owned: string[];
  look: Look;
  settings: GameSettings;
  /** 만난 것 ("ham:big:red", "cat") */
  met: string[];
  /** 데일리·로그라이크가 자유롭게 쓰는 칸 */
  modes: Record<string, unknown>;
  /** 모드가 준 씨앗 누계 */
  bonus: number;
  /** 모드에서 쓴 씨앗 누계 (옷장에서 쓴 것은 owned 의 값으로 센다) */
  used: number;
  made: MadeLevel[];
  /** 지운 만든 레벨 id (합칠 때 되살아나지 않게) */
  gone: string[];
  /** 마지막으로 연 판 */
  last: string | null;
}

export function emptySave(): SaveData {
  return {
    v: SAVE_VERSION,
    epoch: 0,
    levels: {},
    owned: [],
    look: { hat: null, skin: 'wood', room: 'den' },
    settings: { sound: true, calm: false, preview: true },
    met: [],
    modes: {},
    bonus: 0,
    used: 0,
    made: [],
    gone: [],
    last: null,
  };
}

// ---------------- 읽기 (깨진 값 방어) ----------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const best = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string'))] : []);
const seedList = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is number => n === 0 || n === 1 || n === 2))].sort() : [];

function has(data: SaveData, key: string): boolean {
  const item = shopItem(key);
  return !!item && (item.price === 0 || data.owned.includes(key));
}

function fixLook(data: SaveData, v: unknown): Look {
  const o = isObj(v) ? v : {};
  const hat = HATS.includes(o.hat as HatId) && has(data, `hat:${String(o.hat)}`) ? (o.hat as HatId) : null;
  const skin = SKINS.includes(o.skin as Skin) && has(data, `skin:${String(o.skin)}`) ? (o.skin as Skin) : 'wood';
  const room = ROOMS.includes(o.room as Room) && has(data, `room:${String(o.room)}`) ? (o.room as Room) : 'den';
  return { hat, skin, room };
}

export type ParseStatus = 'ok' | 'empty' | 'broken' | 'newer';

export function parseSave(raw: string | null): { data: SaveData; status: ParseStatus } {
  const data = emptySave();
  if (raw === null) return { data, status: 'empty' };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { data, status: 'broken' };
  }
  if (!isObj(o)) return { data, status: 'broken' };
  if (typeof o.v === 'number' && o.v > SAVE_VERSION) return { data, status: 'newer' };
  if (o.v !== SAVE_VERSION) return { data, status: 'broken' };

  data.epoch = count(o.epoch);
  if (isObj(o.levels)) {
    for (const [id, r] of Object.entries(o.levels)) {
      if (!isObj(r)) continue;
      data.levels[id] = {
        cleared: r.cleared === true,
        seeds: seedList(r.seeds),
        bestPieces: best(r.bestPieces),
        crown: r.crown === true,
        bestMs: best(r.bestMs),
        hinted: r.hinted === true,
      };
    }
  }
  data.owned = strings(o.owned).filter((k) => shopItem(k));
  data.look = fixLook(data, o.look);
  if (isObj(o.settings)) {
    for (const k of ['sound', 'calm', 'preview'] as const) {
      const v = o.settings[k];
      if (typeof v === 'boolean') data.settings[k] = v;
    }
  }
  data.met = strings(o.met);
  if (isObj(o.modes)) data.modes = { ...o.modes };
  data.bonus = count(o.bonus);
  data.used = count(o.used);
  data.gone = strings(o.gone);
  if (Array.isArray(o.made)) {
    for (const m of o.made) {
      if (!isObj(m) || typeof m.id !== 'string' || typeof m.code !== 'string') continue;
      data.made.push({ id: m.id, code: m.code, name: typeof m.name === 'string' ? m.name : '', at: count(m.at) });
    }
  }
  data.last = typeof o.last === 'string' ? o.last : null;
  return { data, status: 'ok' };
}

// ---------------- 합치기 ----------------

const min = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.min(a, b));
const union = <T>(a: T[], b: T[]): T[] => [...new Set([...a, ...b])];

function mergeRecord(a: LevelRecord, b: LevelRecord): LevelRecord {
  return {
    cleared: a.cleared || b.cleared,
    seeds: union(a.seeds, b.seeds).sort(),
    bestPieces: min(a.bestPieces, b.bestPieces),
    crown: a.crown || b.crown,
    bestMs: min(a.bestMs, b.bestMs),
    hinted: a.cleared && b.cleared ? a.hinted && b.hinted : a.cleared ? a.hinted : b.hinted,
  };
}

/** newer 는 차림·설정·모드 칸처럼 하나만 고를 수 있는 값에서 이긴다 */
export function mergeSave(older: SaveData, newer: SaveData): SaveData {
  if (older.epoch !== newer.epoch) return structuredClone(older.epoch > newer.epoch ? older : newer);
  const levels: Record<string, LevelRecord> = { ...older.levels };
  for (const [id, r] of Object.entries(newer.levels)) levels[id] = levels[id] ? mergeRecord(levels[id], r) : r;
  const gone = union(older.gone, newer.gone);
  const made = new Map([...older.made, ...newer.made].map((m) => [m.id, m]));
  for (const id of gone) made.delete(id);
  return structuredClone({
    v: SAVE_VERSION,
    epoch: newer.epoch,
    levels,
    owned: union(older.owned, newer.owned),
    look: newer.look,
    settings: newer.settings,
    met: union(older.met, newer.met),
    modes: { ...older.modes, ...newer.modes },
    bonus: Math.max(older.bonus, newer.bonus),
    used: Math.max(older.used, newer.used),
    made: [...made.values()],
    gone,
    last: newer.last ?? older.last,
  });
}

// ---------------- 순수 변경 ----------------

export function levelSeeds(data: SaveData): number {
  return Object.values(data.levels).reduce((n, r) => n + r.seeds.length, 0);
}
/** 지갑 = 레벨에서 처음 먹은 씨앗 + 모드가 준 씨앗 − 쓴 씨앗 */
export function wallet(data: SaveData): number {
  const shop = SHOP.reduce((n, i) => n + (data.owned.includes(i.key) ? i.price : 0), 0);
  return Math.max(0, levelSeeds(data) + data.bonus - data.used - shop);
}

export function applyClear(data: SaveData, r: ClearReport): void {
  const next: LevelRecord = {
    cleared: true,
    seeds: seedList(r.seeds),
    bestPieces: best(r.pieces),
    crown: r.crown,
    bestMs: best(r.ms),
    hinted: r.hinted,
  };
  const prev = data.levels[r.levelId];
  data.levels[r.levelId] = prev ? mergeRecord(prev, next) : next;
}

export function owns(data: SaveData, key: string): boolean {
  return has(data, key);
}
/** 돈이 모자라거나 이미 있으면 false */
export function applyBuy(data: SaveData, key: string): boolean {
  const item = shopItem(key);
  if (!item || has(data, key) || wallet(data) < item.price) return false;
  data.owned.push(key);
  return true;
}

// ---------------- 저장소 ----------------

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function createStore(storage: () => StorageLike | null) {
  let memory = emptySave();
  /** 마지막 쓰기가 실패했으면 저장소보다 메모리가 새것이다 */
  let dirty = false;

  /** 저장소와 메모리를 합친 최신 상태. writable = 써도 되는가 */
  function read(): { data: SaveData; writable: boolean } {
    let raw: string | null;
    try {
      const s = storage();
      if (!s) return { data: structuredClone(memory), writable: false };
      raw = s.getItem(SAVE_KEY);
    } catch {
      return { data: structuredClone(memory), writable: false };
    }
    const { data, status } = parseSave(raw);
    // 더 새 버전이 쓴 저장은 덮어쓰지 않는다
    if (status === 'newer') return { data: structuredClone(memory), writable: false };
    if (status === 'broken') {
      try {
        storage()?.setItem(`${SAVE_KEY}:broken`, raw!);
      } catch {
        /* 백업 실패는 무시 */
      }
    }
    if (status !== 'ok') return { data: structuredClone(memory), writable: true };
    return { data: dirty ? mergeSave(data, memory) : mergeSave(memory, data), writable: true };
  }

  return {
    get(): SaveData {
      memory = read().data;
      return structuredClone(memory);
    },
    update<T>(change: (data: SaveData) => T): T {
      const { data, writable } = read();
      const result = change(data);
      memory = data;
      dirty = true;
      if (writable) {
        try {
          storage()?.setItem(SAVE_KEY, JSON.stringify(data));
          dirty = false;
        } catch {
          /* 이번 세션 동안만 메모리에 남는다 */
        }
      }
      return result;
    },
  };
}

const store = createStore(() => (typeof localStorage === 'undefined' ? null : localStorage));

export const getSave = (): SaveData => store.get();
export const updateSave = <T>(change: (d: SaveData) => T): T => store.update(change);

export const recordClear = (r: ClearReport): void => updateSave((d) => applyClear(d, r));
export const buy = (key: string): boolean => updateSave((d) => applyBuy(d, key));
/** 가진 것만 입는다 */
export const setLook = (patch: Partial<Look>): void =>
  updateSave((d) => {
    d.look = fixLook(d, { ...d.look, ...patch });
  });
export const setSettings = (patch: Partial<GameSettings>): void =>
  updateSave((d) => {
    d.settings = { ...d.settings, ...patch };
  });
export const markMet = (keys: string[]): void =>
  updateSave((d) => {
    d.met = union(d.met, keys);
  });
export const addSeeds = (n: number): void =>
  updateSave((d) => {
    d.bonus += count(n);
  });
/** 지갑이 모자라면 쓰지 않고 false */
export const spendSeeds = (n: number): boolean =>
  updateSave((d) => {
    if (wallet(d) < count(n)) return false;
    d.used += count(n);
    return true;
  });
/** 모드 칸 읽고 고치기. change 에는 저장소의 최신 값이 온다 */
export const updateMode = (key: string, change: (prev: unknown) => unknown): void =>
  updateSave((d) => {
    d.modes[key] = change(d.modes[key]);
  });
export const putMade = (m: MadeLevel): void =>
  updateSave((d) => {
    d.gone = d.gone.filter((id) => id !== m.id);
    d.made = [...d.made.filter((x) => x.id !== m.id), m];
  });
export const removeMade = (id: string): void =>
  updateSave((d) => {
    d.made = d.made.filter((x) => x.id !== id);
    d.gone = union(d.gone, [id]);
  });
/** 처음부터. 설정은 남긴다 */
export const resetSave = (): void =>
  updateSave((d) => {
    Object.assign(d, { ...emptySave(), epoch: d.epoch + 1, settings: d.settings });
  });
