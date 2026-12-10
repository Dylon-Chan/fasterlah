import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fasterlah-test.invalid'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_test'
const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844}})
  const userId = 'f82f81c4-6611-4425-b9ec-253ea2321668'
  let signups = 0
  let profile
  const runs = []
  await page.route('https://fasterlah-test.invalid/**',async route => {
    const request=route.request()
    const url=new URL(request.url())
    let result
    if (url.pathname === '/auth/v1/signup') {
      signups++
      const user={id:userId,aud:'authenticated',role:'authenticated',is_anonymous:true,user_metadata:request.postDataJSON().data}
      const expires_at=Math.floor(Date.now()/1000)+3600
      const access_token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:userId,exp:expires_at,role:'authenticated'})).toString('base64url'),'test-signature'].join('.')
      result={access_token,refresh_token:'refresh-test',token_type:'bearer',expires_in:3600,expires_at,user}
    } else if (url.pathname === '/rest/v1/profiles') {
      if (request.method()==='POST') { profile=request.postDataJSON(); result=null }
      else result=profile ? [profile] : []
    } else if (url.pathname === '/rest/v1/runs' && request.method()==='POST') {
      const row=request.postDataJSON()
      if (!runs.some(item=>item.run_key===row.run_key)) runs.push(row)
      result=null
    } else if (url.pathname.endsWith('_leaderboard')) {
      assert.equal(url.searchParams.get('limit'),'20')
      result=runs.map(run=>({...run,nickname:profile.nickname}))
    } else throw new Error('Unexpected Supabase request ' + request.method()+' '+url.pathname)
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)})
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(()=>Boolean(JSON.parse(localStorage.getItem('fasterlah.player.v1'))?.id))
  await page.getByRole('button',{name:'Edit your nickname'}).click()
  await page.getByLabel('Your nickname',{exact:true}).fill('Auntie Test #22')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await page.getByRole('button',{name:'Start Shift'}).click()
  for (let i=0;i<3;i++) await page.locator('#cup').press('Enter')
  await page.getByText('Score saved.',{exact:true}).waitFor()
  assert.equal(runs.length,1)
  assert.equal(runs[0].user_id,userId)
  assert.equal(profile.nickname,'Auntie Test #22')
  await page.locator('dialog').getByRole('button',{name:'Leaderboard'}).click()
  await page.getByText('Auntie Test #22 (you)',{exact:true}).waitFor()
  await page.getByRole('button',{name:'All Time'}).click()
  await page.getByText('Auntie Test #22 (you)',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Auntie Test #22',{exact:true}).waitFor()
  assert.equal(signups,1)
  console.log('Supabase client flow passed against a test API: anonymous signup, nickname, run write, both boards and session reuse.')
} finally {
  await browser?.close()
  await server.close()
}
