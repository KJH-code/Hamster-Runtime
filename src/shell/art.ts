/**
 * 메뉴(DOM)용 그림. 아틀라스(public/art/atlas.json)가 있으면 그것을, 없으면 CSS 모양(.fb)을 보여 준다.
 */
import { art, BIG_HAT, roomUrl, type AtlasManifest, type HatId, type Room, type Skin } from '../art/names';
import { artUrl } from '../art/url';
import { h } from './dom';

interface Sheet {
  url: string;
  w: number;
  h: number;
}
interface Atlas {
  manifest: AtlasManifest;
  /** 쓰는 시트만 그때 불러온다 */
  sheet(i: number): Promise<Sheet>;
}

let atlas: Promise<Atlas | null> | null = null;

function image(url: string): Promise<Sheet> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = fail;
    img.src = url;
  });
}

function loadAtlas(): Promise<Atlas | null> {
  return (atlas ??= fetch(artUrl('art/atlas.json'))
    .then((r) => (r.ok ? (r.json() as Promise<AtlasManifest>) : null))
    .then((manifest) => {
      if (!manifest) return null;
      const got = new Map<number, Promise<Sheet>>();
      const sheet = (i: number) => {
        if (!got.has(i)) got.set(i, image(artUrl(`art/${manifest.sheets[i]!}`)));
        return got.get(i)!;
      };
      return { manifest, sheet };
    })
    .catch(() => null));
}

async function crop(a: Atlas, name: string): Promise<{ el: HTMLElement; w: number; h: number; ox: number; oy: number } | null> {
  const s = a.manifest.sprites[name];
  if (!s) return null;
  const [sheet, x, y, w, hh, ox, oy] = s;
  const sh = await a.sheet(sheet);
  const el = h('i', { class: 'spr' });
  el.style.backgroundImage = `url("${sh.url}")`;
  el.style.backgroundSize = `${(sh.w / w) * 100}% ${(sh.h / hh) * 100}%`;
  el.style.backgroundPosition = `${sh.w === w ? 0 : (x / (sh.w - w)) * 100}% ${sh.h === hh ? 0 : (y / (sh.h - hh)) * 100}%`;
  return { el, w, h: hh, ox, oy };
}

/** 상자 안에 비율을 지켜 채운다. 크기는 CSS(cls)가 정한다 */
export function sprite(name: string, cls: string, ...fallback: Node[]): HTMLElement {
  const box = h('span', { class: `art ${cls}`, 'aria-hidden': 'true' }, ...(fallback.length ? fallback : [h('i', { class: 'fb' })]));
  void loadAtlas().then(async (a) => {
    const c = a && (await crop(a, name));
    if (!c) return;
    c.el.style.aspectRatio = `${c.w} / ${c.h}`;
    // 상자보다 넓은 그림은 폭에, 높은 그림은 높이에 맞춘다
    const fit = () => {
      const wide = c.w / c.h > (box.clientWidth || 1) / (box.clientHeight || 1);
      c.el.style.width = wide ? '100%' : 'auto';
      c.el.style.height = wide ? 'auto' : '100%';
    };
    box.replaceChildren(c.el);
    box.classList.add('loaded');
    new ResizeObserver(fit).observe(box);
  });
  return box;
}

/** 한 칸(128px) 정사각형 위에 앵커(가운데)를 맞춰 겹친다: 햄스터 + 모자 */
function stack(cls: string, names: string[], fallback: Node[], cell = 128): HTMLElement {
  const box = h('span', { class: `art ${cls}`, 'aria-hidden': 'true' }, ...fallback);
  void loadAtlas().then(async (a) => {
    if (!a) return;
    const layers = await Promise.all(names.map((n) => crop(a, n)));
    if (!layers[0]) return;
    const els = layers.flatMap((c) => {
      if (!c) return [];
      Object.assign(c.el.style, {
        position: 'absolute',
        left: `${50 - (c.ox / cell) * 100}%`,
        top: `${50 - (c.oy / cell) * 100}%`,
        width: `${(c.w / cell) * 100}%`,
        height: `${(c.h / cell) * 100}%`,
      });
      return [c.el];
    });
    box.replaceChildren(...els);
    box.classList.add('loaded');
  });
  return box;
}

const parts = (cls: string, ...names: string[]): HTMLElement => h('i', { class: cls }, ...names.map((n) => h('b', { class: n })));

/** CSS 햄스터 (그림이 없을 때) */
function fbHam(color: 0 | 1, kind: string, hat: HatId | null): HTMLElement {
  const el = parts(`fbham k-${kind} c-${color}`, 'ear l', 'ear r', 'body', 'eye l', 'eye r', 'nose', 'scarf');
  if (hat) el.append(h('b', { class: `fbhat h-${hat}` }));
  return el;
}

export function ham(kind: 'normal' | 'tiny' | 'big' | 'brave', color: 0 | 1, hat: HatId | null, cls: string): HTMLElement {
  const names = [art.ham(kind, color, 'idle')];
  if (hat) names.push(art.hat(hat, 'front'));
  return stack(`ham ${cls}`, names, [fbHam(color, kind, hat)]);
}
/** 옷장의 큰 햄스터: 한 칸 512px 그림 + 같은 구도의 모자 */
export function dressed(hat: HatId | null, cls: string): HTMLElement {
  const names = [art.dressHam()];
  if (hat) names.push(art.dressHat(hat));
  return stack(`ham ${cls}`, names, [ham('normal', 0, hat, 'fill')], 512);
}
/** 타이틀의 큰 햄스터. 고른 모자를 쓴다 */
export function bigHam(cls: string, hat: HatId | null): HTMLElement {
  const box = sprite(art.big('cheer'), cls, fbHam(0, 'normal', hat));
  if (hat)
    void loadAtlas().then(async (a) => {
      const [body, top] = a ? await Promise.all([crop(a, art.big('cheer')), crop(a, art.dressHat(hat))]) : [];
      if (!body || !top) return;
      const { k, x, y } = BIG_HAT;
      Object.assign(top.el.style, {
        position: 'absolute',
        left: `${((x.cheer - top.ox * k) / body.w) * 100}%`,
        top: `${((y - top.oy * k) / body.h) * 100}%`,
        width: `${((top.w * k) / body.w) * 100}%`,
        height: `${((top.h * k) / body.h) * 100}%`,
        maxWidth: 'none',
        maxHeight: 'none',
      });
      const pic = box.querySelector<HTMLElement>('.spr');
      if (!pic) return;
      // 모자가 솟는 만큼 줄여서 위의 제목을 가리지 않게
      pic.style.transform = `scale(${body.h / (body.h + Math.max(0, top.oy * k - y))})`;
      pic.style.transformOrigin = '50% 100%';
      pic.style.position = 'relative';
      pic.append(top.el);
    });
  return box;
}
export const hatIcon = (hat: HatId): HTMLElement => sprite(art.hat(hat, 'front'), 'hat-icon', h('i', { class: `fbhat h-${hat}` }));
export const catPic = (cls: string): HTMLElement => sprite(art.cat('sit'), cls, parts('fbcat', 'ear l', 'ear r', 'body', 'head', 'eye l', 'eye r'));
export const blockPic = (skin: Skin, cls: string): HTMLElement => sprite(art.block(skin, 'T', 0), cls, parts(`fbblock s-${skin}`, 'a', 'b', 'c', 'd'));
export const seedPic = (on: boolean): HTMLElement => sprite(art.seedIcon(on), `seed ${on ? 'on' : 'off'}`);
export const crownPic = (on: boolean): HTMLElement => sprite(art.crown(on), `crown ${on ? 'on' : 'off'}`);
export const titlePic = (): HTMLElement =>
  sprite(art.title(), 'title-art', h('i', { class: 'fbtitle' }, h('b', {}, 'Hamster'), h('b', {}, 'Runtime')));

/** 방 배경. 그림이 없으면 방 색 */
export function paintRoom(el: HTMLElement, room: Room): void {
  el.classList.add('room', `room-${room}`);
  el.style.setProperty('--room-art', `url("${new URL(artUrl(roomUrl(room)), document.baseURI).href}")`);
}
