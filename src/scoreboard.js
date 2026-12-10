import {icon} from './icons.js'

export function installScoreboard({openDialog, backend}) {
  const side = document.querySelector('.side')
  const player = document.createElement('section')
  player.className = 'player-card'
  player.innerHTML = `<div><span class="eyebrow">YOUR NICKNAME</span><button class="nickname" id="edit-nickname" aria-label="Edit your nickname"><span></span><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4ZM13 7l4 4"/></svg></button><form hidden><label class="sr" for="nickname-input">Your nickname</label><input id="nickname-input" maxlength="32" required autocomplete="off" spellcheck="false"><button class="secondary" type="submit">Save</button></form><small class="profile-status" role="status"></small></div>`
  side.append(player)
  const edit = player.querySelector('.nickname')
  const form = player.querySelector('form')
  const input = form.querySelector('input')
  const status = player.querySelector('.profile-status')
  let opening = 0
  function writeName() {
    const name = backend.profile().nickname
    edit.querySelector('span').textContent = name
  }
  edit.onclick = () => {
    input.value = backend.profile().nickname
    edit.hidden = true
    form.hidden = false
    input.focus()
    input.select()
  }
  function endEdit() { form.hidden = true; edit.hidden = false; edit.focus() }
  form.addEventListener('keydown',event=>{if (event.key === 'Escape') endEdit()})
  form.onsubmit = async event => {
    event.preventDefault()
    const name = input.value.trim()
    if (!name) { input.setCustomValidity('Enter a nickname.'); input.reportValidity(); return }
    endEdit()
    try {
      const synced = await backend.setNickname(name)
      writeName()
      status.textContent = synced ? '' : 'Nickname saved on this device.'
    }
    catch {status.textContent='Couldn’t save the nickname. Try again.'}
  }
  input.oninput = () => input.setCustomValidity('')
  writeName()
  backend.subscribe(writeName)
  async function leaderboard(period = 'weekly') {
    const request = ++opening
    const content = `<div class="board-tabs" aria-label="Leaderboard period"><button class="secondary" aria-pressed="${period === 'weekly'}" data-period="weekly">This Week</button><button class="secondary" aria-pressed="${period === 'all'}" data-period="all">All Time</button></div><div id="board-rows" aria-live="polite">Loading scores…</div>`
    openDialog('Leaderboard',content)
    document.querySelectorAll('[data-period]').forEach(button=>{button.onclick = () => leaderboard(button.dataset.period)})
    const list = document.querySelector('#board-rows')
    try {
      const rows = await backend.leaderboard(period === 'weekly' ? 'week' : 'all')
      if (request !== opening || !list.isConnected) return
      list.replaceChildren()
      if (!rows.length) { list.textContent = 'No scores yet. Finish a shift to post the first one.'; return }
      const ranking = document.createElement('ol')
      ranking.className = 'ranking'
      rows.forEach((row,index) => {
        const line = document.createElement('li')
        const rank = document.createElement('span')
        const name = document.createElement('span')
        const score = document.createElement('strong')
        rank.textContent = String(index+1).padStart(2,'0')
        name.textContent = row.nickname
        score.textContent = row.score.toLocaleString()
        if (row.user_id === backend.profile().id) { line.className='me'; name.append(' (you)') }
        line.append(rank,name,score)
        ranking.append(line)
      })
      list.append(ranking)
    } catch {
      if (request !== opening || !list.isConnected) return
      list.textContent = 'Scores are unavailable. '
      const retry = document.createElement('button')
      retry.className='secondary'
      retry.textContent='Retry'
      retry.onclick=()=>leaderboard(period)
      list.append(retry)
    }
  }
  const trigger = document.querySelector('[data-modal=records]')
  trigger.removeAttribute('data-modal')
  trigger.innerHTML = icon('trophy') + '<span>Leaderboard</span>'
  trigger.onclick = () => leaderboard()
  let ticket
  document.addEventListener('shift:start',() => { ticket = backend.startRun() })
  document.addEventListener('shift:end',async ({detail:game}) => {
    const result = document.createElement('p')
    result.className='save-status'
    result.setAttribute('role','status')
    result.textContent = 'Saving score…'
    document.querySelector('#dialog-content').append(result)
    const scoresButton = document.createElement('button')
    scoresButton.className='text-button'
    scoresButton.textContent='Leaderboard'
    scoresButton.onclick=()=>leaderboard()
    result.after(scoresButton)
    try { result.textContent = await backend.saveRun(ticket,game) ? 'Score saved.' : 'Score saved on this device. Waiting to sync.' }
    catch {result.textContent='Couldn’t sync this score.'}
  })
}
