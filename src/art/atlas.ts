/**
 * 그림 로더 (임시판). 그림 담당의 완성본이 오면 이 파일은 그것으로 바뀐다. API 는 그대로다.
 * 그림이 없으면 이름에 맞춘 단색 네모를 그려서 배치만 확인할 수 있게 한다.
 */
import { CELL_PX, type AtlasManifest, type Skin } from './names';

export interface DrawOpts {
  flip?: boolean;
  /** 라디안. 앵커를 중심으로 돈다 */
  rot?: number;
  alpha?: number;
}
export interface Atlas {
  has(name: string): boolean;
  /** 앵커가 (x, y) 에 오게 그린다. scale 1 = 한 칸 128px */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, scale?: number, opts?: DrawOpts): void;
  /** DOM 용 그림 주소 (blob:) */
  url(name: string): Promise<string>;
  /** 스킨 시트를 불러온다 */
  need(skin: Skin): Promise<void>;
}

export async function loadAtlas(base = 'art/'): Promise<Atlas> {
  let man: AtlasManifest = { sheets: [], sprites: {} };
  let imgs: HTMLImageElement[] = [];
  try {
    const r = await fetch(base + 'atlas.json');
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) {
      man = (await r.json()) as AtlasManifest;
      imgs = await Promise.all(
        man.sheets.map(async (s) => {
          const im = new Image();
          im.src = base + s;
          await im.decode();
          return im;
        }),
      );
    }
  } catch {
    /* 그림이 아직 없다 */
  }
  return {
    has: (n) => n in man.sprites,
    draw(ctx, name, x, y, scale = 1, opts = {}) {
      const s = man.sprites[name];
      ctx.save();
      ctx.translate(x, y);
      if (opts.rot) ctx.rotate(opts.rot);
      ctx.scale(opts.flip ? -scale : scale, scale);
      if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
      if (s) ctx.drawImage(imgs[s[0]]!, s[1], s[2], s[3], s[4], -s[5], -s[6], s[3], s[4]);
      else {
        ctx.fillStyle = '#c98fae88';
        ctx.fillRect(8, 8, CELL_PX - 16, CELL_PX - 16);
      }
      ctx.restore();
    },
    async url(name) {
      const s = man.sprites[name];
      const c = document.createElement('canvas');
      c.width = s?.[3] ?? 1;
      c.height = s?.[4] ?? 1;
      if (s) c.getContext('2d')!.drawImage(imgs[s[0]]!, s[1], s[2], s[3], s[4], 0, 0, s[3], s[4]);
      return new Promise((ok) => c.toBlob((b) => ok(b ? URL.createObjectURL(b) : '')));
    },
    async need() {},
  };
}
