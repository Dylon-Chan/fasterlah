import './styles.css'
import {createShift, emptyCup, orderName, patienceLeft} from './engine.js'
import {buildLayout} from './layout.js'
import {installFirstShift,installReactions,animateServe} from './first-shift.js'
import {demoPour,showCup,wireStation} from './station.js'
import {icon} from './icons.js'
import {installSound} from './sound.js'
import {installFooter} from './footer.js'
import {backend,getSupabaseClient,shiftIdAt} from './backend.js'
import {createLive,seededRandom} from './live.js'
import {installShiftBoard} from './shift-board.js'
import {installScoreboard} from './scoreboard.js'

document.querySelector('#app').innerHTML = buildLayout()
installSound()
installFooter()
const $ = selector => document.querySelector(selector)
const dialog = $('#dialog')
dialog.setAttribute('aria-labelledby','dialog-title')
const tickets = $('#customers')
const previewOrders = [
  {base:'kopi',milk:'none',sugar:1,iced:false},
  {base:'teh',milk:'evaporated',sugar:2,iced:true},
  {base:'kopi',milk:'condensed',sugar:2,iced:false},
]
const faces = ['👨🏻‍🦳','👩🏽','👨🏻‍💼','👵🏻','👩🏻‍💼','👨🏾']
const guide = '<table class="guide-table"><tbody><tr><th>Order</th><th>Use</th></tr><tr><td>Kopi / Teh</td><td>Coffee / tea</td></tr><tr><td>O / C</td><td>No milk / evaporated</td></tr><tr><td>No milk word</td><td>Condensed milk</td></tr><tr><td>Kosong / Siew Dai</td><td>0 / 1 spoon</td></tr><tr><td>Normal / Ga Dai</td><td>2 / 3 spoons</td></tr><tr><td>Peng</td><td>Add ice</td></tr></tbody></table>'
const directions = '<ol><li>Read the first customer’s order.</li><li>Drag a Kopi or Teh pot over the cup and pour. Tap a milk tin.</li><li>Drag the sugar jar’s spoon onto the cup once per spoon. Tap Ice for peng.</li><li>Swipe the cup up to serve. Use Bin to start the cup over.</li></ol>'
const hint = 'Drag a pot to pour. Swipe the cup up to serve.'
let game
let demoBeat = -1
let demoStart = Date.now()
let queueKey = ''
let noticeUntil = 0
function say(text) {
  $('#station-hint').textContent = text
  $('#announcement').textContent = text
  noticeUntil = Date.now() + 2900
}
function openDialog(title, content) {
  dialog.dataset.view = title === 'Shift over!' ? 'result' : ''
  $('#dialog-title').textContent = title
  $('#dialog-content').innerHTML = content
  if (!dialog.open) dialog.showModal()
}
function closeDialog() { dialog.close() }
$('#close').onclick = closeDialog
dialog.addEventListener('click', e => { if (e.target === dialog && !e.target.closest('#dialog-content')) {
  const box = dialog.getBoundingClientRect()
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeDialog()
} })
document.addEventListener('click', event => {
  const target = event.target.closest('[data-modal]')
  if (!target) return
  if (target.dataset.modal === 'help') openDialog('How to play', directions + '<div class="dialog-actions"><button class="secondary" data-modal="guide">Drink guide</button></div>')
  if (target.dataset.modal === 'guide') openDialog('Drink guide',guide)
})

function renderQueue(customers, now, demo) {
  const key = (demo ? 'demo' : 'shift') + customers.map(c=>c.id).join('-')
  if (key !== queueKey) {
    queueKey = key
    tickets.innerHTML = customers.map((customer,i)=>`<li><span class="portrait" aria-hidden="true">${faces[(customer.id-1)%faces.length]}</span><div><span class="ticket-label">${i ? 'WAITING' : 'UP FIRST'}</span><p class="order-name">${orderName(customer.order)}</p><div class="patience"><i></i></div></div></li>`).join('')
  }
  Array.from(tickets.querySelectorAll('.patience i')).forEach((bar,i)=>{
    const remaining = demo ? .72 + i*.08 : patienceLeft(customers[i],now)
    bar.style.transform = 'scaleX(' + remaining + ')'
    bar.style.background = remaining < .28 ? '#bb492c' : ''
  })
}
function demo(now) {
  const beat = Math.floor((now-demoStart)/900) % 6
  if (demoBeat === beat) return
  demoBeat = beat
  const cup = emptyCup()
  if (beat !== 5) {
    cup.base = 'kopi'
    if (beat === 0 && $('#cup img').naturalWidth) demoPour('kopi')
    if (beat >= 1) cup.milk = 'none'
    if (beat >= 2) cup.sugar = 1
  }
  showCup(cup,true)
  renderQueue(previewOrders.slice(0,1).map((order,i)=>({id:i+1,order})),now,true)
}
function update(now) {
  $('#time').textContent = Math.max(0,Math.ceil((game.endsAt-now)/1000)) + 's'
  $('#points').textContent = game.score.toLocaleString() + ' pts'
  $('#strikes').textContent = game.strikes + '/3 strikes'
  renderQueue(game.queue,now,false)
  showCup(game.cup)
}
function endShift() {
  live.finish()
  cancelDrag()
  const finished = game
  game = null
  document.body.classList.remove('playing')
  $('#hero').hidden = false
  $('#shift-bar').hidden = true
  demoBeat = -1
  demoStart = Date.now()
  demo(demoStart)
  openDialog('Shift over!',`<div class="score-number">${finished.score.toLocaleString()}</div><span class="score-label">Final score</span><div class="results-grid"><div><b>${finished.drinksServed}</b>Drinks served</div><div><b>×${finished.bestCombo}</b>Best combo</div></div><div class="dialog-actions"><button id="again" class="primary">Play again ${icon('arrow')}</button><button id="share" class="secondary">Share score</button></div><p id="share-status" role="status"></p>`)
  $('#again').onclick = start
  $('#share').onclick = async () => {
    const url = location.origin + location.pathname
    const message = 'I scored ' + finished.score + ' at FasterLah! Can you beat my shift?'
    try {
      if (navigator.share) { await navigator.share({title:'FasterLah!',text:message,url}); return }
    } catch (error) { if (error.name === 'AbortError') return }
    try { await navigator.clipboard.writeText(url); $('#share-status').textContent = 'Game link copied.' }
    catch { const input = document.createElement('input'); input.value = url; input.readOnly = true; $('#share-status').replaceChildren(input); input.select() }
  }
  document.dispatchEvent(new CustomEvent('shift:end',{detail:finished}))
}
function events(list) {
  for (const event of list) {
    if (event.type === 'correct' || event.type === 'wrong') live.serve(event,game)
    say(event.type === 'correct' ? event.line + ' +' + event.points + ' · ×' + event.combo + ' combo' : event.line)
    if (['wrong','correct','timeout'].includes(event.type)) document.dispatchEvent(new CustomEvent('shift:serve',{detail:{event,game}}))
    if (event.type === 'over') endShift()
  }
}
function start() {
  cancelDrag()
  if (dialog.open) closeDialog()
  const now = Date.now()
  const shiftId = shiftIdAt(now)
  game = createShift({now,random:seededRandom(shiftId)})
  live.start(shiftId,now)
  queueKey = ''
  document.body.classList.add('playing')
  $('#hero').hidden = true
  $('#shift-bar').hidden = false
  say('First order up! ' + orderName(game.queue[0].order))
  update(now)
  window.scrollTo(0,0)
  document.dispatchEvent(new CustomEvent('shift:start',{detail:game}))
}
function takeAction(key) {
  if (!game) { say('Start a shift to take the counter.'); return }
  const now = Date.now()
  if (key === 'serve') {
    const result = game.serve(now)
    if (result.some(event=>event.type === 'correct' || event.type === 'wrong')) animateServe($('#cup img'),$('#customers li'))
    events(result)
  }
  else {
    events(game.tick(now))
    if (!game) return
    if (key === 'kopi' || key === 'teh') {game.pour(key)}
    else if (['condensed','evaporated','none'].includes(key)) game.setMilk(key)
    else if (key === 'sugar') game.addSugar()
    else if (key === 'ice') game.ice()
    else if (key === 'bin') { game.bin(); say('Fresh cup, try again!') }
    document.dispatchEvent(new CustomEvent('station:action',{detail:key}))
  }
  if (game) update(now)
}
const cancelDrag = wireStation({action:takeAction,isPlaying:()=>Boolean(game),help:say})
const live = createLive({backend,getClient:getSupabaseClient,onState:installShiftBoard(openDialog)})
void live.connect()
window.addEventListener('pagehide', event => { if (!event.persisted) live.destroy() })
installScoreboard({openDialog,backend})
installFirstShift()
installReactions()
void backend.init().catch(()=>{})
$('#start').onclick = start
demo(Date.now())
Promise.all([$('#cup img'), $('[data-action=kopi] img')].map(img => img.decode())).then(() => {
  if (!game) { demoStart = Date.now(); demoBeat = -1; demo(demoStart) }
}).catch(()=>{})
setInterval(()=>{
  const now = Date.now()
  if (game) {events(game.tick(now));if (game) update(now)}
  else demo(now)
  if (noticeUntil && now > noticeUntil) {$('#station-hint').textContent=hint;noticeUntil=0}
},150)
