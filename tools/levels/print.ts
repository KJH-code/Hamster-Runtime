/** 레벨을 글자 그림으로: npx vite-node tools/levels/print.ts [id ...] (없으면 전부) */
import { loadLevels, printLevel } from './lib';

const ids = process.argv.slice(2).filter((a) => /^\d-\d$/.test(a));
for (const { level } of loadLevels()) if (!ids.length || ids.includes(level.id)) console.log(printLevel(level) + '\n');
