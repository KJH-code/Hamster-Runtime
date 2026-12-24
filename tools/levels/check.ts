/**
 * 전 레벨 검사 표: npx vite-node tools/levels/check.ts [--need] [--shortest] [id ...]
 *  --need     새 요소를 빼면 par 개수 이하로 못 푸는지 (고양이 판은 빼면 더 짧아지는지)
 *  --shortest 가장 짧은 풀이 수와, 씨앗을 덜 먹는 다른 풀이의 씨앗 수
 *  --nodes=N  탐색 한 번의 평가 횟수 상한 (기본 250만. "상한"이 나오면 확인 못 한 것)
 */
import { verifyLevel } from '../../src/core/verify';
import { loadLevels, solve, type SolveOut } from './lib';
import type { Level } from '../../src/core/level';

const args = process.argv.slice(2);
const ids = args.filter((a) => /^\d-\d$/.test(a));
/** 판 하나에 쓰는 평가 횟수 상한 (약 2~4분) */
const NODES = Number(args.find((a) => a.startsWith('--nodes='))?.split('=')[1] ?? 2_500_000);

const size = (o: SolveOut) => {
  const s = o.solutions[0];
  return s ? `${s.layout.minos.length + s.layout.parts.length}개로 풀림` : o.exhausted ? '못 품(전부 확인)' : '못 찾음(상한)';
};

/** 그 판이 가르치는 부품 (장 2~5) */
const TEACHES: Record<string, string[]> = {
  '3-1': ['tramp'], '3-2': ['tramp'], '3-3': ['tramp'], '3-4': ['cannon'], '3-5': ['cannon'], '3-6': ['cannon', 'tramp'],
  '4-1': ['plug'], '4-2': ['switch'], '4-3': ['sensor'], '4-4': ['gear', 'motor'], '4-5': ['switch', 'sensor'], '4-6': ['cannon', 'sensor'],
  '5-1': ['warp'], '5-2': ['warp'], '5-3': ['sorter'], '5-5': ['sensor'], '5-6': ['warp', 'sorter'],
  '6-1': ['switch', 'sensor'], '6-2': ['sorter', 'sensor'], '6-3': ['gear', 'sensor'], '6-4': ['switch', 'gear'], '6-6': ['sorter', 'cannon', 'switch'],
};

function need(level: Level): string {
  const out: string[] = [];
  const par = level.par!;
  if (level.cats) out.push('고양이 빼면 ' + size(solve({ ...level, cats: undefined }, { max: par - 1, nodes: NODES, limit: 1 })));
  for (const part of TEACHES[level.id] ?? []) {
    const without = { ...level, allowed: { ...level.allowed, parts: level.allowed.parts.filter((p) => p !== part) } };
    out.push(`${part} 빼면 ` + size(solve(without, { max: par, nodes: NODES, limit: 1 })));
  }
  if (level.queue.some((q) => q.kind))
    out.push('종류 빼면 ' + size(solve({ ...level, queue: level.queue.map((q) => ({ color: q.color, inject: q.inject })) }, { max: par, nodes: NODES, limit: 1 })));
  return out.join(', ');
}

function shortest(level: Level): string {
  const o = solve(level, { max: level.par!, nodes: NODES, limit: 5000 });
  if (!o.solutions.length) return o.exhausted ? '없음?' : '세지 못함(상한)';
  const n = o.solutions[0]!.layout.minos.length + o.solutions[0]!.layout.parts.length;
  const seeds = o.solutions.map((s) => s.result.seeds.size);
  const full = seeds.filter((v) => v === 3).length;
  const avg = seeds.reduce((a, b) => a + b, 0) / seeds.length;
  return `최단 ${n}개 ${o.exhausted ? '' : '≥'}${seeds.length}가지, 씨앗 평균 ${avg.toFixed(1)}, 3개 ${full}가지`;
}

let bad = 0;
const levels = loadLevels();
console.log('id | 이름 | 크기 | 마리 | par | 처음 요소 | 검증');
for (const { level } of levels) {
  if (ids.length && !ids.includes(level.id)) continue;
  const v = verifyLevel(level);
  if (v.error) bad++;
  const cols = [level.id, level.name, `${level.w}x${level.h}`, level.queue.length, level.par, level.intro ?? '', v.error ?? 'OK'];
  if (args.includes('--need')) cols.push(need(level));
  if (args.includes('--shortest')) cols.push(shortest(level));
  console.log(cols.join(' | '));
}
console.log(`${levels.length}판, 오류 ${bad}`);
if (bad) process.exit(1);
