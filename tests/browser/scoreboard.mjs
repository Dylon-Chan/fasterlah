import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844}})
  // Mount the score screen alone so the same UI can be tested with empty or populated boards.
  await page.route('**/scoreboard-fixture',route=>route.fulfill({
    contentType:'text/html',
    body:'<main class="side"></main><button data-open-scoreboard>Leaderboard</button><dialog><h2></h2><div id="dialog-content"></div></dialog>'
  }))
  await page.goto(server.resolvedUrls.local[0]+'scoreboard-fixture')
  await page.evaluate(async () => {
    const {installScoreboard} = await import('/src/scoreboard.js')
    const profile = {id:'me',nickname:'Auntie Mei #17'}
    const backend = {
      profile:()=>profile, subscribe:()=>{},
      setNickname:async name=>{profile.nickname=name; return true},
      leaderboard:async period=>period==='week' ? [] : [{user_id:'me',nickname:profile.nickname,score:777}]
    }
    installScoreboard({backend,openDialog:(title,body)=>{
      document.querySelector('h2').textContent=title
      document.querySelector('#dialog-content').innerHTML=body
      const dialog=document.querySelector('dialog')
      if (!dialog.open) dialog.showModal()
    }})
  })
  await page.getByRole('button',{name:'Edit your nickname'}).click()
  await page.getByLabel('Your nickname',{exact:true}).fill('Uncle <Boon>')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  assert.equal(await page.locator('.nickname span').innerText(),'Uncle <Boon>')
  await page.getByRole('button',{name:'Leaderboard',exact:true}).click()
  await page.getByText('No scores yet.',{exact:false}).waitFor()
  await page.getByRole('button',{name:'All Time'}).click()
  await page.getByText('Uncle <Boon> (you)',{exact:true}).waitFor()
  assert.equal(await page.locator('.ranking .me strong').innerText(),'777')
  console.log('Phone nickname editor, weekly empty state, all-time rankings and player highlight passed.')
} finally {
  await browser?.close()
  await server.close()
}
