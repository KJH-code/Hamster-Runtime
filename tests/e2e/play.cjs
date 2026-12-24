/**
 * 실제 입력으로 판을 깨 본다: 키보드만 / 마우스만 / 터치만.
 *   node tests/e2e/play.cjs [key|mouse|touch]
 * playwright 는 저장소 의존성이 아니다. NODE_PATH 로 보이는 것을 쓴다.
 * 상태는 window.dev 로 읽기만 하고, 조작은 모두 진짜 이벤트로 보낸다.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const PORT = 5391;
const URL_ = `http://localhost:${PORT}/src/game/dev/game-dev.html`;
const only = process.argv[2];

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

async function open(browser, opts, level) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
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

(async () => {
  const server = await serve();
  let bad = 0;
  const browser = await chromium.launch();
  try {
    for (const [name, f] of Object.entries({ key: keyboard, mouse, touch, edges })) {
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
