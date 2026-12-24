// names.ts 의 모든 이름이 atlas.json 에 있고, 좌표가 시트 안이고, 총 용량이 6MB 이하인지 본다: node tools/art/check.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { build } from 'esbuild'; // vite 가 가져오는 것
const root = new URL('../../', import.meta.url).pathname;
const out = await build({ entryPoints: [root + 'src/art/names.ts'], bundle: true, write: false, format: 'esm' });
const N = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { art } = N;
const R = (n) => [...Array(n).keys()];
const sides = ['N', 'E', 'S', 'W'];
const args = {
  block: N.SKINS.flatMap((s) => [...'IOTSZLJ'].flatMap((l) => R(4).map((r) => [s, l, r]))),
  fixed: [...'IOTSZLJ'].flatMap((l) => R(4).map((r) => [l, r])),
  tubeBack: R(15).map((m) => [m + 1]), tubeFront: R(15).map((m) => [m + 1]),
  ring: [['h'], ['v']], open: sides.map((s) => [s]), plug: sides.map((s) => [s]),
  gear: R(8).map((f) => [f]), motor: [1, -1].flatMap((d) => R(8).map((f) => [d, f])), elbow: [[]],
  door: [0, 1].flatMap((c) => [[c, 'h'], [c, 'v']]), sensor: [[true], [false]], tramp: R(4).map((f) => [f]), cannon: [[]],
  warp: [0, 1].flatMap((p) => sides.map((s) => [p, s])), seed: [[]],
  cat: ['sit', 'look', 'angry', 'sleep', 'run0', 'run1', 'run2', 'run3'].map((p) => [p]),
  ham: ['normal', 'tiny', 'big', 'brave'].flatMap((k) => [0, 1].flatMap((c) => N.HAM_POSES.map((p) => [k, c, p]))),
  hat: N.HATS.flatMap((h) => [[h, 'run'], [h, 'front']]), house: [[]], roof: ['none', 'red', 'blue', 'mix'].map((c) => [c]),
  frame: [['post'], ['bar'], ['shelf']], hopper: [[true], [false]], big: ['cheer', 'think', 'wow', 'sleep'].map((p) => [p]),
  dressHam: [[]], dressHat: N.HATS.map((h) => [h]), title: [[]], crown: [[true], [false]], seedIcon: [[true], [false]],
};
let bad = 0;
const fail = (m) => (bad++, console.error('X', m));
for (const k of Object.keys(art)) if (!args[k]) fail(`검사 목록에 없는 함수: art.${k}`);
const dir = root + 'public/art/';
const man = JSON.parse(readFileSync(dir + 'atlas.json', 'utf8'));
const names = Object.entries(args).flatMap(([k, a]) => a.map((x) => art[k](...x)));
for (const n of names) if (!man.sprites[n]) fail(`빠진 이름: ${n}`);
for (const n of Object.keys(man.sprites)) if (!names.includes(n)) fail(`계약에 없는 이름: ${n}`);
const size = man.sheets.map((f) => {
  const b = readFileSync(dir + f); // webp VP8X: 24비트 폭-1, 높이-1
  return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
});
size.forEach(([w, h], i) => (w > 2048 || h > 2048) && fail(`시트가 크다: ${man.sheets[i]} ${w}x${h}`));
for (const [n, [s, x, y, w, h]] of Object.entries(man.sprites)) if (!(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= size[s]?.[0] && y + h <= size[s]?.[1])) fail(`시트 밖: ${n}`);
for (const r of N.ROOMS) if (!existsSync(root + 'public/' + N.roomUrl(r))) fail(`방 배경 없음: ${r}`);
const bytes = readdirSync(dir).reduce((a, f) => a + statSync(dir + f).size, 0);
if (bytes > 6e6) fail(`용량 초과 ${bytes}`);
console.log(`이름 ${names.length}개, 시트 ${man.sheets.length}장, 문제 ${bad}개, 총 ${(bytes / 1e6).toFixed(2)}MB`);
process.exit(bad ? 1 : 0);
