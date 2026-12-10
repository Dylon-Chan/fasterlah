import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Core gameplay checks run offline, even when a developer has a live project configured.
process.env.NEXT_PUBLIC_SUPABASE_URL = '';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = '';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;

async function checkLayout(page) {
  const state = await page.evaluate(async () => {
    const failedImages = [];
    await Promise.all([...document.images].map(async (img) => {
      try {
        await img.decode();
      } catch {
        failedImages.push(img.currentSrc || img.src);
      }
    }));
    return {
      width: document.documentElement.clientWidth,
      contentWidth: document.documentElement.scrollWidth,
      failedImages,
    };
  });
  assert.equal(state.contentWidth, state.width, 'The page should fit the viewport');
  assert.deepEqual(state.failedImages, [], 'Every station sprite should load');
}

async function center(locator) {
  const box = await locator.boundingBox();
  assert.ok(box && box.width && box.height, 'The gesture target should be visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page, touchSession, from, to) {
  const scroll = await page.evaluate(() => scrollY);
  if (touchSession) {
    const send = (type, points) => touchSession.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await send('touchStart', [from]);
    for (let step = 1; step <= 8; step++) {
      await send('touchMove', [{
        x: from.x + (to.x - from.x) * step / 8,
        y: from.y + (to.y - from.y) * step / 8,
      }]);
    }
    await send('touchEnd', []);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  }
  assert.equal(await page.evaluate(() => scrollY), scroll, 'A station drag should keep the page still');
}

function readOrder(text) {
  const match = text.match(/\b(Kopi|Teh)\b(?:\s+(O|C)\b)?(?:\s+(Kosong|Siew Dai|Ga Dai)\b)?(?:\s+(Peng)\b)?/i);
  assert.ok(match, 'The waiting customer should display their order');
  return {
    base: match[1].toLowerCase(),
    milk: { o: 'none', c: 'evaporated' }[match[2]?.toLowerCase()] ?? 'condensed',
    sugar: { kosong: 0, 'siew dai': 1, 'ga dai': 3 }[match[3]?.toLowerCase()] ?? 2,
    iced: Boolean(match[4]),
  };
}

async function playShift(options) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    // Use the real shared-shift generator with two known consecutive customer tickets.
    await page.clock.setFixedTime(new Date('2026-12-10T13:34:00Z'));
    const failures = [];
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('response', (response) => {
      if (response.url().startsWith(server.resolvedUrls.local[0]) && response.status() >= 400) {
        failures.push(response.status() + ' ' + response.url());
      }
    });
    const touch = options.hasTouch ? await context.newCDPSession(page) : null;
    const activate = (button) => touch ? button.tap() : button.click();
    const prop = (name) => page.locator('[data-action="' + name + '"]');
    const cup = page.locator('#cup');
    const firstOrder = page.locator('#customers li').first();
    const addSugar = async () => {
      await prop('sugar').scrollIntoViewIfNeeded();
      await drag(page, touch, await center(prop('sugar')), await center(cup));
    };
    const serve = async () => {
      await cup.scrollIntoViewIfNeeded();
      const from = await center(cup);
      await drag(page, touch, from, { x: from.x, y: from.y - 90 });
    };
    const makeAndServe = async (ticket) => {
      const recipe = readOrder(ticket);
      await activate(prop(recipe.base));
      if (recipe.milk !== 'none') await activate(prop(recipe.milk));
      for (let spoon = 0; spoon < recipe.sugar; spoon++) await addSugar();
      if (recipe.iced) await activate(prop('ice'));
      await serve();
    };
    const score = async () => parseInt((await page.locator('#points').innerText()).replaceAll(',', ''), 10);
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole('button', { name: 'Start Shift' }).waitFor();
    await checkLayout(page);
    const capture = async (screen) => {
      const dir = process.env.FASTERLAH_CAPTURE_DIR;
      if (!dir) return;
      await mkdir(dir, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, options.viewport.width + '-' + screen + '.png') });
    };
    await capture('landing');
    await activate(page.getByRole('button', { name: 'Start Shift' }));
    await firstOrder.waitFor();
    const coach = page.getByRole('button',{name:'Dismiss first-play guide'});
    await coach.waitFor();
    await activate(coach);
    assert.equal(await page.locator('#onboarding').isVisible(), false);
    const order = readOrder(await firstOrder.innerText());
    const wrongBase = order.base === 'kopi' ? 'teh' : 'kopi';
    await activate(prop(wrongBase));
    assert.equal(await prop('kopi').isDisabled(), true);
    assert.equal(await prop('teh').isDisabled(), true);
    await addSugar();
    await capture('station');
    assert.match(await page.locator('#cup-count').innerText(), /\b1\b/);
    await activate(page.locator('#bin'));
    assert.match(await page.locator('#cup-count').innerText(), /\b0\b/);
    assert.deepEqual(readOrder(await firstOrder.innerText()), order);
    assert.equal(await score(), 0, 'Discarding a wrong base costs no points');
    assert.equal(await page.locator('#strikes').innerText(), '0/3 strikes');
    assert.equal(await prop('kopi').isEnabled(), true);
    assert.equal(await prop('teh').isEnabled(), true);

    const blackTicket = await firstOrder.locator('.order-name').innerText();
    assert.equal(blackTicket, 'Kopi O Siew Dai Peng');
    await makeAndServe(blackTicket);
    assert.equal(await page.locator('#strikes').innerText(), '0/3 strikes', 'O without using any milk control should be correct');
    const firstScore = await score();
    assert.ok(firstScore > 0, 'Serving black kopi should award points');

    const milkTicket = await firstOrder.locator('.order-name').innerText();
    assert.equal(milkTicket, 'Kopi Ga Dai');
    await makeAndServe(milkTicket);
    assert.equal(await page.locator('#strikes').innerText(), '0/3 strikes');
    assert.ok(await score() > firstScore, 'The next customer should receive kopi with condensed milk');
    await checkLayout(page);

    assert.equal(await firstOrder.locator('.order-name').innerText(), 'Teh C Kosong Peng');
    await activate(prop('teh'));
    await activate(prop('condensed'));
    await activate(prop('ice'));
    await serve();
    assert.equal(await page.locator('#strikes').innerText(), '1/3 strikes');
    assert.equal(await page.locator('.cup-reaction').innerText(), 'Aiyo, I want evaporated milk leh!');
    for (let strike = 1; strike < 3; strike++) {
      const next = readOrder(await firstOrder.innerText());
      await activate(prop(next.base === 'teh' ? 'kopi' : 'teh'));
      await serve();
      if (strike === 1) {
        assert.equal(await page.locator('.cup-reaction').innerText(), 'Aiyo, I ordered ' + next.base + ' leh!');
      }
    }
    const replay = page.getByRole('button', { name: /play again/i });
    await replay.waitFor();
    await page.evaluate(nativeShare => {
      Object.defineProperty(navigator, 'share', {
        configurable:true,
        value:nativeShare ? async data=>{window.sharedGame = data.url} : undefined
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable:true, value:{writeText:async url=>{window.sharedGame = url}}
      });
    }, Boolean(touch));
    await activate(page.getByRole('button', { name: /share score/i }));
    assert.equal(await page.evaluate(()=>window.sharedGame),server.resolvedUrls.local[0]);
    await checkLayout(page);
    await activate(replay);
    await firstOrder.waitFor();
    assert.equal(await page.locator('#onboarding').isVisible(),false);
    assert.match(await page.locator('#points').innerText(), /\b0\b/);
    assert.deepEqual(failures, []);
    console.log(options.viewport.width + '×' + options.viewport.height + ' passed with ' + (touch ? 'touch' : 'mouse') + ' gestures');
  } finally {
    await context.close();
  }
}

try {
  await server.listen();
  browser = await chromium.launch();
  await playShift({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await playShift({ viewport: { width: 1440, height: 900 } });
} finally {
  await browser?.close();
  await server.close();
}
