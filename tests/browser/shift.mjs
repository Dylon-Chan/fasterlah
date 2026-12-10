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
    await activate(prop(order.base));
    await addSugar();
    await capture('station');
    assert.match(await page.locator('#cup-count').innerText(), /\b1\b/);
    await activate(page.locator('#bin'));
    assert.match(await page.locator('#cup-count').innerText(), /\b0\b/);
    assert.deepEqual(readOrder(await firstOrder.innerText()), order);

    await activate(prop(order.base));
    await activate(prop(order.milk));
    for (let spoon = 0; spoon < order.sugar; spoon++) await addSugar();
    if (order.iced) await activate(prop('ice'));
    await serve();
    await page.waitForFunction(() => Number(document.querySelector('#points')?.textContent.match(/\d+/)?.[0]) > 0);
    await checkLayout(page);

    for (let strike = 0; strike < 3; strike++) {
      const next = readOrder(await firstOrder.innerText());
      await activate(prop(next.base === 'teh' ? 'kopi' : 'teh'));
      await serve();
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
