import {paintedBounds} from './sprite-bounds.js'
import './sugar-motion.css'

let held
const pours = new Set()

function jarRim() {
  const jar = paintedBounds(document.querySelector('[data-action=sugar] img'))
  return {x:jar.x+jar.width*.48, y:jar.y+jar.height*.36}
}

function place(spoon,x,y) {
  // Anchor the bowl to the pointer and leave room above the finger.
  const left = x - spoon.width*.82
  const top = y - spoon.height*.62
  spoon.node.style.transform = 'translate3d('+left+'px,'+top+'px,0)'
}

function scoop(x,y) {
  const width = Math.max(72,Math.min(120,window.innerWidth*.18))
  const height = width*.21
  const node = document.createElement('div')
  node.className = 'sugar-spoon'
  node.setAttribute('aria-hidden','true')
  node.style.width = width+'px'
  node.style.height = height+'px'
  node.innerHTML = '<span class="spoon-tilt"><img src="/art/sugar-spoon.webp" draggable="false" alt=""><i class="spoonful"></i></span>'
  const spoon = {node,width,height}
  place(spoon,x,y)
  document.body.append(node)
  return spoon
}

export function pickupSugar(x,y) {
  held?.node.remove()
  held = scoop(x,y-13)
}

export function moveSugar(x,y) {
  if (held) place(held,x,y-13)
}

function spill(x,y,fall,approach) {
  const grains = document.createElement('div')
  grains.className = 'sugar-grains'
  grains.setAttribute('aria-hidden','true')
  grains.style.left = x+'px'
  grains.style.top = y+'px'
  for (let i=0;i<16;i++) {
    const grain = document.createElement('i')
    grain.style.setProperty('--dx',((i*7)%17-8)+'px')
    grain.style.setProperty('--fall',(fall+(i%3)*1.8)+'px')
    grain.style.setProperty('--turn',(i*39)+'deg')
    grain.style.animationDelay = (approach+55+(i%8)*18)+'ms'
    grains.append(grain)
  }
  document.body.append(grains)
  return grains
}

function clear(pour) {
  clearTimeout(pour.returnTimer)
  clearTimeout(pour.endTimer)
  pour.spoon.node.remove()
  pour.grains.remove()
  pours.delete(pour)
}

export function cancelSugar() {
  held?.node.remove()
  held = null
  for (const pour of pours) clear(pour)
}

export function pourSugar() {
  const cup = paintedBounds(document.querySelector('#cup img'))
  const jar = jarRim()
  const approach = held ? 90 : 210
  const spoon = held || scoop(jar.x,jar.y)
  held = null
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    spoon.node.remove()
    return
  }
  const x = cup.x+cup.width*.48
  const rim = cup.y+cup.height*.19
  const fall = Math.min(50,Math.max(25,cup.height*.45))
  const y = rim-fall
  // Flush the held pose so releasing over the saucer animates up to the rim.
  spoon.node.getBoundingClientRect()
  spoon.node.style.setProperty('--approach',approach+'ms')
  spoon.node.classList.add('tipping')
  place(spoon,x,y)
  const pour = {spoon,grains:spill(x+2,y+2,fall-2,approach)}
  pours.add(pour)
  const count = document.querySelector('#cup-count')
  count.animate?.([{transform:'scale(1)'},{transform:'scale(1.16)'},{transform:'scale(1)'}],{duration:240,delay:approach})
  pour.returnTimer = setTimeout(()=>{
    spoon.node.classList.add('returning')
    place(spoon,jar.x,jar.y)
    pour.endTimer=setTimeout(()=>clear(pour),180)
  },approach+390)
}
