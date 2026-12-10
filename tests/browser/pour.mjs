import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

process.env.NEXT_PUBLIC_SUPABASE_URL = ''
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ''
const app = await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'})
let browser

async function center(locator) {
  const box = await locator.boundingBox()
  assert.ok(box && box.width && box.height, 'The prop should be visible')
  return {x:box.x+box.width/2, y:box.y+box.height/2}
}

try {
  await app.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(5000)
  await page.goto(app.resolvedUrls.local[0])
  const start = page.getByRole('button',{name:'Start Shift'})
  await start.tap()
  const cup = page.locator('#cup')
  await cup.scrollIntoViewIfNeeded()
  const drop = await center(cup)
  const pot = key => page.locator('[data-action="' + key + '"]')
  const bin = () => page.locator('#bin').tap()
  const input = await page.context().newCDPSession(page)
  const touch = (type, point) => input.send('Input.dispatchTouchEvent', {type,touchPoints:point ? [point] : []})
  const scroll = await page.evaluate(() => scrollY)
  const picked = () => page.evaluate(() => window.pickedPots)
  await page.evaluate(() => {
    window.pickedPots = []
    document.addEventListener('station:action', ({detail}) => {
      if (detail === 'kopi' || detail === 'teh') window.pickedPots.push(detail)
    })
  })

  // Move away from both targets and let go. It must not fall through to a tap.
  const kopi = await center(pot('kopi'))
  await touch('touchStart', kopi)
  await touch('touchMove', {x:kopi.x,y:Math.max(4,kopi.y-70)})
  await touch('touchEnd')
  assert.deepEqual(await picked(), [])

  // Touch cancellation while over the cup stops the pending pour.
  await touch('touchStart', kopi)
  await touch('touchMove', drop)
  await page.locator('.pot-effects.over-cup').waitFor()
  await touch('touchCancel')
  await page.locator('.pot-effects').waitFor({state:'detached'})
  assert.deepEqual(await picked(), [])

  await touch('touchStart', kopi)
  await touch('touchMove', drop)
  await touch('touchEnd')
  await page.waitForFunction(() => window.pickedPots.length === 1)
  assert.deepEqual(await picked(), ['kopi'])
  assert.match(await page.locator('#recipe').innerText(), /kopi/i)
  await bin()

  // Dwell until the recipe changes; releasing must not add a second pour.
  await touch('touchStart', await center(pot('teh')))
  await touch('touchMove', drop)
  await page.locator('.pot-effects[data-base="teh"].over-cup .pot-stream').waitFor()
  await page.locator('.pot-effects .pour-liquid').waitFor()
  await page.waitForFunction(() => window.pickedPots.length === 2)
  await touch('touchEnd')
  assert.match(await page.locator('#recipe').innerText(), /teh/i)
  assert.deepEqual(await picked(), ['kopi','teh'])
  assert.equal(await page.evaluate(() => scrollY), scroll)
  await bin()

  await pot('kopi').tap()
  await page.locator('.pot-effects[data-base="kopi"].over-cup').waitFor()
  assert.equal(await pot('kopi').isDisabled(), true)
  assert.equal(await pot('teh').isDisabled(), true)
  // A disabled pot cannot take keyboard focus. The next cup can still
  // be prepared entirely with the keyboard.
  await page.locator('#bin').focus()
  await pot('teh').evaluate(button => button.focus())
  assert.equal(await page.evaluate(() => document.activeElement.id), 'bin')
  assert.deepEqual(await picked(), ['kopi','teh','kopi'])
  await page.keyboard.press('Enter')
  assert.equal(await pot('teh').isEnabled(), true)
  await pot('teh').press('Enter')
  assert.deepEqual(await picked(), ['kopi','teh','kopi','teh'])
  await cup.press('Enter')
  assert.equal(await page.locator('.pot-effects').count(), 0, 'Serving clears the finished cup animation')
  console.log('Mobile pot drag, drop, dwell, cancellation, tap and keyboard pours passed')
} finally {
  await browser?.close()
  await app.close()
}
