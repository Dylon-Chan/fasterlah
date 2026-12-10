import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

process.env.NEXT_PUBLIC_SUPABASE_URL = ''
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ''
const app = await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'})
let browser
try {
  await app.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(5000)
  await page.clock.setFixedTime(new Date('2026-12-10T12:17:00Z'))
  await page.addInitScript(() => {
    window.feedback = {pours:0, notes:0, pulses:[]}
    for (const [prototype, counter] of [[AudioBufferSourceNode.prototype, 'pours'], [OscillatorNode.prototype, 'notes']]) {
      const start = prototype.start
      prototype.start = function (...args) {
        window.feedback[counter]++
        return start.apply(this,args)
      }
    }
    Object.defineProperty(navigator, 'vibrate', {value:pattern => { window.feedback.pulses.push(pattern); return true }})
  })
  await page.goto(app.resolvedUrls.local[0])
  const toggle = page.getByRole('button',{name:'Sound effects'})
  const prop = name => page.locator('[data-action="' + name + '"]')
  const state = () => page.evaluate(() => window.feedback)
  const size = await toggle.boundingBox()
  assert.ok(size.width >= 44 && size.height >= 44)
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await state(), {pours:0, notes:0, pulses:[]})
  await page.getByRole('button',{name:'Start Shift'}).tap()
  const text = await page.locator('#customers .order-name').first().innerText()
  await prop(/^kopi/i.test(text) ? 'kopi' : 'teh').tap()
  assert.equal((await state()).pours, 1)
  assert.equal(text, 'Teh C Siew Dai Peng')
  await prop('evaporated').tap()
  assert.equal((await state()).pours, 2)
  const blockedTin = await prop('condensed').boundingBox()
  await page.touchscreen.tap(blockedTin.x + blockedTin.width/2, blockedTin.y + blockedTin.height/2)
  assert.equal((await state()).pours, 2, 'A locked tin makes no pour sound')
  const spoons = /kosong/i.test(text) ? 0 : /siew dai/i.test(text) ? 1 : /ga dai/i.test(text) ? 3 : 2
  for (let i=0; i<spoons; i++) await prop('sugar').press('Enter')
  if (/peng/i.test(text)) await prop('ice').tap()
  const beforeCash = (await state()).notes
  await page.locator('#cup').press('Enter')
  assert.equal((await state()).notes, beforeCash + 3)
  assert.equal((await state()).pulses.length, 1)

  await toggle.tap()
  const beforeMute = await state()
  await prop('kopi').tap()
  await prop('sugar').press('Enter')
  assert.deepEqual(await state(), beforeMute)
  await page.reload()
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  await page.getByRole('button',{name:'Start Shift'}).tap()
  await prop('teh').tap()
  assert.deepEqual(await state(), {pours:0, notes:0, pulses:[]})
  await toggle.tap()
  const lockedPot = await prop('kopi').boundingBox()
  await page.touchscreen.tap(lockedPot.x + lockedPot.width/2, lockedPot.y + lockedPot.height/2)
  assert.equal((await state()).pours, 0, 'Touching a locked pot stays silent after unmuting')
  await page.locator('#bin').tap()
  await prop('kopi').tap()
  assert.equal((await state()).pours, 1)
  console.log('Web Audio pour, clink, cash, mute persistence and serve vibration passed')
} finally {
  await browser?.close()
  await app.close()
}
