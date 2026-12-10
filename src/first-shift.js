import {icon} from './icons.js'

export function installFirstShift() {
  const strip = document.querySelector('#onboarding')
  const lip = document.querySelector('.counter-lip')
  let seen = false
  try { seen = localStorage.getItem('fasterlah.how-to-seen') === 'yes' } catch {}
  strip.innerHTML = `<span>Drag to pour → tip sugar → drop ice for peng → swipe up</span>
    <button aria-label="Dismiss first-play guide" type="button">${icon('close')}</button>`

  function hide() {
    strip.hidden = true
    lip.classList.remove('teaching')
    // A private browser can still remember dismissal for the current page.
    seen = true
    try { localStorage.setItem('fasterlah.how-to-seen','yes') } catch {}
  }
  strip.querySelector('button').onclick = hide
  document.addEventListener('shift:start',() => {
    if (seen) return
    strip.hidden = false
    lip.classList.add('teaching')
  })
  document.addEventListener('shift:end',() => { if (!strip.hidden) hide() })
}

export function animateServe(cup,customer) {
  if (!cup || !customer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const image = cup.cloneNode(false)
  const origin = cup.getBoundingClientRect()
  const target = customer.getBoundingClientRect()
  image.alt = ''
  image.className = 'served-cup'
  image.setAttribute('aria-hidden','true')
  Object.assign(image.style,{left:origin.left+'px',top:origin.top+'px',width:origin.width+'px',height:origin.height+'px'})
  document.body.append(image)
  const dx = target.left + target.width/2 - origin.left - origin.width/2
  const dy = target.bottom - origin.top - origin.height/2
  if (typeof image.animate === 'function') {
    const motion = image.animate([
      {transform:'translate(0,0) scale(1)',opacity:1},
      {transform:'translate('+dx+'px,'+dy+'px) scale(.32)',opacity:0}
    ], {duration:280,easing:'ease-out',fill:'forwards'})
    motion.onfinish = () => image.remove()
    motion.oncancel = () => image.remove()
  } else image.remove()
}

export function installReactions() {
  const line = document.createElement('span')
  line.className = 'cup-reaction'
  line.hidden = true
  line.setAttribute('aria-hidden','true')
  document.querySelector('.cup-wrap').append(line)
  let timer
  document.addEventListener('shift:serve',({detail:{event}})=>{
    clearTimeout(timer)
    line.textContent = event.type === 'correct' ? event.line + ' +' + event.points : event.line
    line.classList.toggle('mistake',event.type !== 'correct')
    line.hidden = false
    timer = setTimeout(()=>{line.hidden=true},1400)
  })
  document.addEventListener('shift:end',()=>{clearTimeout(timer);line.hidden=true})
}
