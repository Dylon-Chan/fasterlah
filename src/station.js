const actions = ['kopi','teh','condensed','evaporated','none','sugar','ice']

export function showCup(cup, demo = false) {
  const element = document.querySelector('#cup')
  element.classList.toggle('hot', Boolean(cup.base && !cup.iced))
  const file = cup.base ? 'cup-full' : 'cup-empty'
  const path = '/art/' + file + '.webp'
  const art = element.querySelector('img')
  if (art.getAttribute('src') !== path) art.src = path
  document.querySelector('#cup-count').textContent = cup.sugar + (cup.sugar === 1 ? ' spoon' : ' spoons')
  const ingredients = [cup.base, cup.milk === 'none' ? 'no milk' : cup.milk, cup.iced ? 'iced' : null].filter(Boolean)
  document.querySelector('#recipe').textContent = cup.base || cup.sugar || cup.iced || cup.milk !== 'condensed' ? ingredients.join(' · ') : 'Cup is empty'
  for (const button of document.querySelectorAll('[data-action]')) {
    const action = button.dataset.action
    const selected = [cup.base,cup.milk,cup.iced ? 'ice' : null].includes(action)
    button.classList.toggle('active', selected)
    if (['sugar', 'ice'].includes(action) === false) button.setAttribute('aria-pressed', String(selected))
  }
  element.setAttribute('aria-label', demo ? 'Demo cup' : 'Serve cup. Swipe up or press Enter.')
}

export function animatePour() {
  const target = document.querySelector('.cup-wrap')
  target.classList.remove('pouring')
  void target.offsetWidth
  target.classList.add('pouring')
}

export function wireStation({action, isPlaying, help}) {
  let drag
  const cup = document.querySelector('#cup')
  const sugar = document.querySelector('[data-action=sugar]')
  function cancel() {
    if (!drag) return
    const {target,id,ghost} = drag
    drag = null
    ghost?.remove()
    cup.style.transform = ''
    cup.classList.remove('drag-over')
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id)
  }
  function begin(event, type) {
    if (!event.isPrimary || event.button !== 0 || !isPlaying()) return
    cancel()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    drag = {type, target, id:event.pointerId, startX:event.clientX, startY:event.clientY}
    if (type === 'sugar') {
      const ghost = document.createElement('span')
      ghost.className = 'gesture-ghost'
      ghost.textContent = '🥄'
      ghost.setAttribute('aria-hidden','true')
      document.body.append(ghost)
      drag.ghost = ghost
      move(event)
    }
  }
  function insideCup(x,y) {
    const r = cup.getBoundingClientRect()
    return x >= r.left-8 && x <= r.right+8 && y >= r.top-12 && y <= r.bottom+8
  }
  function move(event) {
    if (event.pointerId !== drag?.id) return
    if (drag.ghost) {
      drag.ghost.style.left = event.clientX + 'px'
      drag.ghost.style.top = event.clientY + 'px'
      cup.classList.toggle('drag-over', insideCup(event.clientX,event.clientY))
    } else {
      const dy = Math.min(0,Math.max(-70,event.clientY - drag.startY))
      cup.style.transform = 'translateY(' + dy + 'px) rotate(' + dy/16 + 'deg)'
    }
  }
  function finish(event) {
    if (event.pointerId !== drag?.id) return
    const {type,startY,startX} = drag
    const dy = event.clientY - startY
    const dropped = type === 'sugar' && insideCup(event.clientX,event.clientY)
    const served = type === 'cup' && dy < -28 && -dy > Math.abs(event.clientX-startX)*.45
    cancel()
    if (dropped) action('sugar')
    if (served) action('serve')
    if (!dropped && !served) help(type === 'cup' ? 'Swipe the cup up to serve.' : 'Drop the spoon onto the cup.')
  }
  for (const [target,type] of [[cup,'cup'],[sugar,'sugar']]) {
    target.addEventListener('pointerdown', e => begin(e,type))
    target.addEventListener('pointermove',move)
    target.addEventListener('pointerup',finish)
    target.addEventListener('pointercancel',cancel)
    target.addEventListener('lostpointercapture',cancel)
    target.addEventListener('click', e => {
      if (e.detail === 0) action(type === 'cup' ? 'serve' : 'sugar')
      else if (!isPlaying()) help('Start a shift to take the counter.')
    })
  }
  document.querySelectorAll('[data-action]').forEach(button => {
    const key = button.dataset.action
    if (key !== 'sugar' && actions.includes(key)) button.onclick = () => action(key)
  })
  document.querySelector('#bin').onclick = () => action('bin')
  return cancel
}
