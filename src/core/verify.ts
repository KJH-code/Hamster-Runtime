/**
 * v2 레벨의 참조 풀이 검증. 순수 로직.
 * 풀이를 적힌 순서대로 위에서 끌어와 놓고 evaluate 로 굴려 본다. 부품은 블록을 다 놓은 뒤에 놓는다.
 */
import { MINOS, type MinoDef } from '../data/minos';
import type { LiveResult } from './contract';
import { brokenSwitch, buildFixed, placeLevelPart, srsCells, type Built, type Layout, type Level } from './level';
import { evaluate } from './live';
import { landings } from './reach';

/** 고정 판(built)에 풀이를 놓는다. 못 놓으면 이유 (판은 중간까지 바뀐 채) */
export function placeSolution(level: Level, built: Built, layout: Layout, defs: MinoDef[] = MINOS): string | null {
  const { board } = built;
  const used = new Map<string, number>();
  /** 허용 종류와 개수 제한 */
  const take = (id: string, allowed: readonly string[]): string | null => {
    if (!allowed.includes(id)) return `${id} 는 이 레벨에서 쓸 수 없다`;
    const n = (used.get(id) ?? 0) + 1;
    used.set(id, n);
    const max = level.supply?.[id];
    return max !== undefined && n > max ? `${id} 는 ${max}개까지만 쓸 수 있다` : null;
  };
  for (const [k, m] of layout.minos.entries()) {
    const what = `${k + 1}번째 블록 ${m.id} r${m.r} (${m.x},${m.y})`;
    const err = take(m.id, level.allowed.minos);
    if (err) return `${what}: ${err}`;
    if (!landings(board, m.id, m.r, defs).some((p) => p.x === m.x && p.y === m.y)) return `${what}: 위에서 끌어와 놓을 수 없다`;
    board.placeCells(m.id, m.r, srsCells(m.id, m.r, defs), m.x, m.y);
    const broken = brokenSwitch(board);
    if (broken) return `${what}: ${broken}`;
  }
  for (const [k, lp] of layout.parts.entries()) {
    const err = take(lp.type, level.allowed.parts) ?? placeLevelPart(board, lp) ?? brokenSwitch(board);
    if (err) return `${k + 1}번째 부품 ${lp.type}: ${err}`;
  }
  return null;
}

/** 레벨이 스펙대로인지. 놓기까지 됐으면 error 가 있어도 result 를 준다 */
export function verifyLevel(level: Level, defs: MinoDef[] = MINOS): { error: string | null; result: LiveResult | null } {
  const { solution, seeds, par } = level;
  if (!solution) return { error: '참조 풀이(solution)가 없다', result: null };
  if (seeds?.length !== 3) return { error: '씨앗(seeds)이 3개가 아니다', result: null };
  let built: Built;
  let result: LiveResult;
  try {
    built = buildFixed(level, defs);
    if (evaluate(built.board, level).cleared) return { error: '아무것도 놓지 않아도 풀린다', result: null };
    const err = placeSolution(level, built, solution, defs);
    if (err) return { error: err, result: null };
    result = evaluate(built.board, level);
  } catch (e) {
    return { error: (e as Error).message, result: null };
  }
  const count = solution.minos.length + solution.parts.length;
  let error: string | null = null;
  if (!result.cleared) {
    const last = result.hams[result.hams.length - 1];
    error = `풀이로 클리어되지 않는다 (${result.home}/${result.total} 마리, ${last?.why ?? '?'})`;
  } else if (result.seeds.size !== 3) error = `풀이가 씨앗을 ${result.seeds.size}개만 먹는다`;
  else if (par !== count) error = `par(${par ?? '없음'}) 가 풀이 개수(${count})와 다르다`;
  return { error, result };
}
