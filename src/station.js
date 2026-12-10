import './pour.css'

const pots = ['kopi', 'teh']
const actions = ['condensed', 'evaporated', 'none', 'ice']
let activePour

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

function clearPour() {
  if (!activePour) return
  clearTimeout(activePour.returnTimer)
  clearTimeout(activePour.endTimer)
  activePour.source.classList.remove('pot-lifted')
  activePour.layer.remove()
  activePour = null
}

// Bounds of the painted sprite, excluding the space around an object-fit: contain image.
function paintedBounds(img) {
  const rect = img.getBoundingClientRect()
  const ratio = img.naturalWidth / img.naturalHeight || 1
  const width = Math.min(rect.width, rect.height * ratio)
  const height = width / ratio
  return { x: rect.x + (rect.width - width) / 2, y: rect.y + (rect.height - height) / 2, width, height }
}

function liftPot(key) {
  clearPour()
  const source = document.querySelector('[data-action="' + key + '"]')
  const cupArt = document.querySelector('#cup img')
  if (!source || !cupArt) return
  const original = source.querySelector('img')
  const pot = paintedBounds(original)
  const cup = paintedBounds(cupArt)
  if (!pot.width || !cup.width) return
  const layer = document.createElement('div')
  layer.className = 'pot-effects'
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.base = key
  source.closest('.station').append(layer)
  const origin = layer.getBoundingClientRect()
  function piece(tag, className, x, y, width, height) {
    const node = document.createElement(tag)
    node.className = className
    Object.assign(node.style, { left:(x-origin.left)+'px', top:(y-origin.top)+'px', width:width+'px', height:height+'px' })
    layer.append(node)
    return node
  }
  const spout = key === 'kopi' ? {x:.06, y:.22} : {x:.08, y:.35}
  const rimX = cup.x + cup.width * .47
  const rimY = cup.y + cup.height * .18
  const streamX = rimX - cup.width * .09
  const streamY = rimY - Math.min(48, Math.max(24, pot.height * .48))
  const cover = piece('img', 'pour-cup-cover', cup.x, cup.y, cup.width, cup.height)
  cover.src = '/art/cup-empty.webp'
  cover.alt = ''
  piece('i', 'pour-liquid', rimX - cup.width * .23, rimY - cup.height * .09, cup.width * .46, cup.height * .17)
  const stream = piece('i', 'pot-stream', streamX, streamY, Math.max(3, pot.width * .048), Math.hypot(rimX-streamX, rimY-streamY))
  stream.style.rotate = -Math.atan2(rimX-streamX, rimY-streamY) + 'rad'
  const steam = piece('span', 'pour-vapour', rimX - 10, rimY - 19, 24, 18)
  steam.textContent = '∿ ∿'
  const sprite = piece('img', 'pour-pot', pot.x, pot.y, pot.width, pot.height)
  sprite.src = original.currentSrc || original.src
  sprite.alt = ''
  sprite.style.transformOrigin = (spout.x*100) + '% ' + (spout.y*100) + '%'
  source.classList.add('pot-lifted')
  activePour = {source, layer, sprite, dx:streamX - (pot.x+pot.width*spout.x), dy:streamY - (pot.y+pot.height*spout.y)}
  return activePour
}

function followHand(pour, dx, dy) {
  clearTimeout(pour.returnTimer)
  clearTimeout(pour.endTimer)
  pour.layer.classList.remove('over-cup')
  pour.sprite.style.transition = 'none'
  pour.sprite.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(-8deg)'
}

function tipPot(pour, travel) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const approach = reduced ? 0 : travel
  pour.sprite.getBoundingClientRect()
  pour.layer.style.setProperty('--approach', approach + 'ms')
  pour.sprite.style.transition = 'transform ' + approach + 'ms ease-out'
  pour.sprite.style.transform = 'translate(' + pour.dx + 'px,' + pour.dy + 'px) rotate(-48deg)'
  pour.layer.classList.add('over-cup')
  pour.returnTimer = setTimeout(() => {
    pour.layer.classList.remove('over-cup')
    pour.sprite.style.transition = 'transform ' + (reduced ? 0 : 160) + 'ms ease-out'
    pour.sprite.style.transform = ''
    pour.endTimer = setTimeout(() => { if (activePour === pour) clearPour() }, reduced ? 0 : 180)
  }, approach + 550)
}

export function demoPour(key = 'kopi') {
  const pour = liftPot(key)
  if (pour) tipPot(pour, 170)
}

// The old attract loop can still trigger a pour while the new layout is installed.
export function animatePour() {
  if (!document.body.classList.contains('playing')) demoPour()
}

export function wireStation({action, isPlaying, help}) {
  let drag
  let potDrag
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
    if (type === 'cup') abandonPot()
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
  function releasePot() {
    if (!potDrag) return
    const {target, id, dwell} = potDrag
    potDrag = null
    clearTimeout(dwell)
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id)
  }
  function abandonPot() {
    releasePot()
    clearPour()
  }
  function commitPot(gesture) {
    if (gesture.committed || !isPlaying()) return
    gesture.committed = true
    action(gesture.key)
  }
  function movePot(event) {
    const gesture = potDrag
    if (!gesture || event.pointerId !== gesture.id || gesture.committed) return
    const dx = event.clientX - gesture.x
    const dy = event.clientY - gesture.y
    if (!gesture.pour && Math.hypot(dx, dy) < 6) return
    gesture.pour ??= liftPot(gesture.key)
    if (!gesture.pour) return
    const inside = insideCup(event.clientX, event.clientY)
    if (inside && !gesture.inside) {
      tipPot(gesture.pour, 90)
      gesture.dwell = setTimeout(() => commitPot(gesture), 440)
    } else if (!inside) {
      clearTimeout(gesture.dwell)
      followHand(gesture.pour, dx, dy)
    }
    gesture.inside = inside
  }
  for (const key of pots) {
    const target = document.querySelector('[data-action="' + key + '"]')
    target.onpointerdown = event => {
      if (!isPlaying() || !event.isPrimary || event.button !== 0) return
      abandonPot()
      cancel()
      target.setPointerCapture(event.pointerId)
      potDrag = {target, key, id:event.pointerId, x:event.clientX, y:event.clientY}
    }
    target.onpointermove = movePot
    target.onpointerup = event => {
      const gesture = potDrag
      if (!gesture || event.pointerId !== gesture.id) return
      movePot(event)
      if (!gesture.committed) {
        if (!gesture.pour) {
          demoPour(key)
          commitPot(gesture)
        } else if (gesture.inside) {
          commitPot(gesture)
        } else {
          clearPour()
          help('Hold the pot over the cup to pour.')
        }
      }
      releasePot()
    }
    target.onpointercancel = target.onlostpointercapture = event => {
      if (potDrag?.id === event.pointerId) abandonPot()
    }
    target.onclick = event => {
      if (!isPlaying()) { help('Start a shift to take the counter.'); return }
      if (event.detail === 0) { demoPour(key); action(key) }
    }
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
      if (e.detail === 0) {
        if (type === 'cup') abandonPot()
        action(type === 'cup' ? 'serve' : 'sugar')
      }
      else if (!isPlaying()) help('Start a shift to take the counter.')
    })
  }
  document.querySelectorAll('[data-action]').forEach(button => {
    const key = button.dataset.action
    if (key !== 'sugar' && actions.includes(key)) button.onclick = () => action(key)
  })
  document.querySelector('#bin').onclick = () => { abandonPot(); action('bin') }
  return () => { abandonPot(); cancel() }
}
