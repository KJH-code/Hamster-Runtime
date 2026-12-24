/**
 * 옷장 물건과 값(씨앗). 값은 여기서 조정한다.
 * 모험 씨앗은 총 108개, 값 합계는 164 — 모험만 해도 3분의 2쯤 살 수 있다.
 */
import type { HatId, Room, Skin } from '../art/names';

export type ShopKind = 'hat' | 'skin' | 'room';
export interface ShopItem {
  /** "hat:cap" 처럼 저장에 쓰는 이름 */
  key: string;
  kind: ShopKind;
  id: HatId | Skin | Room;
  name: string;
  /** 0 = 처음부터 가진 것 */
  price: number;
}

const item = (kind: ShopKind, id: ShopItem['id'], name: string, price: number): ShopItem => ({ key: `${kind}:${id}`, kind, id, name, price });

export const SHOP: readonly ShopItem[] = [
  item('hat', 'flower', '꽃 머리핀', 3),
  item('hat', 'cap', '야구 모자', 5),
  item('hat', 'acorn', '도토리 모자', 6),
  item('hat', 'beanie', '털모자', 7),
  item('hat', 'straw', '밀짚모자', 8),
  item('hat', 'party', '고깔모자', 9),
  item('hat', 'chef', '요리사 모자', 10),
  item('hat', 'headphones', '헤드폰', 11),
  item('hat', 'wizard', '마법사 모자', 12),
  item('hat', 'crown', '작은 왕관', 15),
  item('skin', 'wood', '나무', 0),
  item('skin', 'felt', '펠트', 12),
  item('skin', 'cookie', '쿠키', 14),
  item('skin', 'ice', '얼음', 16),
  item('room', 'den', '아늑한 방', 0),
  item('room', 'night', '밤하늘', 10),
  item('room', 'garden', '뒤뜰', 12),
  item('room', 'kitchen', '부엌', 14),
];

export function shopItem(key: string): ShopItem | undefined {
  return SHOP.find((i) => i.key === key);
}
