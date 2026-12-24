/** 풀이 찾기: npx vite-node tools/levels/solve.ts <id> [최대 개수] [--beam=폭] [--nodes=평가 상한] */
import { layoutText, loadLevels, solve } from './lib';

const args = process.argv.slice(2);
const id = args.find((a) => /^\d-\d$/.test(a));
const found = loadLevels().find((l) => l.level.id === id);
if (!found) throw new Error('사용법: solve.ts <id> [최대 개수] [--beam=폭] [--nodes=상한]');
const flag = (name: string) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split('=')[1]) : undefined;
};
const max = Number(args.find((a) => /^\d+$/.test(a)) ?? found.level.par);
const out = solve(found.level, { max, beam: flag('beam'), nodes: flag('nodes'), limit: 200 });
console.log(`${out.solutions.length}가지, 평가 ${out.nodes}번, ${out.exhausted ? '전부 확인' : '상한 또는 빔'}`);
for (const s of out.solutions.slice(0, 20)) console.log(`씨앗 ${s.result.seeds.size}${s.idleTube ? ' (안 쓰는 튜브)' : ''} | ${layoutText(s.layout)}`);
