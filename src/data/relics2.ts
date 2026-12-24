/**
 * 끝없는 굴 유물 (v2). 규칙(햄스터·튜브·부품 동작)은 건드리지 않고 가격·돈·씨앗·목숨에만 닿는다.
 * core/rogue2.ts 가 읽는다.
 */
import type { PartType } from '../core/types';

export interface Relic {
  id: string;
  name: string;
  /** 한 줄 */
  desc: string;
  /** 가격 바꾸기: 'empty' = 빈 블록 전부, 아니면 부품. delta 는 음수 (최소 0원) */
  price?: { target: 'empty' | PartType; delta: number };
  /** 층을 깰 때마다 받는 돈 */
  stipend?: number;
  /** 층을 깨고 남은 돈의 이자 (%, 올림) */
  interest?: number;
  /** 씨앗 하나당 더 받는 돈 */
  seedBonus?: number;
  /** 얻을 때 목숨 */
  life?: number;
  /** 얻을 때 돈 */
  cash?: number;
}

export const RELICS2: readonly Relic[] = [
  { id: 'hollow', name: '속 빈 나무', desc: '빈 블록 1원 싸게', price: { target: 'empty', delta: -1 } },
  { id: 'spring', name: '낡은 용수철', desc: '트램폴린 0원', price: { target: 'tramp', delta: -99 } },
  { id: 'powder', name: '마른 화약', desc: '대포 2원 싸게', price: { target: 'cannon', delta: -2 } },
  { id: 'mole', name: '두더지 친구', desc: '굴 0원', price: { target: 'warp', delta: -99 } },
  { id: 'pouch', name: '볼주머니', desc: '씨앗 하나에 1원 더', seedBonus: 1 },
  { id: 'sunflower', name: '해바라기 화분', desc: '바로 +6원', cash: 6 },
  { id: 'allowance', name: '용돈', desc: '층마다 +2원', stipend: 2 },
  { id: 'piggy', name: '돼지 저금통', desc: '남은 돈에 이자 20% (최대 5원)', interest: 20 },
  { id: 'spare-wheel', name: '여분 쳇바퀴', desc: '목숨 +1', life: 1 },
];
