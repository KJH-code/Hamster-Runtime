/// <reference types="vite/client" />
/**
 * 장 6개 × 판 6개. 판 파일은 levels2/*.json (없는 판은 지도에서 "준비 중").
 */
import type { Room } from '../art/names';
import type { Level } from '../core/level';

export interface Chapter {
  id: number;
  name: string;
  blurb: string;
  room: Room;
  /** 지도에서 방 위에 덧입히는 색 (방 그림은 4종이라 장을 색으로도 가른다) */
  tint: string;
  levels: string[];
}

const chapter = (id: number, name: string, blurb: string, room: Room, tint: string): Chapter => ({
  id,
  name,
  blurb,
  room,
  tint,
  levels: [1, 2, 3, 4, 5, 6].map((n) => `${id}-${n}`),
});

export const CHAPTERS: readonly Chapter[] = [
  chapter(1, '나무방', '첫 길 놓기', 'den', '#4a5a80'),
  chapter(2, '고양이 낮잠', '눈길을 가려라', 'kitchen', '#7a5f68'),
  chapter(3, '놀이터', '통통 튀어서', 'garden', '#4c7263'),
  chapter(4, '톱니 시계방', '째깍 돌아가는 길', 'night', '#564f7e'),
  chapter(5, '비밀 굴', '저쪽에서 쏙', 'den', '#74604a'),
  chapter(6, '큰 기계', '전부 맞물려', 'night', '#3f6478'),
];

/** 화면에 필요한 것만 확인한다. 규칙 검증은 레벨 도구·테스트의 몫 */
function isLevel(v: unknown): v is Level {
  const o = v as { id?: unknown; name?: unknown; queue?: unknown } | null;
  return !!o && typeof o.id === 'string' && typeof o.name === 'string' && Array.isArray(o.queue);
}

const files = import.meta.glob('./levels2/*.json', { eager: true, import: 'default' });
export const LEVELS: ReadonlyMap<string, Level> = new Map(
  Object.values(files)
    .filter(isLevel)
    .map((l) => [l.id, l]),
);

export function chapterOf(levelId: string): number {
  return CHAPTERS.findIndex((c) => c.levels.includes(levelId));
}
