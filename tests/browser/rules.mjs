import assert from 'node:assert/strict'
import {chromium, webkit} from 'playwright'
import {createServer} from 'vite'

process.env.NEXT_PUBLIC_SUPABASE_URL = ''
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ''
const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()

async function verify(engine) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true})
    await page.goto(server.resolvedUrls.local[0] + '#rules')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('heading',{name:'How to play'}).waitFor()
    assert.match(await dialog.innerText(), /100 \+ speed bonus/)
    assert.match(await dialog.innerText(), /up to ×5/)
    await dialog.getByRole('link',{name:'Drink guide'}).tap()
    await dialog.getByRole('heading',{name:'Drink guide'}).waitFor()
    assert.ok(page.url().endsWith('#drinks'))
    await page.reload()
    await dialog.getByText('O · Skip both milk tins').waitFor()
    await dialog.getByText('C · Pour evaporated milk').waitFor()
    await dialog.getByText('No letter · Pour condensed milk').waitFor()
    assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth), 'guide fits a narrow phone')
    await dialog.getByRole('button',{name:'Close dialog'}).tap()
    await page.waitForFunction(()=>!location.hash)
    await page.getByRole('button',{name:'How to play'}).tap()
    await dialog.getByRole('heading',{name:'How to play'}).waitFor()
    assert.ok(page.url().endsWith('#rules'))
    await dialog.getByRole('button',{name:'Close dialog'}).tap()
    await page.getByRole('button',{name:'Start Shift'}).press('Enter')
    for(let i=0;i<3;i++) await page.locator('#cup').press('Enter')
    await dialog.getByRole('heading',{name:'Shift over!'}).waitFor()
    assert.match(await page.locator('#shift-ending').textContent(),/^3 strikes\. Aiyo, I ordered (teh|kopi) leh!$/)
    assert.match(await page.locator('.results-grid').innerText(),/0\s*Best streak/)
    console.log(engine.name()+' verified shareable guides, readable milk choices and third-strike correction.')
  } finally { await browser.close() }
}
try {
  for(const engine of [chromium,webkit]) await verify(engine)
} finally { await server.close() }
