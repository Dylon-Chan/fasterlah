import {icon} from './icons.js'

function prop(key,label) {
  return `<button type="button" class="prop" data-action="${key}" aria-label="${label}">
    <img draggable="false" src="/art/${key}.webp" alt=""><span>${label}</span>
  </button>`
}

function milk(key,label) {
  const image = key === 'none' ? icon('no') : `<img draggable="false" src="/art/${key}.webp" alt="">`
  return `<button type="button" class="milk" data-action="${key}">${image}<span>${label}</span></button>`
}

export function buildLayout() {
  return `<header class="mast"><div class="mast-inner">
    <a class="brand" href="/" aria-label="FasterLah! home"><span class="brand-icon">${icon('cup')}</span>FasterLah!</a>
    <nav aria-label="Game menu">
      <button data-modal="help" aria-label="How to play">${icon('help')}<span>How to play</span></button>
      <button data-open-scoreboard aria-label="Leaderboard">${icon('trophy')}<span>Leaderboard</span></button>
    </nav>
  </div></header>
  <div class="shell">
    <section class="counter-scene" aria-label="Kopitiam drinks counter">
      <div class="scene-backdrop" aria-hidden="true"></div>
      <div id="lobby-room" data-room></div>
      <section id="hero" aria-labelledby="brand-title">
        <div class="mode-tag"><i class="lamp"></i> ATTRACT MODE</div>
        <h1 id="brand-title">FasterLah<span>!</span><span class="sr"> ☕</span></h1>
        <p>Be the kopitiam uncle.<br>Make the order right, fast.</p>
        <button id="start" class="primary">${icon('play')} Start Shift</button>
        <div class="rules"><span>${icon('clock')} 90 seconds</span><span>${icon('strike')} 3 strikes</span></div>
      </section>
      <div id="shift-bar" hidden>
        <strong>On shift</strong><span class="room-line" data-room></span><span id="time"></span><span id="points"></span><span id="strikes"></span><div class="rank-sheet"><b>Shift ranking</b><ol id="live-rank"></ol></div>
      </div>
      <section class="queue" aria-label="Customer orders"><ol id="customers"></ol></section>
      <div class="station" aria-label="Brew station">
        <div class="worktop">
          ${prop('kopi','Kopi')}${prop('teh','Teh')}
          <div class="cup-wrap"><div class="pour-stream"></div><button id="cup" aria-label="Cup: swipe up to serve" type="button"><span class="steam" aria-hidden="true">∿ ∿ ∿</span><img draggable="false" src="/art/cup-empty.webp" alt=""><span id="cup-count" class="cup-count">0 spoons</span></button></div>
          ${prop('sugar','Sugar')}${prop('ice','Ice')}
        </div>
        <div class="milk-row" role="group" aria-label="Milk choice">
          ${milk('condensed','Condensed')}${milk('evaporated','Evaporated')}${milk('none','No milk')}
        </div>
        <div class="cup-strip"><span id="recipe">Cup is empty</span><button id="bin">${icon('bin')} Bin</button></div>
      </div>
      <div class="counter-lip">
        <div id="onboarding" hidden></div>
        <div class="station-foot"><span class="direction-icon">${icon('up')}</span><span id="station-hint">Drag a pot to pour. Swipe the cup up to serve.</span></div>
        <button class="recipe-link" data-modal="guide">${icon('book')} Drink guide</button>
      </div>
    </section>
    <div class="stall-foot"><div class="side"></div><div id="ticker-slot"></div></div>
    <footer id="footer"></footer>
  </div>
  <dialog id="dialog" aria-labelledby="dialog-title"><div class="dialog-head"><h2 id="dialog-title"></h2><button id="close" aria-label="Close dialog">${icon('close')}</button></div><div id="dialog-content"></div></dialog>
  <div id="announcement" aria-live="polite" class="sr"></div>`
}
