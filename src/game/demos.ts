/** 처음 나오는 요소의 작은 시연. 작은 판에 실제 엔진을 돌린다. 장면들이 차례로 되풀이된다 */
import type { HamKind } from '../core/contract';
import { NO_BUDGET, PART_TYPES, type Level, type LevelMino, type LevelPart } from '../core/level';
import { MINOS } from '../data/minos';

export interface DemoScene {
  level: Level;
  /** 손에 든 블록이 지나가는 길 (자세 x, y). 이 동안에는 달리지 않는다 */
  held?: { id: string; r: number; path: [number, number][] };
}
export interface Demo {
  name: string;
  line: string;
  scenes: DemoScene[];
}

type Ham = [color: 'red' | 'blue', inject: 'left' | 'right', kind?: HamKind];
interface Mini {
  h?: number;
  hams: Ham[];
  /** 집별 [빨강, 파랑] */
  bins: [number, number][];
  minos?: LevelMino[];
  parts?: LevelPart[];
  cats?: Level['cats'];
}
function mini(m: Mini): Level {
  return {
    id: 'demo',
    name: '',
    mechanic: '',
    w: 4,
    h: m.h ?? 4,
    queue: m.hams.map(([color, inject, kind]) => ({ color, inject, kind })),
    bins: m.bins.map(([red, blue]) => ({ red, blue })),
    allowed: { minos: MINOS.map((d) => d.id), parts: [...PART_TYPES] },
    budget: NO_BUDGET,
    cats: m.cats,
    fixed: { minos: m.minos ?? [], parts: m.parts ?? [] },
  };
}
const mino = (id: string, r: number, x: number, y: number): LevelMino => ({ id, r, x, y });
const RIGHT: [number, number][] = [[0, 0], [1, 0]];

/** 세로 튜브 옆에 모터와 기어 둘 */
const gears = (hams: Ham[]): Level =>
  mini({
    hams,
    bins: [[hams.length, 0], [0, 0]],
    minos: [mino('I-tube', 1, -2, 0), mino('O-empty', 0, 1, 2)],
    parts: [
      { x: 0, y: 2, type: 'sensor' },
      { x: 1, y: 2, type: 'motor', dir: 'cw' },
      { x: 2, y: 2, type: 'gear' },
      { x: 2, y: 3, type: 'gear' },
    ],
  });
const cat = { x: 2, y: 2, look: 'left' as const };
const forkMinos = [mino('O-tube', 0, 0, 1), mino('O-tube', 2, 2, 0), mino('L-tube', 0, 0, 2)];

export const DEMOS: Record<string, Demo> = {
  tramp: {
    name: '트램폴린',
    line: '떨어지는 햄스터를 옆으로 튕겨요',
    scenes: [{ level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: [mino('O-empty', 0, 0, 2)], parts: [{ x: 0, y: 2, type: 'tramp', dir: 'right' }] }) }],
  },
  cannon: {
    name: '대포',
    line: '옆으로 곧게 날려 보내요',
    scenes: [{ level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: [mino('T-tube-b', 1, -1, 0)], parts: [{ x: 1, y: 1, type: 'cannon' }] }) }],
  },
  warp: {
    name: '굴',
    line: '같은 색 굴로 나와요',
    scenes: [{ level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: [mino('I-tube', 1, -2, 0), mino('I-tube', 1, 1, 0)], parts: [{ x: 0, y: 3, type: 'warp', pair: 0 }, { x: 3, y: 0, type: 'warp', pair: 0 }] }) }],
  },
  sorter: {
    name: '색깔 문',
    line: '목도리 색대로 갈라져요',
    scenes: [
      {
        level: mini({
          hams: [['red', 'left'], ['blue', 'left']],
          bins: [[1, 0], [0, 1]],
          minos: [mino('L-tube', 3, 2, 0), mino('Z-tube', 3, 1, 1), mino('T-tube-b', 1, -1, 0)],
          parts: [{ x: 2, y: 1, type: 'sorter', common: 'W', start: 'A' }],
        }),
      },
    ],
  },
  plug: {
    name: '마개',
    line: '튜브 끝을 막아 갈림길을 없애요',
    scenes: [
      { level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: forkMinos }) },
      { level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: forkMinos, parts: [{ x: 2, y: 2, type: 'plug' }] }) },
    ],
  },
  switch: {
    name: '스위치',
    line: '기어가 돌면 길이 바뀌어요',
    scenes: [
      {
        level: mini({
          h: 5,
          hams: [['red', 'left'], ['red', 'left']],
          bins: [[1, 0], [1, 0]],
          minos: [mino('J-tube', 1, -1, 2), mino('J-tube', 0, 0, 0), mino('T-tube-b', 3, 2, 1), mino('O-empty', 0, 1, 3)],
          parts: [
            { x: 2, y: 3, type: 'motor', dir: 'cw' },
            { x: 3, y: 3, type: 'sensor' },
            { x: 2, y: 2, type: 'switch', common: 'N', start: 'B' },
          ],
        }),
      },
    ],
  },
  sensor: { name: '센서', line: '햄스터가 밟으면 옆 모터가 돌아요', scenes: [{ level: gears([['red', 'left']]) }] },
  motor: { name: '모터', line: '센서를 밟을 때마다 기어를 돌려요', scenes: [{ level: gears([['red', 'left']]) }] },
  gear: { name: '기어', line: '맞닿은 기어끼리 반대로 돌아요', scenes: [{ level: gears([['red', 'left']]) }] },
  cat: {
    name: '고양이',
    line: '보는 줄은 못 지나가요. 튜브 안은 안전해요',
    scenes: [
      { level: mini({ hams: [['red', 'left']], bins: [[1, 0], [0, 0]], cats: [cat] }) },
      { level: mini({ hams: [['red', 'left']], bins: [[1, 0], [0, 0]], cats: [cat], minos: [mino('I-tube', 1, -2, 0)] }) },
    ],
  },
  tiny: { name: '꼬맹이', line: '가벼워서 센서를 못 눌러요', scenes: [{ level: gears([['red', 'left', 'tiny'], ['red', 'left']]) }] },
  big: {
    name: '뚱이',
    line: '마개를 뻥 뚫고 지나가요',
    scenes: [{ level: mini({ hams: [['red', 'left', 'big']], bins: [[1, 0], [0, 0]], minos: [mino('I-tube', 1, -2, 0)], parts: [{ x: 0, y: 0, type: 'plug' }] }) }],
  },
  brave: {
    name: '용감이',
    line: '고양이를 쫓아내요',
    scenes: [{ level: mini({ hams: [['red', 'left', 'brave'], ['red', 'left']], bins: [[2, 0], [0, 0]], cats: [cat] }) }],
  },
  lift: {
    name: '집어 옮기기',
    line: '놓은 블록도 다시 끌어 옮길 수 있어요',
    scenes: [
      { level: mini({ hams: [['red', 'left']], bins: RIGHT }), held: { id: 'T-tube-b', r: 1, path: [[1, 1], [1, 0], [0, 0], [-1, 0], [-1, 1]] } },
      { level: mini({ hams: [['red', 'left']], bins: RIGHT, minos: [mino('T-tube-b', 1, -1, 1)] }) },
    ],
  },
  eave: {
    name: '처마 밑',
    line: '빈틈으로 밀어 넣을 수 있어요',
    scenes: [
      { level: mini({ h: 5, hams: [['red', 'right']], bins: [[1, 0], [0, 0]], minos: [mino('O-empty', 0, 2, 0)] }), held: { id: 'J-tube', r: 3, path: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] } },
      { level: mini({ h: 5, hams: [['red', 'right']], bins: [[1, 0], [0, 0]], minos: [mino('O-empty', 0, 2, 0), mino('J-tube', 3, 2, 2)] }) },
    ],
  },
};
