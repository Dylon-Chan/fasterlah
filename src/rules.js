import './rules.css'

const hashFor = {help: '#rules', guide: '#drinks'}

const howToPlay = `
  <ol class="play-steps">
    <li>Read the first ticket. Drag the <strong>Kopi</strong> or <strong>Teh</strong> pot over the cup to pour.</li>
    <li>Skip milk for <strong>O</strong>. Pour evaporated milk for <strong>C</strong>, or condensed milk if there is no milk letter.</li>
    <li>Tip the sugar spoon into the cup once per spoonful. Drop in ice for <strong>Peng</strong>.</li>
    <li>Swipe the cup up to serve. Wrong base or milk? Tap <strong>Bin</strong> to remake the same ticket.</li>
  </ol>
  <h3>Scoring</h3>
  <p class="score-formula">(100 + speed bonus) × multiplier</p>
  <p>A correct drink earns 100 points plus up to 100 for patience left. A half-full bar gives a 50-point bonus.</p>
  <p>Your first correct drink earns ×1. Each consecutive correct drink raises the multiplier by one, up to <strong>×5</strong>. Your streak can keep growing.</p>
  <p>A wrong drink or an expired patience bar costs one strike and resets your streak. The shift ends at <strong>3 strikes</strong> or <strong>90 seconds</strong>.</p>`

const recipes = `
  <dl class="recipe-reference">
    <dt>Base</dt>
    <dd><span><b>Kopi</b> · Pour coffee</span><span><b>Teh</b> · Pour tea</span></dd>
    <dt>Milk</dt>
    <dd><span><b>O</b> · Skip both milk tins</span><span><b>C</b> · Pour evaporated milk</span><span><b>No letter</b> · Pour condensed milk</span></dd>
    <dt>Sugar</dt>
    <dd><span><b>Kosong</b> · 0 spoons (O or C only)</span><span><b>Siew Dai</b> · 1 spoon</span><span><b>No sugar word</b> · 2 spoons</span><span><b>Ga Dai</b> · 3 spoons</span></dd>
    <dt>Ice</dt>
    <dd><span><b>Peng</b> · Drop in ice</span><span><b>No Peng</b> · Serve hot</span></dd>
  </dl>
  <p>Wrong base or milk? Tap <strong>Bin</strong> to remake the same ticket.</p>
  <p class="recipe-example"><strong>Kopi O Siew Dai Peng</strong><br>Coffee, no milk, one spoon of sugar, and ice.</p>`

export function clearRulesHash() {
  if (location.hash === '#rules' || location.hash === '#drinks') {
    history.replaceState(history.state, '', location.pathname + location.search)
  }
}

export function installRules(dialog, openDialog) {
  function show(hash) {
    const drinks = hash === '#drinks'
    const nav = `<nav class="rules-nav" aria-label="Game rules">
      <a href="#rules" ${drinks ? '' : 'aria-current="page"'}>Play &amp; scoring</a>
      <a href="#drinks" ${drinks ? 'aria-current="page"' : ''}>Drink guide</a></nav>`
    const switching = dialog.open && dialog.dataset.view === 'rules'
    openDialog(drinks ? 'Drink guide' : 'How to play', nav + (drinks ? recipes : howToPlay), 'rules')
    dialog.scrollTop = 0
    if (switching) dialog.querySelector('[aria-current="page"]').focus({preventScroll:true})
  }

  document.addEventListener('click', event => {
    const menu = event.target.closest('[data-modal], .rules-nav a')
    if (!menu || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const hash = hashFor[menu.dataset.modal] || menu.getAttribute('href')
    if (hash !== '#rules' && hash !== '#drinks') return
    event.preventDefault()
    history.replaceState(history.state, '', location.pathname + location.search + hash)
    show(hash)
  })
  function openFromHash() {
    if (location.hash === '#rules' || location.hash === '#drinks') show(location.hash)
    else if (dialog.open && dialog.dataset.view === 'rules') dialog.close()
  }
  window.addEventListener('hashchange', openFromHash)
  dialog.addEventListener('close', () => { if (!dialog.open) clearRulesHash() })
  openFromHash()
}
