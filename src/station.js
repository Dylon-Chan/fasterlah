import './pour.css'
import './cup-art.css'
import {renderCupArt} from './cup-art.js'
import { paintedBounds } from './sprite-bounds.js'
import { pickupSugar, moveSugar, pourSugar, cancelSugar } from './sugar-motion.js'

const pourOrigins = {
  kopi: {x:.06, y:.22},
  teh: {x:.08, y:.35},
  condensed: {x:.08, y:.16},
  evaporated: {x:.08, y:.16}
}
let activePour

export function showCup(cup, demo = false) {
  const element = document.querySelector('#cup')
  element.classList.toggle('hot', Boolean(cup.base && !cup.iced))
  renderCupArt(element.querySelector('img'), cup)
  document.querySelector('#cup-count').textContent = cup.sugar + (cup.sugar === 1 ? ' spoon' : ' spoons')
  const ingredients = []
  if (cup.base) ingredients.push(cup.base)
  if (cup.milk !== 'none') ingredients.push(cup.milk)
  else if (cup.base) ingredients.push('no milk')
  if (cup.iced) ingredients.push('iced')
  document.querySelector('#recipe').textContent = ingredients.join(' · ') || (cup.sugar ? 'Sugar only' : 'Cup is empty')
  for (const button of document.querySelectorAll('[data-action]')) {
    const action = button.dataset.action
    if (action === 'kopi' || action === 'teh') button.disabled = !demo && cup.base !== null
    if (action === 'condensed' || action === 'evaporated') button.disabled = !demo && cup.milk !== 'none'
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

function liftIngredient(key) {
  clearPour()
  const source = document.querySelector('[data-action="' + key + '"]')
  const cupArt = document.querySelector('#cup img')
  const original = source?.querySelector('img')
  if (!original || !cupArt) return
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
  const rimX = cup.x + cup.width * .47
  const rimY = cup.y + cup.height * .18
  if (key === 'ice') {
    const size = Math.max(14, Math.min(cup.width * .28, pot.width * .4))
    const x = pot.x + pot.width * .5
    const y = pot.y + pot.height * .2
    const sprite = piece('img', 'flying-ice', x-size/2, y-size/2, size, size)
    sprite.src = '/art/ice-cube.webp'
    sprite.alt = ''
    activePour = {source, layer, sprite, x, y, dx:rimX-x, dy:rimY-y}
    return activePour
  }
  const spout = pourOrigins[key]
  const streamX = rimX - cup.width * .09
  const streamY = rimY - Math.min(48, Math.max(24, pot.height * .48))
  const milk = key === 'condensed' || key === 'evaporated'
  if (milk) {
    piece('i', 'milk-swirl', rimX-cup.width*.14, rimY-cup.height*.035, cup.width*.28, cup.height*.07)
  } else {
    const iced = cupArt.dataset.iced === 'true'
    if (!iced && cupArt.dataset.surface === 'empty') {
      layer.classList.add('filling-empty-cup')
      const cover = piece('img', 'pour-cup-cover', cup.x, cup.y, cup.width, cup.height)
      cover.src = '/art/cup-empty.webp'
      cover.alt = ''
      piece('i', 'pour-liquid', rimX - cup.width * .23, rimY - cup.height * .09, cup.width * .46, cup.height * .17)
    }
    if (!iced) {
      const steam = piece('span', 'pour-vapour', rimX - 10, rimY - 19, 24, 18)
      steam.textContent = '∿ ∿'
    }
  }
  const stream = piece('i', 'pot-stream', streamX, streamY, Math.max(3, pot.width * .048), Math.hypot(rimX-streamX, rimY-streamY))
  stream.style.rotate = -Math.atan2(rimX-streamX, rimY-streamY) + 'rad'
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
  pour.streamStartsAt = performance.now() + approach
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

function dropCube(cube, travel) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const approach = reduced ? 0 : travel
  const fall = reduced ? 0 : 180
  cube.layer.classList.remove('ice-target')
  cube.layer.classList.add('ice-drop')
  cube.sprite.getBoundingClientRect()
  cube.sprite.style.transition = 'transform ' + approach + 'ms ease-out'
  cube.sprite.style.transform = 'translate(' + cube.dx + 'px,' + (cube.dy-24) + 'px) rotate(-12deg)'
  cube.returnTimer = setTimeout(() => {
    cube.sprite.style.transition = 'transform ' + fall + 'ms ease-in, opacity 80ms ' + fall + 'ms linear'
    cube.sprite.style.transform = 'translate(' + cube.dx + 'px,' + cube.dy + 'px) scale(.72) rotate(8deg)'
    cube.sprite.style.opacity = '0'
    cube.endTimer = setTimeout(() => { if (activePour === cube) clearPour() }, fall + 90)
  }, approach)
}

export function demoPour(key = 'kopi') {
  if (key !== 'ice' && !Object.hasOwn(pourOrigins,key)) return
  const ingredient = liftIngredient(key)
  if (!ingredient) return
  if (key === 'ice') dropCube(ingredient, 190)
  else tipPot(ingredient, 170)
}


export function wireStation({action, isPlaying, help}) {
  let drag
  let potDrag
  const cup = document.querySelector('#cup')
  const sugar = document.querySelector('[data-action=sugar]')
  function releaseDrag() {
    if (!drag) return
    const {target,id} = drag
    drag = null
    cup.style.transform = ''
    cup.classList.remove('drag-over')
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id)
  }
  function cancel() {
    releaseDrag()
    cancelSugar()
  }
  function begin(event, type) {
    if (!event.isPrimary || event.button !== 0 || !isPlaying()) return
    if (type === 'cup') {
      abandonPot()
      cancel()
    } else {
      releaseDrag()
    }
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    drag = {type, target, id:event.pointerId, startX:event.clientX, startY:event.clientY}
    if (type === 'sugar') {
      pickupSugar(event.clientX,event.clientY)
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
    if (gesture.key === 'condensed' || gesture.key === 'evaporated') {
      const blend = cup.querySelector('.cup-milk-blend')
      if (blend && activePour) {
        blend.style.animationDelay = Math.max(0, activePour.streamStartsAt - performance.now()) + 'ms'
      }
    }
  }
  function movePot(event) {
    const gesture = potDrag
    if (!gesture || event.pointerId !== gesture.id || gesture.committed) return
    const dx = event.clientX - gesture.x
    const dy = event.clientY - gesture.y
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return
    gesture.moved = true
    gesture.pour ??= liftIngredient(gesture.key)
    if (!gesture.pour) return
    const inside = insideCup(event.clientX, event.clientY)
    if (gesture.key === 'ice') {
      const cube = gesture.pour
      followHand(cube, event.clientX-cube.x, event.clientY-cube.y-12)
      cube.layer.classList.toggle('ice-target', inside)
    } else if (inside && !gesture.inside) {
      tipPot(gesture.pour, 90)
      const isTin = gesture.key === 'condensed' || gesture.key === 'evaporated'
      gesture.dwell = setTimeout(() => commitPot(gesture), isTin ? 260 : 440)
    } else if (!inside) {
      clearTimeout(gesture.dwell)
      followHand(gesture.pour, dx, dy)
    }
    gesture.inside = inside
  }
  for (const key of [...Object.keys(pourOrigins), 'ice']) {
    const target = document.querySelector('[data-action="' + key + '"]')
    target.onpointerdown = event => {
      if (target.disabled || !isPlaying() || !event.isPrimary || event.button !== 0) return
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
        if (!gesture.moved) {
          demoPour(key)
          commitPot(gesture)
        } else if (gesture.inside) {
          if (key === 'ice') dropCube(gesture.pour, 65)
          commitPot(gesture)
        } else {
          clearPour()
          help(key === 'ice' ? 'Drop the ice cube into the cup.' : 'Hold it over the cup to pour.')
        }
      }
      releasePot()
    }
    target.onpointercancel = target.onlostpointercapture = event => {
      if (potDrag?.id !== event.pointerId) return
      if (potDrag.committed) releasePot()
      else abandonPot()
    }
    target.onclick = event => {
      if (target.disabled) return
      if (!isPlaying()) { help('Start a shift to take the counter.'); return }
      if (event.detail === 0) { abandonPot(); cancel(); demoPour(key); commitPot({key}) }
    }
  }
  function move(event) {
    if (event.pointerId !== drag?.id) return
    if (drag.type === 'sugar') {
      moveSugar(event.clientX,event.clientY)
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
    releaseDrag()
    if (dropped) {
      pourSugar()
      action('sugar')
    } else if (type === 'sugar') {
      cancelSugar()
    }
    if (served) action('serve')
    if (!dropped && !served) help(type === 'cup' ? 'Swipe the cup up to serve.' : 'Drop the spoon onto the cup.')
  }
  for (const [target,type] of [[cup,'cup'],[sugar,'sugar']]) {
    target.addEventListener('pointerdown', e => begin(e,type))
    target.addEventListener('pointermove',move)
    target.addEventListener('pointerup',finish)
    const interrupted = event => { if (drag?.id === event.pointerId) cancel() }
    target.addEventListener('pointercancel',interrupted)
    target.addEventListener('lostpointercapture',interrupted)
    target.addEventListener('click', e => {
      if (e.detail === 0) {
        if (type === 'cup') { abandonPot(); cancel() }
        else if (isPlaying()) pourSugar()
        action(type === 'cup' ? 'serve' : 'sugar')
      }
      else if (!isPlaying()) help('Start a shift to take the counter.')
    })
  }
  document.querySelector('#bin').onclick = () => { abandonPot(); cancel(); action('bin') }
  return () => { abandonPot(); cancel() }
}
