/**
 * 레벨을 실제 마우스로 끝까지 깨 본다: 참조 풀이대로 트레이에서 끌어 놓고, 휠로 돌리고, 부품은 톡 쳐서 방향을 맞춘다.
 *   node tests/e2e/levels.cjs [이름 일부 ...] [--shots 폴더] [--base http://주소] [--hold]
 * 클리어, 씨앗 3개, 왕관이 모두 나와야 통과.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const shots = opt('--shots');
const dir = opt('--levels') ?? path.join(ROOT, 'src/data/levels2');
let base = opt('--base');
const PORT = 5392;

async function serve() {
  const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) return p; } catch { /* 아직 */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  p.kill();
  throw new Error('개발 서버가 안 떴다');
}

async function play(page, name, level) {
  await page.goto(`${base}/src/game/dev/game-dev.html?level=${name}&mute`);
  await page.waitForFunction(() => window.dev?.game?.game);
  await page.waitForTimeout(700);
  const read = (f, a) => page.evaluate(f, a);
  const at = (x, y) => read(([x, y]) => { const s = window.dev.game.game.scene; return [s.px(x), s.py(y)]; }, [x, y]);
  const layout = () => read(() => window.dev.game.game.session.layout());
  const tray = (id) => read((id) => { const e = document.querySelector(`[data-tray][data-id="${id}"]`); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id);
  if (shots) await page.screenshot({ path: `${shots}/${name}-a.png` });
  for (const m of level.solution.minos) {
    const from = await tray(m.id);
    if (!from) return `트레이에 ${m.id} 없음`;
    await page.mouse.move(...from);
    await page.mouse.down();
    const [cx, cy] = await at(level.w / 2, 0.5);
    await page.mouse.move(cx, cy, { steps: 4 });
    await page.waitForTimeout(30);
    for (let i = 0; i < 4; i++) {
      const held = await read(() => window.dev.game.game.session.held);
      if (!held) return `${m.id} 를 들지 못함`;
      if (held.r === m.r) break;
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(150);
    }
    const n = { I: 4, O: 2 }[m.id[0]] ?? 3;
    // 놓을 칸의 바로 위에서 내려온다 (처마 밑은 옆에서)
    let px = m.x + n / 2;
    let py = m.y + n / 2;
    let h = null;
    // 잡은 곳과 상자 가운데가 달라 반 칸쯤 어긋날 수 있다. 사람처럼 보면서 맞춘다
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(...(await at(px, py)), { steps: 6 });
      await page.waitForTimeout(50);
      h = await read(() => window.dev.game.game.session.held);
      if (!h || h.r !== m.r || (h.x === m.x && h.y === m.y)) break;
      px += (m.x - h.x) * 0.35;
      py += (m.y - h.y) * 0.35;
    }
    if (!h || h.r !== m.r || h.x !== m.x || h.y !== m.y) { await page.mouse.up(); return `${m.id} r${m.r} (${m.x},${m.y}) 에 못 감: ${JSON.stringify(h)}`; }
    await page.mouse.up();
    await page.waitForTimeout(260);
  }
  for (const q of level.solution.parts ?? []) {
    const from = await tray(q.type);
    if (!from) return `트레이에 ${q.type} 없음`;
    await page.mouse.move(...from);
    await page.mouse.down();
    const [tx, ty] = await at(q.x + 0.5, q.y + 0.5);
    await page.mouse.move(tx, ty, { steps: 6 });
    await page.waitForTimeout(40);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const same = (p) => p && ['dir', 'common', 'start', 'pair'].every((k) => q[k] === undefined || k === 'pair' || p[k] === q[k]);
    let ok = false;
    for (let i = 0; i < 14 && !ok; i++) {
      const p = (await layout()).parts.find((p) => p.x === q.x && p.y === q.y);
      if (!p) return `${q.type} 가 (${q.x},${q.y}) 에 안 놓임`;
      ok = same(p);
      if (!ok) { await page.mouse.click(tx, ty); await page.waitForTimeout(220); }
    }
    if (!ok) return `${q.type} (${q.x},${q.y}) 방향을 못 맞춤`;
  }
  const t0 = Date.now();
  let mid = false;
  while (Date.now() - t0 < 25000) {
    if (await page.locator('.g-card').isVisible()) break;
    if (shots && !mid && Date.now() - t0 > 500) { mid = true; await page.screenshot({ path: `${shots}/${name}-b.png` }); }
    await page.waitForTimeout(100);
  }
  const [r] = await read(() => window.dev.reports);
  if (!r) return '클리어 안 됨';
  if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}-c.png` }); }
  if (r.seeds.length !== 3) return `씨앗 ${r.seeds.length}`;
  if (!r.crown) return `왕관 없음 (${r.pieces})`;
  return null;
}

(async () => {
  const server = base ? null : await serve();
  base ??= `http://localhost:${PORT}`;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => !args.length || args.some((a) => n.includes(a))).sort();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  let bad = 0;
  for (const n of names) {
    const why = await play(page, n, JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8'))).catch((e) => String(e).split('\n')[0]);
    if (why) bad++;
    console.log(`${why ? 'FAIL' : 'ok  '} ${n}${why ? ` — ${why}` : ''}`);
  }
  console.log(`${names.length - bad}/${names.length} 통과, 콘솔 오류 ${errors.length}`, errors.slice(0, 3));
  await browser.close();
  server?.kill();
  process.exit(bad || errors.length ? 1 : 0);
})();
