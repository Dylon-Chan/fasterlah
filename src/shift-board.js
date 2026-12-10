import {icon} from './icons.js'

export function installShiftBoard(openDialog) {
  const ticker = document.querySelector('#ticker-slot')
  ticker.innerHTML = `<button id="ticker-button" type="button" aria-label="Open Kopitiam Ticker"><span>${icon('radio')} Kopitiam Ticker</span><span id="ticker-latest"></span></button>`
  let snapshot
  function updateTickerDialog() {
    const list = document.querySelector('#ticker-history')
    if (!list || !snapshot) return
    list.replaceChildren()
    for (const event of snapshot.ticker) {
      const item = document.createElement('li')
      item.textContent = event.text
      list.append(item)
    }
    if (!list.children.length) {
      const item = document.createElement('li')
      item.textContent = 'Waiting for the first serve.'
      list.append(item)
    }
  }
  document.querySelector('#ticker-button').onclick = () => {
    openDialog('Kopitiam Ticker', '<ol id="ticker-history" aria-live="polite"></ol>')
    updateTickerDialog()
  }
  return state => {
    snapshot = state
    const room = 'Shift #' + state.shiftId + ' — ' + state.humans + (state.humans === 1 ? ' uncle' : ' uncles') + ' on shift'
    document.querySelectorAll('[data-room]').forEach(node=>{node.textContent=room})
    const list=document.querySelector('#live-rank')
    const rows=state.ranking.map((player,index)=>{
      const item=document.createElement('li')
      if (player.me) item.classList.add('me')
      const rank=document.createElement('span')
      const name=document.createElement('span')
      const count=document.createElement('strong')
      rank.textContent = index + 1
      name.textContent = player.nickname + (player.me ? ' (you)' : '')
      if (player.bot) {
        const label = document.createElement('small')
        label.textContent='BOT'
        name.append(' ',label)
      }
      count.textContent=player.score.toLocaleString()
      item.append(rank,name,count)
      return item
    })
    list.replaceChildren(...rows)
    document.querySelector('#ticker-latest').textContent=state.ticker[0]?.text || (state.connected ? 'Waiting for the first serve.' : 'Waiting for the stall broadcast.')
    updateTickerDialog()
  }
}
