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

async function swipe(page, touch, from, to, { pickedUp, overTarget, cancel = false } = {}) {
  const previousScroll = await page.evaluate(() => [scrollX, scrollY]);
  if (touch) {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [from]);
    if (pickedUp) await pickedUp();
    for (let step = 1; step <= 6; step++) {
      await send('touchMove', [{ x: from.x + (to.x - from.x) * step / 6, y: from.y + (to.y - from.y) * step / 6 }]);
    }
    if (overTarget) await overTarget();
    await send(cancel ? 'touchCancel' : 'touchEnd', []);
  } else {
    // Playwright WebKit exposes trusted touch taps. Use its native mouse input for continuous pointer movement.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    if (pickedUp) await pickedUp();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    if (overTarget) await overTarget();
    await page.mouse.up();
  }
  assert.deepEqual(await page.evaluate(() => [scrollX, scrollY]), previousScroll, 'Dragging leaves the page in place');
}

// Read the pixels the browser decoded in the cup opening, excluding the porcelain and counter.
async function rim(page, surface, iced = false) {
  const art = page.locator('#cup img[data-surface="' + surface + '"][data-iced="' + iced + '"]');
  await art.waitFor();
  return art.evaluate(async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 12;
    const ctx = canvas.getContext('2d');
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    ctx.drawImage(image, w * .24, h * .09, w * .46, h * .18, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let brightness = 0;
    let coolPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = pixels.subarray(i, i + 3);
      brightness += (r + g + b) / 3;
      if (b > r + 8 && g > r + 8) coolPixels++;
    }
    return { brightness: brightness / (pixels.length / 4), coolPixels };
  });
}

async function checkIngredients(page, touch) {
  const prop = key => page.locator('[data-action="' + key + '"]');
  const cup = page.locator('#cup');
  const actions = () => page.evaluate(() => window.stationActions.slice());
  async function move(key, target, options) {
    const source = prop(key);
    await source.scrollIntoViewIfNeeded();
    const from = await center(source);
    const to = target === 'cup' ? await center(cup) : { x: 6, y: from.y - 25 };
    await swipe(page, touch, from, to, options);
  }

  const tins = [prop('condensed'), prop('evaporated')];
  async function checkTins(locked) {
    for (const tin of tins) assert.equal(await tin.evaluate(button => button.disabled), locked);
  }
  const black = await rim(page, 'kopi');
  const waiting = await page.locator('.order-name').first().innerText();
  assert.equal(waiting, 'Teh C Siew Dai Peng');
  const baseActions = await actions();
  await page.locator('.pot-effects').waitFor({ state:'detached' });
  for (const key of ['kopi','teh']) {
    assert.equal(await prop(key).isDisabled(), true);
    const point = await center(prop(key));
    await page.touchscreen.tap(point.x, point.y);
    assert.equal(await page.locator('.pot-effects').count(), 0, 'A locked pot cannot start a tap pour');
  }
  await move('teh','cup',{overTarget: async () => {
    assert.equal(await page.locator('.pot-effects').count(), 0, 'A locked pot cannot start a drag pour');
  }});
  assert.deepEqual(await actions(), baseActions);
  assert.deepEqual(await rim(page, 'kopi'), black);
  assert.equal(await page.getByRole('button', {name: /^no milk$/i}).count(), 0);
  assert.equal(await prop('none').count(), 0, 'Only the two real milk tins belong at the counter');
  for (const key of ['condensed', 'evaporated', 'ice']) {
    assert.equal(await prop(key).evaluate(el => getComputedStyle(el).touchAction), 'none');
    const before = await actions();
    await move(key, 'outside');
    if (touch) await move(key, 'cup', { cancel: true });
    assert.deepEqual(await actions(), before, 'A missed or canceled ' + key + ' must leave the recipe alone');
  }
  for (const milk of ['condensed', 'evaporated']) {
    const before = (await actions()).length;
    await move(milk, 'cup', { overTarget: async () => {
      await page.locator('.pot-effects.over-cup .milk-swirl').waitFor();
      if (milk === 'condensed') await page.waitForFunction(() => window.stationActions.at(-1) === 'condensed');
    } });
    assert.deepEqual((await actions()).slice(before), [milk], 'One tin pour adds milk exactly once');
    const mixed = await rim(page, 'kopi-' + milk);
    assert.ok(mixed.brightness > black.brightness + 5, milk + ' should visibly lighten the coffee');
    await checkTins(true);
    if (milk === 'condensed') {
      await page.locator('#bin').tap();
      await checkTins(false);
      assert.equal(await prop('kopi').isEnabled(), true);
      assert.equal(await prop('teh').isEnabled(), true);
      assert.equal(await page.locator('.order-name').first().innerText(), waiting);
      assert.equal(await page.locator('#strikes').innerText(), '0/3 strikes');
      await prop('kopi').tap();
    }
  }
  const hot = await rim(page, 'kopi-evaporated');
  const vapour = cup.locator('.steam');
  assert.equal(await vapour.evaluate(el => getComputedStyle(el).animationName), 'steam');
  await move('ice', 'cup', { overTarget: async () => {
    await page.locator('.pot-effects[data-base=ice] .flying-ice').waitFor();
    await rim(page, 'kopi-evaporated');
  } });
  const iced = await rim(page, 'kopi-evaporated', true);
  assert.ok(iced.coolPixels > hot.coolPixels + 2, 'Floating ice must introduce cool pixels inside the cup');
  assert.equal(await vapour.evaluate(el => getComputedStyle(el).opacity), '0', 'Iced drinks should have no visible steam');
  await page.locator('#bin').tap();
  const empty = await rim(page, 'empty');
  assert.match(await page.locator('#recipe').innerText(), /cup is empty/i);

  // Check the original tap and keyboard controls as well as the new direct drags.
  await prop('teh').tap();
  await prop('condensed').tap();
  await rim(page, 'teh-condensed');
  await checkTins(true);
  const ticket = await page.locator('.order-name').first().innerText();
  const points = await page.locator('#points').innerText();
  const strikes = await page.locator('#strikes').innerText();
  assert.equal(ticket, 'Teh C Siew Dai Peng');
  assert.equal(strikes, '0/3 strikes');
  const priorActions = await actions();
  await page.locator('.pot-effects').waitFor({ state: 'detached' });
  // Trusted pointer input can land on a disabled control, especially on
  // touch browsers. Neither a tap nor a drag may start another milk pour.
  for (const tin of tins) {
    const point = await center(tin);
    await page.touchscreen.tap(point.x, point.y);
    assert.equal(await page.locator('.pot-effects').count(), 0);
  }
  await move('evaporated', 'cup', { overTarget: async () => {
    assert.equal(await page.locator('.pot-effects').count(), 0);
  } });
  assert.deepEqual(await actions(), priorActions, 'Locked tins cannot emit a pour action');
  await rim(page, 'teh-condensed');

  await page.locator('#bin').tap();
  await checkTins(false);
  assert.equal(await page.locator('.order-name').first().innerText(), ticket, 'Discarding milk keeps the current ticket');
  assert.equal(await page.locator('#points').innerText(), points);
  assert.equal(await page.locator('#strikes').innerText(), strikes, 'Binning a wrong cup costs no strike');
  await rim(page, 'empty');
  await prop('teh').tap();
  await prop('evaporated').press('Enter');
  await rim(page, 'teh-evaporated');
  await prop('ice').tap();
  await rim(page, 'teh-evaporated', true);
  const before = (await actions()).length;
  await prop('ice').press('Enter');
  assert.deepEqual((await actions()).slice(before), ['ice']);
  return empty;
}

async function addSpoon(page, touch) {
  const sugar = page.locator('[data-action=sugar]');
  await sugar.scrollIntoViewIfNeeded();
  const from = await center(sugar);
  const cup = await center(page.locator('#cup'));
  const spoon = page.locator('.sugar-spoon');
  const count = page.locator('#cup-count');
  const pours = () => page.evaluate(() => window.stationActions.filter(key => key === 'sugar').length);

  const before = await pours();
  await swipe(page, touch, from, { x: 8, y: from.y - 30 });
  if (touch) await swipe(page, touch, from, cup, { cancel: true });
  assert.equal(await pours(), before);
  assert.equal(await spoon.count(), 0);
  assert.equal(await page.locator('.sugar-grains').count(), 0, 'An invalid drop cannot spill sugar');
  assert.match(await count.innerText(), /^0 spoons$/);

  let initial;
  await swipe(page, touch, from, cup, {
    pickedUp: async () => {
      await spoon.waitFor();
      await spoon.locator('img').evaluate(image => image.decode());
      initial = await center(spoon);
    },
    overTarget: async () => {
      const moved = await center(spoon);
      assert.ok(Math.hypot(moved.x - initial.x, moved.y - initial.y) > 20, 'The spoon should follow the finger');
      assert.equal(await page.locator('.sugar-grains').count(), 0, 'Keep the grains on the spoon until the drop');
    },
  });
  await page.locator('.sugar-spoon.tipping').waitFor();
  const grains = page.locator('.sugar-grains i');
  assert.ok(await grains.count() > 1, 'The spoon should pour individual grains');
  assert.equal(await grains.first().evaluate(el => getComputedStyle(el).animationName), 'sugar-fall');
  assert.equal(await pours(), before + 1, 'One drop counts once');
  assert.match(await count.innerText(), /^1 spoon$/);
  await spoon.waitFor({ state: 'detached' });
  assert.equal(await grains.count(), 0);
}

async function checkPhone(engine, device) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext(devices[device]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    // This shared minute starts with Teh C Siew Dai Peng, so both engines must score the same recipe.
    await page.clock.setFixedTime(new Date('2026-12-10T12:17:00Z'));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('#start').waitFor();
    await checkTapTargets(page);
    await page.evaluate(() => {
      window.stationPointers = {};
      window.stationActions = [];
      document.addEventListener('station:action', event => window.stationActions.push(event.detail));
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
    assert.equal(await page.locator('.order-name').first().innerText(), 'Teh C Siew Dai Peng');
    await page.locator('[data-action=kopi]').tap();
    const sugar = page.locator('[data-action=sugar]');
    const cup = page.locator('#cup');
    for (const handle of [sugar, cup]) {
      assert.equal(await handle.evaluate(el => getComputedStyle(el).touchAction), 'none', 'Allow the station to own this drag');
    }
    const touch = engine === chromium ? await context.newCDPSession(page) : null;
    const emptyRim = await checkIngredients(page, touch);
    await addSpoon(page, touch);
    await cup.scrollIntoViewIfNeeded();
    const start = await center(cup);
    await swipe(page, touch, start, { x: start.x, y: start.y - 85 });
    assert.match(await page.locator('#recipe').innerText(), /cup is empty/i);
    assert.match(await page.locator('#cup-count').innerText(), /\b0 spoons\b/);
    assert.ok(parseInt(await page.locator('#points').innerText(), 10) > 0, 'The correctly built iced tea must score');
    assert.equal(await page.locator('#strikes').innerText(), '0/3 strikes');
    assert.match(await page.locator('.cup-reaction').innerText(), /^Shiok! \+\d+/);
    assert.equal(await page.locator('[data-action=kopi]').isEnabled(), true);
    assert.equal(await page.locator('[data-action=teh]').isEnabled(), true);
    assert.deepEqual(await rim(page, 'empty'), emptyRim, 'Serving clears the visible milk and floating ice');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sugar.scrollIntoViewIfNeeded();
    await swipe(page, touch, await center(sugar), await center(cup));
    assert.match(await page.locator('#cup-count').innerText(), /^1 spoon$/);
    assert.equal(await page.locator('.sugar-spoon, .sugar-grains').count(), 0, 'Reduced motion skips the pour animation');
    const pointers = await page.evaluate(() => window.stationPointers);
    assert.equal(pointers.kopi, 'touch');
    assert.equal(pointers.sugar, touch ? 'touch' : 'mouse');
    assert.equal(pointers.cup, pointers.sugar);
    assert.deepEqual(errors, []);
    console.log(device + ', ' + engine.name() + ' ' + browser.version() + ': 44px controls, touch taps, ' + pointers.cup + ' milk, ice, sugar and serve drags passed.');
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
