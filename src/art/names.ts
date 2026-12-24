/**
 * 그림 이름 계약. 그림(tools/art)이 이 이름으로 만들고, 화면(game·shell)이 이 이름으로 부른다.
 * 한 칸 = 128px 기준. 앵커는 따로 적지 않으면 "칸 상자의 왼쪽 위"이고, 넘치는 여백은 manifest 의 ox, oy(px) 로 준다.
 */
export const CELL_PX = 128;
export type Letter = 'I' | 'O' | 'T' | 'S' | 'Z' | 'L' | 'J';
export type Skin = 'wood' | 'felt' | 'cookie' | 'ice';
export const SKINS: readonly Skin[] = ['wood', 'felt', 'cookie', 'ice'];
export type Room = 'den' | 'night' | 'garden' | 'kitchen';
export const ROOMS: readonly Room[] = ['den', 'night', 'garden', 'kitchen'];
export type HatId = 'cap' | 'crown' | 'beanie' | 'straw' | 'chef' | 'flower' | 'party' | 'wizard' | 'headphones' | 'acorn';
export const HATS: readonly HatId[] = ['cap', 'crown', 'beanie', 'straw', 'chef', 'flower', 'party', 'wizard', 'headphones', 'acorn'];
export type HamPose =
  | 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5' // 오른쪽으로 달림 (왼쪽은 좌우 반전)
  | 'fall' | 'climb' | 'peek' | 'idle' | 'happy0' | 'happy1' | 'scared' | 'dizzy' | 'sleep';
export const HAM_POSES: readonly HamPose[] = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'fall', 'climb', 'peek', 'idle', 'happy0', 'happy1', 'scared', 'dizzy', 'sleep'];
/** 모자는 두 시점만: 달리기(run*)와 정면(나머지) */
export type HatView = 'run' | 'front';

export const art = {
  /** 회전 r 의 SRS 상자(states[r])에서 실제 칸들의 최소 x,y 를 왼쪽 위로 맞춘 그림 */
  block: (skin: Skin, l: Letter, r: number) => `block/${skin}/${l}/${((r % 4) + 4) % 4}`,
  fixed: (l: Letter, r: number) => `fixed/${l}/${((r % 4) + 4) % 4}`,
  /** 갈래 비트마스크 1~15 (N1 E2 S4 W8). 홈(뒤)과 유리(앞) 사이에 햄스터를 그린다 */
  tubeBack: (mask: number) => `tube/back/${mask}`,
  tubeFront: (mask: number) => `tube/front/${mask}`,
  /** 이어진 이음매 고리. h = 가로로 지나는 튜브(세로 고리). 중심 = 두 칸의 경계 */
  ring: (o: 'h' | 'v') => `ring/${o}`,
  /** 열린 끝 고리. 중심 = 그 변의 가운데 */
  open: (side: 'N' | 'E' | 'S' | 'W') => `open/${side}`,
  plug: (side: 'N' | 'E' | 'S' | 'W') => `plug/${side}`,
  /** 톱니 한 칸(36도)을 8장으로 */
  gear: (f: number) => `gear/${f % 8}`,
  motor: (dir: 1 | -1, f: number) => `motor/${dir === 1 ? 'cw' : 'ccw'}/${f % 8}`,
  /** 위(N)와 오른쪽(E)을 잇는 ㄱ자 관 + 원판. 캔버스에서 돌려 쓴다 */
  elbow: () => 'elbow',
  door: (color: 0 | 1, o: 'h' | 'v') => `door/${color === 0 ? 'red' : 'blue'}/${o}`,
  sensor: (down: boolean) => `sensor/${down ? 'down' : 'up'}`,
  /** 0 = 평소, 1~3 = 눌림. 오른쪽으로 튕기는 모양 (왼쪽은 반전) */
  tramp: (f: number) => `tramp/${f}`,
  /** 오른쪽을 보는 대포 (왼쪽은 반전) */
  cannon: () => 'cannon',
  warp: (pair: number, side: 'N' | 'E' | 'S' | 'W') => `warp/${pair}/${side}`,
  seed: () => 'seed',
  /** 왼쪽을 보는 고양이. 2×1 칸 기준, 머리·꼬리는 위로 넘침 */
  cat: (p: 'sit' | 'look' | 'angry' | 'sleep' | 'run0' | 'run1' | 'run2' | 'run3') => `cat/${p}`,
  /** 앵커 = 그림 가운데가 칸 가운데. 크기: tiny 0.62, normal 0.78, big 0.92, brave 0.78 칸 */
  ham: (k: 'normal' | 'tiny' | 'big' | 'brave', color: 0 | 1, p: HamPose) => `ham/${k}/${color === 0 ? 'red' : 'blue'}/${p}`,
  hat: (h: HatId, v: HatView) => `hat/${h}/${v}`,
  /** 2칸 폭 집. 지붕은 따로 (들썩임용) */
  house: () => 'house/body',
  roof: (c: 'none' | 'red' | 'blue' | 'mix') => `house/roof/${c}`,
  /** 판 틀: 세로 기둥(왼쪽·오른쪽 같이 씀, 길이 16칸 — 잘라 쓴다), 가로 막대(길이 14칸), 집과 판 사이 선반 */
  frame: (p: 'post' | 'bar' | 'shelf') => `frame/${p}`,
  hopper: (on: boolean) => `hopper/${on ? 'on' : 'off'}`,
  /** 정보판·타이틀용 큰 햄스터 (높이 640px) */
  big: (p: 'cheer' | 'think' | 'wow' | 'sleep') => `big/${p}`,
  /** 옷장용: ham/normal/red/idle 과 같은 자세·구도를 한 칸 512px(4배)로. 앵커는 칸 가운데 */
  dressHam: () => 'dress/ham',
  /** 옷장용 큰 모자. dressHam 과 같은 x, y 로 겹친다 */
  dressHat: (h: HatId) => `dress/hat/${h}`,
  title: () => 'title',
  crown: (on: boolean) => `crown/${on ? 'on' : 'off'}`,
  seedIcon: (on: boolean) => `seedicon/${on ? 'on' : 'off'}`,
} as const;

/** 방 배경은 아틀라스가 아니라 따로: public/art/room-<id>.webp (2048×1152) */
export const roomUrl = (r: Room) => `art/room-${r}.webp`;

/** public/art/atlas.json */
export interface AtlasManifest {
  sheets: string[];
  /** 이름 → [시트 번호, x, y, w, h, ox, oy]. ox, oy = 앵커가 그림 왼쪽 위에서 떨어진 px */
  sprites: Record<string, [number, number, number, number, number, number, number]>;
}

/**
 * 큰 햄스터(big/*)에 옷장용 모자(dress/hat/*)를 씌우는 자리. 두 그림은 구도가 같고 크기만 1.632배 다르다.
 * x = 그림 왼쪽에서 모자 기준점까지, y = 위에서 기준점까지 (big 그림의 px)
 */
export const BIG_HAT = { k: 1.632, y: 315, x: { cheer: 358, sleep: 340, think: 335, wow: 336 } } as const;
