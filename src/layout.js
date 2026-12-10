import { icon } from './icons.js'

const prop = (key, label) => `<button type="button" class="prop" data-action="${key}" aria-label="${label}"><img draggable="false" src="/art/${key}.webp" alt=""><span>${label}</span></button>`
const milk = (key, name) => `<button type="button" class="milk" data-action="${key}">${key === 'none' ? icon('no') : `<img alt="" draggable="false" src="/art/${key}.webp">` }<span>${name}</span></button>`

export function buildLayout() {
  return `<header class="mast"><div class="mast-inner"><a class="brand" href="/" aria-label="FasterLah! home"><span class="brand-icon">${icon('cup')}</span>FasterLah!</a><nav aria-label="Game menu"><button data-modal="help">${icon('help')}<span>How to play</span></button><button data-modal="records">${icon('trophy')}<span id="record-label">Shift record</span></button></nav></div></header>
  <div class="shell">
  <section id="hero" aria-labelledby="brand-title">
    <div class="hero-art"></div><div class="hero-fade"></div><div class="hero-inner">
      <div class="mode-tag"><i class="lamp"></i> ATTRACT MODE</div>
      <h1 id="brand-title">FasterLah<span>!</span><span class="sr"> ☕</span></h1>
      <p>Be the kopitiam uncle.<br>Make the order right, fast.</p>
      <button id="start" class="primary">${icon('play')} Start Shift</button>
      <div class="rules"><span>${icon('clock')} 90 seconds</span><i></i><span>${icon('strike')} 3 strikes</span></div>
    </div><div class="checks" aria-hidden="true"></div>
  </section>
  <div id="shift-bar" hidden><strong>On shift</strong><span id="time"></span><span id="points"></span><span id="strikes"></span></div>
  <div id="onboarding"></div>
  <div class="workspace">
    <section class="station panel">
      <header class="panel-head"><h2>${icon('cup')} Brew station</h2><span id="stage-state" class="mini-tag"><i class="lamp"></i> DEMO</span></header>
      <div class="bench">
        <div class="bench-tiles"></div><div class="marble"></div>
        <div class="worktop">
          ${prop('kopi','Kopi')}${prop('teh','Teh')}
          <div class="cup-wrap"><div class="pour-stream"></div><button id="cup" aria-label="Cup: swipe up to serve" type="button"><span class="steam" aria-hidden="true">∿ ∿ ∿</span><img draggable="false" src="/art/cup-empty.webp" alt=""><span id="cup-count" class="cup-count">0 spoons</span></button></div>
          ${prop('sugar','Sugar')}${prop('ice','Ice')}
        </div>
      </div>
      <div class="lower-station"><div class="milk-row"><span class="milk-heading">Milk</span>${milk('condensed','Condensed')}${milk('evaporated','Evaporated')}${milk('none','None')}</div>
      <div class="cup-strip"><span id="recipe">Cup is empty</span><button id="bin">${icon('bin')} Bin</button></div></div>
      <div class="station-foot"><span class="direction-icon">${icon('up')}</span><span id="station-hint">Drag sugar into the cup. Swipe up to serve.</span></div>
    </section>
    <aside class="side"><section class="queue panel"><header class="panel-head"><h2>${icon('ticket')} Order queue</h2><span id="queue-count" class="queue-count"></span></header><ol id="customers"></ol></section>
    <button class="recipe-link" data-modal="guide">${icon('book')} Drink guide <span>${icon('arrow')}</span></button>
    <div id="rank-panel"></div></aside>
  </div>
  <div id="ticker-slot"></div><footer id="footer"></footer></div>
  <dialog id="dialog"><div class="dialog-head"><h2 id="dialog-title"></h2><button id="close" aria-label="Close dialog">${icon('close')}</button></div><div id="dialog-content"></div></dialog>
  <div id="announcement" aria-live="polite" class="sr"></div>`
}
