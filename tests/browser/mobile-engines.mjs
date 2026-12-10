import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';
import { createServer } from 'vite';

process.env.NEXT_PUBLIC_SUPABASE_URL = '';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = '';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });

async function checkTapTargets(page) {
  const undersized = await page.evaluate(() => {
    const controls = document.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)');
    return [...controls].filter(control => control.getClientRects().length > 0).flatMap(control => {
      const { width, height } = control.getBoundingClientRect();
      if (width >= 44 && height >= 44) return [];
      return [{ control: control.id || control.getAttribute('aria-label') || control.textContent, width, height }];
    });
  });
  assert.deepEqual(undersized, [], 'Every visible tap target needs 44 × 44 CSS pixels');
}

async function center(locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'The gesture target is visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function swipe(page, touch, from, to) {
  const previousScroll = await page.evaluate(() => [scrollX, scrollY]);
  if (touch) {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [from]);
    for (let step = 1; step <= 6; step++) {
      await send('touchMove', [{ x: from.x + (to.x - from.x) * step / 6, y: from.y + (to.y - from.y) * step / 6 }]);
    }
    await send('touchEnd', []);
  } else {
    // Playwright WebKit exposes trusted touch taps. Use its native mouse input for continuous pointer movement.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  }
  assert.deepEqual(await page.evaluate(() => [scrollX, scrollY]), previousScroll, 'Dragging leaves the page in place');
}

async function checkPhone(engine, device) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext(devices[device]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('#start').waitFor();
    await checkTapTargets(page);
    await page.evaluate(() => {
      window.stationPointers = {};
      document.addEventListener('pointerdown', event => {
        const button = event.target.closest('button');
        if (button && event.isTrusted) window.stationPointers[button.dataset.action || button.id] = event.pointerType;
      });
    });
    await page.locator('#start').tap();
    const guide = page.getByRole('button', { name: 'Dismiss first-play guide' });
    await guide.waitFor();
    await checkTapTargets(page);
    await guide.tap();
    await page.locator('[data-action=kopi]').tap();
    const sugar = page.locator('[data-action=sugar]');
    const cup = page.locator('#cup');
    for (const handle of [sugar, cup]) {
      assert.equal(await handle.evaluate(el => getComputedStyle(el).touchAction), 'none', 'Allow the station to own this drag');
    }
    const touch = engine === chromium ? await context.newCDPSession(page) : null;
    await sugar.scrollIntoViewIfNeeded();
    await swipe(page, touch, await center(sugar), await center(cup));
    assert.match(await page.locator('#cup-count').innerText(), /\b1 spoon\b/);
    await cup.scrollIntoViewIfNeeded();
    const start = await center(cup);
    await swipe(page, touch, start, { x: start.x, y: start.y - 85 });
    assert.match(await page.locator('#recipe').innerText(), /cup is empty/i);
    assert.match(await page.locator('#cup-count').innerText(), /\b0 spoons\b/);
    const pointers = await page.evaluate(() => window.stationPointers);
    assert.equal(pointers.kopi, 'touch');
    assert.equal(pointers.sugar, touch ? 'touch' : 'mouse');
    assert.equal(pointers.cup, pointers.sugar);
    assert.deepEqual(errors, []);
    console.log(device + ', ' + engine.name() + ' ' + browser.version() + ': 44px controls, touch taps, ' + pointers.cup + ' sugar and serve drags passed.');
  } finally {
    await browser.close();
  }
}

try {
  await server.listen();
  await checkPhone(webkit, 'iPhone 15');
  await checkPhone(chromium, 'Pixel 7');
} finally {
  await server.close();
}
