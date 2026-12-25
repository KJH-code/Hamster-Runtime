/**
 * 그림 불러오기와 그리기. 이름은 `names.ts` 의 `art.*()` 로 만든다.
 *
 * 앵커(x, y 가 가리키는 곳)
 * - 칸 왼쪽 위: block, fixed(모양 상자의 왼쪽 위), tube, gear, motor, elbow, door, sensor, tramp, cannon, warp, seed, cat(2×1 칸), hopper
 * - 변의 가운데: ring, open, plug
 * - 칸 가운데: ham, hat, dress (모자는 햄스터와 같은 x, y 로 겹친다. dress 는 한 칸 = 512px)
 * - 판 바닥선의 왼쪽 끝: house/body, house/roof
 * - 그림 왼쪽 위: frame, big, title, crown, seedicon
 *
 * flip·rot 은 칸 단위 그림이면 그 상자의 가운데를 축으로, 나머지는 앵커를 축으로 돈다.
 * 그래서 왼쪽 트램폴린·대포나 돌린 ㄱ자 관도 같은 칸의 (x, y) 를 그대로 넘기면 된다.
 */
import { artUrl } from './url';
import { CELL_PX, type AtlasManifest, type Skin } from './names';

export interface DrawOpts {
  /** 좌우 반전 */
  flip?: boolean;
  /** 시계 방향 라디안 */
  rot?: number;
  alpha?: number;
  /** 그림의 일부만: 앵커 기준 [x, y, w, h] (원본 px). 틀 기둥·막대를 잘라 쓸 때 */
  crop?: readonly [number, number, number, number];
}

export interface Atlas {
  /** 앵커가 (x, y) 에 오게 그린다. scale 1 = 한 칸 128px */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale?: number, opts?: DrawOpts): void;
  /** 목록에 있는 이름인가 (스킨 시트를 아직 안 불렀어도 true) */
  has(name: string): boolean;
  /** 지금 진짜 그림을 그릴 수 있는가 (시트까지 다 받았는가) */
  loaded(name: string): boolean;
  /** 그림의 크기와 앵커 위치 (원본 px) */
  size(name: string): { w: number; h: number; ox: number; oy: number } | null;
  /** DOM 용 주소 (blob:). 같은 이름은 한 번만 만든다 */
  url(name: string): Promise<string>;
  /** 블록 스킨·옷장(dress) 시트를 불러온다. 여러 번 불러도 된다. wood 는 loadAtlas 가 미리 부른다 */
  need(skin: Skin | 'dress'): Promise<void>;
}

/** 상자 가운데를 축으로 도는 그림들의 상자 크기(칸) */
const BOX: Record<string, readonly [number, number]> = {
  tube: [1, 1], gear: [1, 1], motor: [1, 1], elbow: [1, 1], door: [1, 1], sensor: [1, 1],
  tramp: [1, 1], cannon: [1, 1], warp: [1, 1], seed: [1, 1], hopper: [1, 1], cat: [2, 1],
};

/** 필요할 때만 부르는 시트의 이름표: 스킨 이름 또는 'dress'. 공용 시트는 undefined */
const skinOf = (sheet: string) => /^(?:skin-|(?=dress))(\w+?)(?:-\d+)?\./.exec(sheet)?.[1];

type Sheet = HTMLImageElement | ImageBitmap;

async function loadImage(url: string): Promise<Sheet> {
  // <img> 는 처음 그릴 때(그리고 브라우저가 풀어 둔 것을 버릴 때마다) 압축을 다시 풀어 100ms 넘게 멈춘다.
  // ImageBitmap 은 뒤에서 한 번만 풀고 그대로 남는다
  try {
    const res = await fetch(url);
    if (res.ok) return await createImageBitmap(await res.blob());
  } catch {
    /* 못 쓰는 브라우저면 아래로 */
  }
  const im = new Image();
  im.src = url;
  try {
    await im.decode();
  } catch {
    throw new Error(`그림을 불러오지 못했다: ${url}`);
  }
  return im;
}

/** base = atlas.json 이 있는 폴더 (예: 'art'). 공용 시트와 wood 스킨까지 불러온 뒤 끝난다 */
export async function loadAtlas(base: string): Promise<Atlas> {
  const root = base.replace(/\/+$/, '');
  const res = await fetch(artUrl(`${root}/atlas.json`));
  if (!res.ok) throw new Error(`atlas.json 을 불러오지 못했다 (${res.status})`);
  const man = (await res.json()) as AtlasManifest;
  const sprites = new Map(Object.entries(man.sprites));
  const images: (Sheet | null)[] = man.sheets.map(() => null);
  const pending = new Map<number, Promise<void>>();
  const warned = new Set<string>();
  const urls = new Map<string, Promise<string>>();

  const sheet = (i: number): Promise<void> => {
    const old = pending.get(i);
    if (old) return old;
    const p = loadImage(artUrl(`${root}/${man.sheets[i]}`)).then((im) => {
      images[i] = im;
    });
    pending.set(i, p);
    p.catch(() => pending.delete(i)); // 다음에 다시 시도할 수 있게
    return p;
  };
  const sheetsWhere = (f: (skin: string | undefined) => boolean) =>
    Promise.all(man.sheets.flatMap((s, i) => (f(skinOf(s)) ? [sheet(i)] : [])));

  const missing = (ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale: number, why: string) => {
    if (!warned.has(name)) {
      warned.add(name);
      console.warn(`[atlas] ${why}: ${name}`);
    }
    ctx.save();
    ctx.fillStyle = '#ff4fa3';
    ctx.fillRect(x, y, CELL_PX * scale, CELL_PX * scale);
    ctx.restore();
  };

  const atlas: Atlas = {
    draw(ctx, name, x, y, scale = 1, opts) {
      const s = sprites.get(name);
      if (!s) return missing(ctx, name, x, y, scale, '없는 그림');
      const im = images[s[0]];
      if (!im) return missing(ctx, name, x, y, scale, '시트를 아직 안 불렀다 (need)');
      let [, sx, sy, w, h] = s;
      let left = -s[5];
      let top = -s[6];
      const c = opts?.crop;
      if (c) {
        const l = Math.max(left, c[0]);
        const t = Math.max(top, c[1]);
        w = Math.min(left + w, c[0] + c[2]) - l;
        h = Math.min(top + h, c[1] + c[3]) - t;
        if (w <= 0 || h <= 0) return;
        sx += l - left;
        sy += t - top;
        left = l;
        top = t;
      }
      const alpha = opts?.alpha ?? 1;
      const rot = opts?.rot ?? 0;
      const flip = opts?.flip ?? false;
      const oldAlpha = ctx.globalAlpha;
      if (alpha !== 1) ctx.globalAlpha = oldAlpha * alpha;
      if (rot === 0 && !flip) {
        ctx.drawImage(im, sx, sy, w, h, x + left * scale, y + top * scale, w * scale, h * scale);
      } else {
        const box = BOX[name.slice(0, name.indexOf('/') < 0 ? undefined : name.indexOf('/'))];
        const px = box ? (box[0] * CELL_PX) / 2 : 0;
        const py = box ? (box[1] * CELL_PX) / 2 : 0;
        ctx.save();
        ctx.translate(x + px * scale, y + py * scale);
        ctx.rotate(rot);
        ctx.scale(flip ? -scale : scale, scale);
        ctx.drawImage(im, sx, sy, w, h, left - px, top - py, w, h);
        ctx.restore();
      }
      if (alpha !== 1) ctx.globalAlpha = oldAlpha;
    },
    has: (name) => sprites.has(name),
    loaded: (name) => !!images[sprites.get(name)?.[0] ?? -1],
    size(name) {
      const s = sprites.get(name);
      return s ? { w: s[3], h: s[4], ox: s[5], oy: s[6] } : null;
    },
    url(name) {
      const old = urls.get(name);
      if (old) return old;
      const p = (async () => {
        const s = sprites.get(name);
        if (!s) throw new Error(`없는 그림: ${name}`);
        await sheet(s[0]);
        const cv = document.createElement('canvas');
        cv.width = s[3];
        cv.height = s[4];
        cv.getContext('2d')!.drawImage(images[s[0]]!, s[1], s[2], s[3], s[4], 0, 0, s[3], s[4]);
        const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok));
        if (!blob) throw new Error(`그림을 만들지 못했다: ${name}`);
        return URL.createObjectURL(blob);
      })();
      urls.set(name, p);
      p.catch(() => urls.delete(name));
      return p;
    },
    need: (skin) => sheetsWhere((k) => k === skin).then(() => undefined),
  };
  await sheetsWhere((k) => k === undefined || k === 'wood');
  return atlas;
}
