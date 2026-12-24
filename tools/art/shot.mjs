// 확인 장면을 찍는다: node tools/art/shot.mjs 결과.png [주소 뒤 쿼리] (dev 서버 주소는 $URL, 기본 http://localhost:5199)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const [out, query = '', w = 1600, h = 900] = process.argv.slice(2);
const b = await pw.chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => console.log('[콘솔]', m.text()));
p.on('pageerror', (e) => console.log('[오류]', e.message));
await p.goto(`${process.env.URL ?? 'http://localhost:5199'}/tools/art/scene.html?w=${w}&h=${h}&${query}`);
await p.waitForFunction(() => document.title === '준비됨', null, { timeout: 30000 });
await p.screenshot({ path: out });
await b.close();
