/**
 * 실제 입력으로 판을 깨 본다: 키보드만 / 마우스만 / 터치만.
 *   node tests/e2e/play.cjs [key|mouse|touch|edges|hold|small|help|burrow|light|paint]
 * playwright 는 저장소 의존성이 아니다. NODE_PATH 로 보이는 것을 쓴다.
 * 상태는 window.dev 로 읽기만 하고, 조작은 모두 진짜 이벤트로 보낸다.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const PORT = Number(process.env.PORT ?? 5391); // 나눠서 동시에 돌릴 때는 다르게
const URL_ = `http://localhost:${PORT}/src/game/dev/game-dev.html`;
const only = process.argv[2];
const APP = `http://localhost:${PORT}/`;

async function serve() {
  const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(URL_)).ok) return p;
    } catch {
      /* 아직 */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  p.kill();
  throw new Error('개발 서버가 안 떴다');
}

async function open(browser, opts, level, before) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await before?.(page);
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${URL_}?level=${level}`);
  await page.waitForFunction(() => window.dev?.game?.game);
  await page.waitForTimeout(250);
  const read = (f, a) => page.evaluate(f, a);
  const t = {
    page,
    errors,
    wait: (ms) => page.waitForTimeout(ms),
    /** 내가 놓은 것 */
    layout: () => read(() => window.dev.game.game.session.layout()),
    held: () => read(() => window.dev.game.game.session.held),
    reports: () => read(() => window.dev.reports),
    log: () => read(() => window.dev.log),
    /** 칸 좌표 → 화면 좌표 */
    at: (x, y) => read(([x, y]) => { const s = window.dev.game.game.scene; return [s.px(x), s.py(y)]; }, [x, y]),
    mid: (sel) => read((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel),
    count: (sel) => page.locator(sel).count(),
    shown: (sel) => page.locator(sel).isVisible(),
    until: async (what, f) => {
      for (let i = 0; i < 120; i++) {
        if (await f()) return;
        await page.waitForTimeout(50);
      }
      assert.fail(`기다려도 안 됨: ${what}`);
    },
    close: () => ctx.close(),
  };
  return t;
}
const minoAt = (l) => l.minos.map((m) => [m.id, m.r, m.x, m.y].join());
const SOLVED = { minos: [{ id: 'O-empty', r: 0, x: 0, y: 6 }], parts: [{ x: 0, y: 6, type: 'tramp', dir: 'right' }] };
const step = (s) => console.log(`  - ${s}`);

async function cleared(t) {
  await t.until('클리어 카드', () => t.shown('.g-card'));
  const [r] = await t.reports();
  assert.equal(r.levelId, 't-1');
  assert.deepEqual(r.seeds, [0, 1, 2]);
  assert.equal(r.pieces, 2);
  assert.equal(r.crown, true);
  assert.deepEqual(r.layout, SOLVED);
  step('클리어: 씨앗 3, 왕관, 배치 보고');
}

async function keyboard(browser) {
  const t = await open(browser, { viewport: { width: 1440, height: 810 } }, 'level2');
  const k = async (...keys) => {
    for (const key of keys) {
      await t.page.keyboard.press(key);
      await t.wait(35);
    }
  };
  // 놓기, 무르기, 다시하기
  await k('2', 'ArrowRight', 'Space');
  assert.deepEqual(minoAt(await t.layout()), ['I-tube,0,3,6']);
  await k('Backspace');
  assert.equal((await t.layout()).minos.length, 0);
  await k('Shift+Backspace');
  assert.equal((await t.layout()).minos.length, 1);
  await k('Control+z', 'Control+y');
  assert.equal((await t.layout()).minos.length, 1);
  step('놓기·무르기·다시하기');
  // 놓인 블록 집어 옮기기 + 꾹 누르기 (DAS/ARR)
  await k('ArrowUp', 'Space');
  assert.equal((await t.held()).defId, 'I-tube');
  assert.equal((await t.layout()).minos.length, 0);
  await t.page.keyboard.down('ArrowLeft');
  await t.wait(450);
  await t.page.keyboard.up('ArrowLeft');
  await k('Space');
  assert.deepEqual(minoAt(await t.layout()), ['I-tube,0,0,6']);
  step('집어 옮기기, 꾹 눌러 벽까지');
  // 돌리고 내려놓기
  await k('e', 'x');
  assert.equal((await t.held()).r, 1);
  await k('z');
  assert.equal((await t.held()).r, 0);
  await k('Escape');
  assert.equal(await t.held(), null);
  step('Q/E·Z/X·Esc');
  // 처음부터: 짧게는 안 되고 꾹 눌러야
  await k('r');
  assert.equal((await t.layout()).minos.length, 1);
  await t.page.keyboard.down('r');
  await t.wait(520);
  await t.page.keyboard.up('r');
  assert.equal((await t.layout()).minos.length, 0);
  step('R 꾹 = 처음부터');
  // 힌트 두 단계
  await k('h');
  await t.until('트레이 반짝', async () => (await t.count('.g-tile.flash[data-id="O-empty"]')) === 1);
  assert.equal(await t.page.evaluate(() => window.dev.game.game.hint.stage), 1);
  await k('h');
  assert.equal(await t.page.evaluate(() => window.dev.game.game.hint.stage), 2);
  step('힌트');
  // 풀이: 블록, 그리고 부품을 딴 칸에 놓았다가 돌리고 치우고 제자리에
  await k('1', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space');
  assert.deepEqual((await t.layout()).minos, SOLVED.minos);
  await k('Tab', '1');
  const cur = () => t.page.evaluate(() => window.dev.game.game.cursorCell);
  const go = async (x, y) => {
    for (let i = 0; i < 12; i++) {
      const c = await cur();
      if (c.x === x && c.y === y) return;
      await k(c.x > x ? 'ArrowLeft' : c.x < x ? 'ArrowRight' : c.y > y ? 'ArrowUp' : 'ArrowDown');
    }
    assert.fail(`커서가 (${x},${y}) 에 못 간다`);
  };
  await go(1, 7);
  await k('Space');
  assert.deepEqual((await t.layout()).parts, [{ x: 1, y: 7, type: 'tramp', dir: 'right' }]);
  await k('x');
  assert.equal((await t.layout()).parts[0].dir, 'left');
  await k('Delete');
  assert.equal((await t.layout()).parts.length, 0);
  step('부품 놓기·돌리기·치우기');
  await go(0, 6);
  await k('Space');
  await cleared(t);
  assert.equal((await t.reports())[0].hinted, true);
  // 카드를 닫고 고쳐도, 더 좋아지지 않으면 다시 보고하지 않는다
  await k('Escape');
  assert.equal(await t.shown('.g-card'), false);
  await k('Backspace', 'Shift+Backspace');
  await t.until('다시 클리어', () => t.shown('.g-card'));
  assert.equal((await t.reports()).length, 1);
  await k('Enter');
  assert.deepEqual(await t.log(), ['next']);
  step('카드 닫기, 다시 클리어, Enter = 다음');
  return t;
}

/** 마우스와 터치가 같은 차례를 밟는다. p = 누르고 움직이고 떼는 법 */
async function pointer(t, p) {
  const tile = (id) => t.mid(`[data-id="${id}"]`);
  const click = async (sel) => p.tap(await t.mid(sel));
  // 탭 = 그 자리에서 회전
  await p.tap(await tile('I-tube'));
  assert.equal(await t.page.evaluate(() => window.dev.game.game.rot['I-tube']), 1);
  assert.equal(await t.held(), null);
  step('트레이 탭 = 회전');
  // 끌어다 놓기: 세로 I 를 5열에 (블록 가운데 = 5.5)
  await p.drag(await tile('I-tube'), await t.at(5.5, 4 + p.lift));
  assert.deepEqual((await t.layout()).minos.map((m) => m.id), ['I-tube']);
  const cells = await t.page.evaluate(() => { const b = window.dev.game.game.session.board; return b.owner.flatMap((o, i) => (o ? [i % b.w] : [])); });
  assert.deepEqual([...new Set(cells)], [5]);
  step('끌어다 놓기');
  await click('[data-act="undo"]');
  assert.equal((await t.layout()).minos.length, 0);
  await click('[data-act="redo"]');
  assert.equal((await t.layout()).minos.length, 1);
  step('무르기·다시하기 버튼');
  // 놓인 블록을 끌어 옮기기
  await p.drag(await t.at(5.5, 6.5), await t.at(3.5, 6.5));
  const col = await t.page.evaluate(() => { const b = window.dev.game.game.session.board; return b.owner.flatMap((o, i) => (o ? [i % b.w] : [])); });
  assert.deepEqual([...new Set(col)], [3]);
  step('놓인 블록 끌어 옮기기');
  // 트레이에서 들고 판 밖에서 떼면 취소
  await p.drag(await tile('O-empty'), await t.mid('[data-act="help"]'));
  assert.equal((await t.layout()).minos.length, 1);
  assert.equal(await t.held(), null);
  step('판 밖에서 떼면 취소');
  if (p.wheel) {
    await p.wheel(await tile('O-empty'));
    step('끄는 중 휠·우클릭 = 회전');
  }
  await click('[data-act="reset"]');
  assert.equal((await t.layout()).minos.length, 0);
  step('처음부터');
  await click('[data-act="hint"]');
  await t.until('트레이 반짝', async () => (await t.count('.g-tile.flash[data-id="O-empty"]')) === 1);
  await click('[data-act="hint"]');
  assert.equal(await t.page.evaluate(() => window.dev.game.game.hint.stage), 2);
  step('힌트');
  await p.drag(await tile('O-empty'), await t.at(1, 6 + p.lift));
  assert.deepEqual((await t.layout()).minos, SOLVED.minos);
  const tramp = async (x, y) => p.drag(await tile('tramp'), await t.at(x + 0.5, y + 0.5 + p.partLift));
  await tramp(1, 7);
  assert.deepEqual((await t.layout()).parts, [{ x: 1, y: 7, type: 'tramp', dir: 'right' }]);
  await p.tap(await t.at(1.5, 7.5));
  assert.equal((await t.layout()).parts[0].dir, 'left');
  // 부품을 끌어 옮기기 (무르기 한 번)
  await p.drag(await t.at(1.5, 7.5), await t.at(1.5, 6.5));
  assert.deepEqual((await t.layout()).parts, [{ x: 1, y: 6, type: 'tramp', dir: 'left' }]);
  await click('[data-act="undo"]');
  assert.deepEqual((await t.layout()).parts, [{ x: 1, y: 7, type: 'tramp', dir: 'left' }]);
  // 판 밖으로 끌어내면 치우기
  await p.drag(await t.at(1.5, 7.5), await t.mid('[data-act="undo"]'));
  assert.equal((await t.layout()).parts.length, 0);
  step('부품 놓기·돌리기·옮기기·치우기');
  await tramp(0, 6);
  await cleared(t);
  await t.wait(400); // 카드가 자리를 잡을 때까지
  await click('.g-big-btn.main');
  assert.deepEqual(await t.log(), ['next']);
  step('카드에서 다음');
}

async function mouse(browser) {
  const t = await open(browser, { viewport: { width: 1440, height: 810 } }, 'level2');
  const m = t.page.mouse;
  await pointer(t, {
    lift: 0,
    partLift: 0,
    tap: async ([x, y]) => {
      await m.move(x, y);
      await m.down();
      await t.wait(40);
      await m.up();
      await t.wait(60);
    },
    drag: async ([x, y], [tx, ty]) => {
      await m.move(x, y);
      await m.down();
      await m.move(tx, ty, { steps: 12 });
      await t.wait(60);
      await m.up();
      await t.wait(90);
    },
    wheel: async ([x, y]) => {
      const n = (await t.layout()).minos.length;
      await m.move(x, y);
      await m.down();
      const [bx, by] = await t.at(6, 2);
      await m.move(bx, by, { steps: 8 });
      await t.wait(40);
      await m.wheel(0, 120);
      await t.wait(60);
      assert.equal((await t.held()).r, 1);
      await m.down({ button: 'right' });
      await m.up({ button: 'right' });
      await t.wait(60);
      assert.equal((await t.held()).r, 2);
      const [hx, hy] = await t.mid('[data-act="help"]');
      await m.move(hx, hy, { steps: 6 });
      await m.up();
      await t.wait(60);
      assert.equal((await t.layout()).minos.length, n);
    },
  });
  return t;
}

async function touch(browser) {
  const t = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'level2');
  const cdp = await t.page.context().newCDPSession(t.page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await pointer(t, {
    // 블록은 손가락보다 1.5칸, 새 부품은 1.1칸 위에 뜬다
    lift: 1.5,
    partLift: 1.1,
    tap: async (a) => {
      await send('touchStart', [a]);
      await t.wait(50);
      await send('touchEnd', []);
      await t.wait(80);
    },
    drag: async (a, b) => {
      await send('touchStart', [a]);
      for (let i = 1; i <= 12; i++) {
        const q = [a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12];
        // 중간에 다른 손가락이 닿아도 흔들리지 않는다
        await send('touchMove', i > 4 && i < 8 ? [q, [200, 300]] : [q]);
        await t.wait(8);
      }
      await t.wait(60);
      await send('touchEnd', []);
      await t.wait(90);
    },
  });
  // 끊긴 터치(pointercancel)는 되돌린다
  const u = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'level2');
  const c2 = await u.page.context().newCDPSession(u.page);
  const s2 = (type, pts) => c2.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const from = await u.mid('[data-id="O-empty"]');
  const to = await u.at(3, 5);
  await s2('touchStart', [from]);
  await s2('touchMove', [[from[0], from[1] - 60]]);
  await s2('touchMove', [to]);
  await u.wait(60);
  assert.equal((await u.held()).defId, 'O-empty');
  await s2('touchCancel', []);
  await u.wait(60);
  assert.equal(await u.held(), null);
  assert.equal((await u.layout()).minos.length, 0);
  step('터치가 끊기면 취소');
  assert.deepEqual(u.errors, []);
  await u.close();
  return t;
}

/** 창이 포커스를 잃으면 끌기·눌린 키 정리, 반복해서 열고 닫아도 남는 것이 없다 */
async function edges(browser) {
  const t = await open(browser, { viewport: { width: 1024, height: 768 } }, 'level2');
  const m = t.page.mouse;
  const [x, y] = await t.mid('[data-id="O-empty"]');
  await m.move(x, y);
  await m.down();
  const [bx, by] = await t.at(4, 3);
  await m.move(bx, by, { steps: 5 });
  await t.wait(50);
  assert.equal((await t.held()).defId, 'O-empty');
  await t.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await t.wait(50);
  assert.equal(await t.held(), null);
  await m.up();
  assert.equal((await t.layout()).minos.length, 0);
  step('포커스를 잃으면 끌기 취소');
  await t.page.keyboard.press('2');
  await t.page.keyboard.down('ArrowLeft');
  await t.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const a = await t.held();
  await t.wait(400);
  assert.deepEqual(await t.held(), a);
  await t.page.keyboard.up('ArrowLeft');
  step('포커스를 잃으면 눌린 키 정리');
  // 화면을 떠나면 멈춘다
  await t.page.evaluate(() => window.dev.game.destroy());
  assert.equal(await t.count('.g'), 0);
  const n = await t.page.evaluate(() => window.dev.game.game.cost.length);
  await t.page.keyboard.press('1');
  await t.wait(150);
  assert.equal(await t.page.evaluate(() => window.dev.game.game.cost.length), n);
  assert.deepEqual(await t.log(), []);
  // 그림을 기다리는 사이에 떠나도 괜찮다
  await t.page.evaluate(() => { window.dev.open(); window.dev.game.destroy(); });
  await t.wait(150);
  assert.equal(await t.page.evaluate(() => window.dev.game.game), null);
  step('destroy 뒤에는 아무 일도 없다');
  return t;
}

/** 전원 귀가 = 클리어. 그 순간 다른 블록을 들고 있어도 */
async function hold(browser) {
  const t = await open(browser, { viewport: { width: 1280, height: 720 } }, 'first');
  const k = async (...keys) => {
    for (const key of keys) {
      await t.page.keyboard.press(key);
      await t.wait(40);
    }
  };
  const goal = ['L-tube,1,-1,4'];
  // 느린 기계에서도 집기 전에 도착하지 않게, 집을 때까지 햄스터를 세워 둔다
  const freeze = () => t.page.evaluate(() => { const { runner } = window.dev.game.game; const tick = runner.tick; runner.tick = () => tick.call(runner, 0); window.thaw = () => (runner.tick = tick); });
  const thaw = () => t.page.evaluate(() => void window.thaw());
  await freeze();
  // 쓸모없는 블록 하나를 오른쪽에, 그다음 풀이, 그리고 달리는 동안 하나 더 집는다
  await k('1', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Space');
  const extra = minoAt(await t.layout())[0];
  await k('1', 'x', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space', '1');
  assert.deepEqual(minoAt(await t.layout()), [extra, ...goal]);
  assert.equal((await t.held()).defId, 'L-tube');
  await thaw();
  await t.until('들고 있어도 클리어', () => t.shown('.g-card'));
  assert.equal(await t.held(), null);
  assert.deepEqual(minoAt(await t.layout()), [extra, ...goal]);
  assert.equal((await t.reports())[0].pieces, 2);
  step('키보드로 든 채 전원 귀가 = 클리어, 판은 그대로');
  // 클리어 직후: 손의 블록에 하려던 키가 놓인 블록을 집거나 판을 나가지 않는다
  const again = async () => {
    await t.page.evaluate(() => { window.dev.game.destroy(); window.dev.reports.length = 0; window.dev.open(); });
    await t.page.waitForFunction(() => window.dev.game.game);
    await t.wait(300);
    await freeze();
    await k('1', 'x', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space', '1');
  };
  for (const keys of [['ArrowLeft', 'Space'], ['x', 'Space'], ['Escape'], null]) {
    await again();
    if (!keys) await t.page.keyboard.down('ArrowLeft'); // 꾹 누르던 중
    await thaw();
    await t.page.waitForFunction(() => window.dev.reports.length > 0);
    for (const key of keys ?? ['Space']) await t.page.keyboard.press(key);
    await t.until(`${keys ?? '꾹 ←'} 뒤에도 카드`, () => t.shown('.g-card'));
    if (!keys) await t.page.keyboard.up('ArrowLeft');
    assert.deepEqual(minoAt(await t.layout()), goal);
    assert.equal(await t.held(), null);
    assert.deepEqual(await t.log(), []);
  }
  step('클리어 직후 누른 키가 정답 블록을 건드리지 않는다');
  await t.wait(400);
  await k('Escape');
  await t.page.evaluate(() => { window.dev.game.destroy(); window.dev.reports.length = 0; window.dev.open(); });
  await t.page.waitForFunction(() => window.dev.game.game);
  await t.wait(300);
  await k('1', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Space', '1', 'x', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space');
  await t.until('다시 두 개로 클리어', () => t.shown('.g-card'));
  // 이미 깬 판을 고칠 때는 집은 블록을 빼앗지 않는다
  await t.wait(400);
  await k('Escape');
  const uidAt = (i) => t.page.evaluate((i) => { const g = window.dev.game.game; return g.session.board.placed.filter((p) => !g.sceneFixed.has(p.uid))[i].uid; }, i);
  const spot = await t.page.evaluate((u) => { const g = window.dev.game.game; const p = g.session.board.placed.find((q) => q.uid === u); const c = p.cells[0]; return [g.scene.px(p.x + c.x + 0.5), g.scene.py(p.y + c.y + 0.5)]; }, await uidAt(0));
  const m = t.page.mouse;
  await m.move(...spot);
  await m.down();
  await m.move(spot[0] - 30, spot[1] - 60, { steps: 6 });
  await t.wait(900);
  assert.equal((await t.held()).defId, 'L-tube');
  assert.equal(await t.shown('.g-card'), false);
  const [ox, oy] = await t.mid('[data-act="help"]');
  await m.move(ox, oy, { steps: 6 });
  await m.up();
  await t.until('치우고 다시 클리어', () => t.shown('.g-card'));
  assert.deepEqual((await t.reports()).map((r) => r.pieces), [2, 1]);
  step('깬 판을 고치는 동안은 기다린다');
  // 마우스로 끄는 중에 전원 귀가
  await t.wait(400);
  await k('Escape');
  await t.page.evaluate(() => { window.dev.game.destroy(); window.dev.reports.length = 0; window.dev.open(); });
  await t.page.waitForFunction(() => window.dev.game.game);
  await t.wait(300);
  await freeze();
  await k('1', 'x', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space');
  await m.move(...(await t.mid('[data-id="L-tube"]')));
  await m.down();
  await m.move(...(await t.at(4, 3)), { steps: 6 });
  await t.wait(60);
  assert.equal((await t.held()).defId, 'L-tube');
  await thaw();
  await t.until('끄는 중에도 클리어', () => t.shown('.g-card'));
  await m.move(...(await t.at(4, 4)), { steps: 3 });
  await m.up();
  await t.wait(100);
  assert.deepEqual(minoAt(await t.layout()), goal);
  assert.equal(await t.shown('.g-card'), true);
  step('끄는 중에 전원 귀가 = 클리어, 떼도 놓이지 않는다');
  return t;
}

/** 작은 화면: 넘친 트레이를 마우스만으로 넘기고, 정보줄이 겹치지 않는다 */
async function small(browser) {
  let last;
  for (const [width, height, level] of [[800, 600, 'busy'], [360, 640, 'busy'], [360, 640, '6-6-grand-machine']]) {
    if (last) await last.close();
    const t = (last = await open(browser, { viewport: { width, height } }, level));
    const hidden = () => t.page.evaluate(() => {
      const s = document.querySelector('.g-scroll').getBoundingClientRect();
      return [...document.querySelectorAll('.g-tile')].filter((e) => { const r = e.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; return x < s.left || x > s.right || y < s.top || y > s.bottom; }).map((e) => e.dataset.id);
    });
    const start = await hidden();
    assert.ok(start.length, `${width}×${height}: 넘치지 않아 시험이 안 된다`);
    const box = await t.page.locator('.g-scroll').boundingBox();
    await t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    let left = start;
    for (let i = 0; i < 40 && left.length; i++) {
      await t.page.mouse.wheel(0, 40);
      await t.wait(20);
      const now = new Set(await hidden());
      left = left.filter((id) => now.has(id));
    }
    assert.deepEqual(left, [], `${width}×${height} 휠`);
    await t.page.mouse.wheel(0, -4000);
    await t.wait(60);
    assert.deepEqual(await hidden(), start);
    left = start;
    for (let i = 0; i < 8 && left.length; i++) {
      await t.page.mouse.click(...(await t.mid('.g-more')));
      await t.wait(40);
      const now = new Set(await hidden());
      left = left.filter((id) => now.has(id));
    }
    assert.deepEqual(left, [], `${width}×${height} 더 보기`);
    // 끝까지 넘기면 마지막 칸이 버튼에 가리지 않는다
    await t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await t.page.mouse.wheel(0, 4000);
    await t.wait(60);
    const covered = await t.page.evaluate(() => {
      const m = document.querySelector('.g-more').getBoundingClientRect();
      return [...document.querySelectorAll('.g-tile')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > m.left && r.left < m.right && r.bottom > m.top && r.top < m.bottom; }).map((e) => e.dataset.id);
    });
    if (width < height) assert.deepEqual(covered, [], `${width}×${height}: 버튼이 칸을 가린다`);
    assert.deepEqual(t.errors, []);
    step(`${width}×${height}: 가려진 ${start.length}개를 휠로도, 더 보기로도 꺼낸다`);
  }
  await last.close();
  for (const level of ['6-2-two-floors', '6-4-counter', '6-6-grand-machine']) {
    if (level !== '6-2-two-floors') await last.close();
    last = await open(browser, { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }, level);
    await last.page.evaluate(() => document.fonts.ready);
    await last.wait(100);
    const [a, b] = await last.page.evaluate(() => [document.querySelector('.g-goals').getBoundingClientRect().right, document.querySelector('.g-queue').getBoundingClientRect().left]);
    assert.ok(a <= b, `${level}: 목표 ${a} 가 햄스터 줄 ${b} 과 겹친다`);
  }
  step('360×640: 왕관 숫자와 햄스터 줄이 겹치지 않는다');
  return last;
}

/** 도움말의 요소 다시 보기를 키보드로 */
async function help(browser) {
  const t = await open(browser, { viewport: { width: 1280, height: 720 } }, 'busy');
  const k = async (key) => {
    await t.page.keyboard.press(key);
    await t.wait(60);
  };
  const on = () => t.page.evaluate(() => document.activeElement.textContent);
  const names = await (await k('/'), t.page.locator('.g-topic').allTextContents());
  assert.ok(names.length > 3);
  assert.equal(await on(), names[0]);
  await k('ArrowRight');
  assert.equal(await on(), names[1]);
  await k('Tab');
  await k('ArrowLeft');
  await k('ArrowRight');
  assert.equal(await on(), names[2]);
  await k('Enter');
  assert.equal(await t.shown('.g-help'), false);
  assert.equal(await t.page.locator('.g-demo h2').textContent(), names[2]);
  await k('Escape');
  assert.equal(await t.count('.g-pop'), 0);
  await k('/');
  await k('ArrowLeft'); // 맨 뒤 = 닫기
  await k('Enter');
  assert.equal(await t.count('.g-pop'), 0);
  assert.deepEqual(await t.log(), []);
  step('방향키·Tab 으로 고르고 Enter 로 연다');
  return t;
}

/** 끝없는 굴: 다시 깨면 카드와 저장이 같다. 보상이 바닥나도 내려간다 */
async function burrow(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hamster-runtime:v2')).modes.rogue.run);
  const go = async (run) => {
    await page.goto('about:blank'); // 같은 주소로 가면 보던 화면이 되살아난다
    await page.goto(APP);
    await page.locator('.start').waitFor();
    await page.evaluate((run) => localStorage.setItem('hamster-runtime:v2', JSON.stringify({ v: 2, epoch: 0, levels: {}, owned: [], look: { hat: null, skin: 'wood', room: 'den' }, settings: { sound: false, calm: true, preview: true }, met: ['ham:tiny:red'], modes: { rogue: { run, best: 0 } }, bonus: 0, used: 0, made: [], gone: [], last: null })), run);
    await page.reload();
    await page.locator('.start').waitFor();
    await page.getByText('끝없는 굴', { exact: true }).click();
  };
  // 풀이가 위에서 곧게 떨어지고, 쓸모없는 네모 하나를 곁들여도 깨지는 1층을 찾는다
  await page.goto(APP);
  const plan = await page.evaluate(async () => {
    const R = await import('/src/core/rogue2.ts');
    const { buildFixed, srsCells } = await import('/src/core/level.ts');
    const { landings } = await import('/src/core/reach.ts');
    const { evaluate } = await import('/src/core/live.ts');
    const { computeLayout } = await import('/src/game/layout.ts');
    for (let s = 0; s < 60; s++) {
      const run = R.newRun(`e2e-${s}`);
      const { level, money } = R.floorLevel(run);
      const price = R.priceOf(run);
      if (level.solution.parts.length || money < R.layoutPrice(level.solution, price) + price('O-empty')) continue;
      const top = (b, id, r) => {
        const cols = new Map();
        for (const p of landings(b, id, r)) if (!cols.has(p.x) || p.y < cols.get(p.x)) cols.set(p.x, p.y);
        return cols;
      };
      const base = buildFixed(level).board;
      for (const [x, y] of top(base, 'O-empty', 0)) {
        const b = buildFixed(level).board;
        const put = (m) => top(b, m.id, m.r).get(m.x) === m.y && (b.placeCells(m.id, m.r, srsCells(m.id, m.r), m.x, m.y), true);
        const extra = { id: 'O-empty', r: 0, x, y };
        if (![extra, ...level.solution.minos].every(put) || !evaluate(b, level).cleared) continue;
        const l = computeLayout(innerWidth, innerHeight, level.w, level.h);
        return { run, extra, minos: level.solution.minos, cell: l.cell, x: l.x, y: l.y, wide: level.w };
      }
    }
    return null;
  });
  assert.ok(plan, '알맞은 층이 없다');
  await go(plan.run);
  await page.getByText('1층 내려가기').click();
  await page.locator('.g-tile').first().waitFor();
  await page.waitForTimeout(900);
  if (await page.locator('.g-pop').count()) await page.keyboard.press('Escape');
  const at = (x, y) => [plan.x + x * plan.cell, plan.y + y * plan.cell];
  const ids = await page.locator('.g-tile').evaluateAll((e) => e.map((t) => t.dataset.id));
  const drop = async (m) => {
    await page.keyboard.press(String(ids.indexOf(m.id) + 1));
    for (let i = 0; i < m.r; i++) await page.keyboard.press('x');
    const cells = await page.evaluate(async (m) => (await import('/src/core/level.ts')).srsCells(m.id, m.r), m);
    for (let i = 0; i < plan.wide; i++) await page.keyboard.press('ArrowLeft');
    for (let i = 0; i < m.x + Math.min(...cells.map((c) => c.x)); i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
  };
  for (const m of [plan.extra, ...plan.minos]) await drop(m);
  const shown = async () => {
    await page.locator('.g-card').waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);
    return Number(await page.locator('.g-card .coins b').textContent());
  };
  const first = await shown();
  assert.equal((await saved()).wallet, first);
  // 네모를 판 밖으로 끌어내고 다시 깬다
  await page.keyboard.press('Escape');
  await page.mouse.move(...at(plan.extra.x + 1.5, plan.extra.y + 1));
  await page.mouse.down();
  await page.mouse.move(...at(-3, 2), { steps: 10 });
  await page.waitForTimeout(80);
  await page.mouse.up();
  const second = await shown();
  assert.ok(second > first, `${first} → ${second}`);
  const run = await saved();
  assert.equal(run.wallet, second);
  assert.equal(run.floor, 2);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(Number(await page.locator('.coins b').first().textContent()), second);
  step(`다시 깨면 카드도 저장도 ${first} → ${second}원`);
  // 고를 보상이 없는 저장
  await go({ ...run, floor: 31, cleared: 30, phase: 'reward', offer: [] });
  await page.getByText('31층 내려가기').waitFor({ timeout: 3000 });
  step('보상이 바닥나도 다음 층으로');
  return { errors, close: () => ctx.close() };
}

/** 매 프레임 하는 일이 가벼운가. 시간은 컴퓨터마다 달라서 무엇을 그리는지를 센다 */
async function light(browser) {
  let last;
  for (const [w, h, dpr] of [[1920, 1080, 1], [1536, 864, 1.25], [1280, 720, 1.5], [390, 844, 2]]) {
    await last?.close();
    const t = (last = await open(browser, { viewport: { width: w, height: h }, deviceScaleFactor: dpr }, '6-6-grand-machine'));
    await t.page.keyboard.press('Escape');
    await t.wait(1500);
    const r = await t.page.evaluate(async () => {
      const out = { frames: 0, sheets: 0, layers: 0, off: [] };
      const P = CanvasRenderingContext2D.prototype;
      const { drawImage } = P;
      P.drawImage = function (im, ...a) {
        if (im.width >= 1500 && !(im instanceof HTMLCanvasElement)) out.sheets++;
        else if (im.width * im.height > 60000) {
          const m = this.getTransform();
          const whole = (v) => Math.abs(v - Math.round(v)) < 1e-3;
          const [dw, dh] = a.length > 2 ? a.slice(-2) : [im.width, im.height];
          out.layers++;
          if (!whole(m.e + a.at(a.length > 2 ? -4 : 0) * m.a) || !whole(m.f + a.at(a.length > 2 ? -3 : 1) * m.d) || Math.abs(dw * m.a - im.width) > 0.01 || Math.abs(dh * m.d - im.height) > 0.01) out.off.push(`${im.width}x${im.height}`);
        }
        return drawImage.call(this, im, ...a);
      };
      for (; out.frames < 40; out.frames++) await new Promise(requestAnimationFrame);
      P.drawImage = drawImage;
      const box = document.querySelector('.g').getBoundingClientRect();
      const big = [...document.querySelectorAll('.g > canvas')].filter((c) => { const q = c.getBoundingClientRect(); return q.width * q.height > box.width * box.height * 0.95; });
      return { ...out, big: big.length };
    });
    const at = `${w}×${h}@${dpr}`;
    assert.ok(r.layers > 0, `${at}: 층을 못 찾았다`);
    assert.deepEqual([...new Set(r.off)], [], `${at}: 층이 기기 px 에 어긋나 매 프레임 다시 보간된다`);
    assert.ok(r.sheets < r.frames / 2, `${at}: 원본 시트를 매 프레임 줄여 그린다 (${r.sheets}/${r.frames})`);
    if (w > h) assert.equal(r.big, 0, `${at}: 가만히 있는데 창 전체 캔버스가 켜져 있다`);
    step(`${at} 가만히 있을 때 층은 그대로 얹고 큰 그림은 안 건드린다`);
  }
  return last;
}

/** 나눠 그리고 미리 줄여 두느라 빠지거나 남는 그림이 없는가 */
async function paint(browser) {
  const wide = { viewport: { width: 1280, height: 720 } };
  // 판 끝의 고양이는 기둥을 넘어 달아난다. 판 캔버스 끝에서 잘리면 안 된다
  let t = await open(browser, wide, '2-5-brave');
  await t.page.keyboard.press('Escape');
  await t.wait(300);
  for (const look of ['left', 'right']) {
    const r = await t.page.evaluate((look) => {
      const g = window.dev.game.game;
      cancelAnimationFrame(g.raf);
      const now = performance.now();
      const x = look === 'left' ? g.level.w - 2 : 0;
      g.level.cats.splice(0, 9, { x, y: 4, look });
      g.world = { ...g.world, shooed: new Set([0]) };
      g.scene.catRun.set(0, 0.4);
      g.scene.lastNow = now;
      g.render(now, 0);
      const box = g.cv.getBoundingClientRect();
      const count = (cv, x) => {
        const d = cv.getContext('2d').getImageData(x, Math.round(g.scene.py(3.5)), 30, Math.round(g.scene.c * 1.6)).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 150) n++;
        return n;
      };
      const edge = look === 'left' ? Math.round(box.right) : Math.round(box.left) - 30;
      return { on: !g.skyCv.hidden, out: count(g.skyCv, edge), twice: count(g.skyCv, look === 'left' ? edge - 32 : edge + 32) };
    }, look);
    assert.ok(r.on && r.out > 300, `${look}: 달아나는 고양이가 판 캔버스 끝에서 잘린다 ${JSON.stringify(r)}`);
    assert.equal(r.twice, 0, `${look}: 고양이가 판 위에 두 번 그려진다`);
  }
  step('판 끝의 고양이가 잘리지 않고 달아난다');
  await t.close();
  // 시연 창을 띄운 채 브라우저를 확대한다
  t = await open(browser, wide, '2-5-brave');
  const cdp = await t.page.context().newCDPSession(t.page);
  const solid = () => t.page.evaluate(() => {
    const cv = document.querySelector('.g-demo-cv');
    const c = cv.width / 5.4;
    return cv.getContext('2d').getImageData(Math.round(c * 4.55), Math.round(c * 1.4), 1, 1).data[3];
  });
  assert.ok((await solid()) > 200, '시연 창의 판 바탕');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 576, deviceScaleFactor: 1.25, mobile: false });
  await t.wait(150);
  assert.equal(await t.page.evaluate(() => devicePixelRatio), 1.25);
  assert.ok((await solid()) > 200, '확대하면 시연 창의 층만 작아진다');
  step('시연 창이 떠 있을 때 확대해도 그대로');
  await t.close();
  // 스킨을 한 번 못 받았다가 다음에 받는다
  let block = true;
  t = await open(browser, wide, '1-1-first-drop&skin=ice', (page) => page.route('**/skin-ice.webp*', (r) => (block ? r.abort() : r.continue())));
  const pink = async () => {
    await t.page.keyboard.press('1');
    await t.wait(200);
    await t.page.keyboard.press('Space');
    return t.page.evaluate(async () => {
      let n = 0;
      for (let k = 0; k < 16; k++) {
        await new Promise(requestAnimationFrame);
        const { cv } = window.dev.game.game;
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 79 && d[i + 2] === 163) n++;
      }
      return n;
    });
  };
  assert.ok((await pink()) > 0, '못 받으면 표시가 나온다');
  block = false;
  t.errors.length = 0;
  await t.page.evaluate(() => { window.dev.game.destroy(); window.dev.open(); });
  await t.page.waitForFunction(() => window.dev.game.game);
  await t.wait(300);
  assert.equal(await pink(), 0, '다시 받았는데도 떨어지는 블록이 분홍이다');
  step('못 받았던 스킨을 다시 받으면 제 그림으로');
  return t;
}

(async () => {
  const server = await serve();
  let bad = 0;
  const browser = await chromium.launch();
  try {
    for (const [name, f] of Object.entries({ key: keyboard, mouse, touch, edges, hold, small, help, burrow, light, paint })) {
      if (only && only !== name) continue;
      console.log(name);
      try {
        const t = await f(browser);
        assert.deepEqual(t.errors, [], '콘솔 오류');
        await t.close();
        console.log('  통과');
      } catch (e) {
        bad++;
        console.error(e);
      }
    }
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(bad ? 1 : 0);
})();
