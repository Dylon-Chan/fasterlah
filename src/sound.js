import { icon } from './icons.js'

const preference = 'fasterlah.sound-muted'

function ring(context, output, frequency, time, duration, volume) {
  const note = context.createOscillator()
  const gain = context.createGain()
  note.frequency.setValueAtTime(frequency, time)
  gain.gain.setValueAtTime(.001, time)
  gain.gain.exponentialRampToValueAtTime(volume, time + .006)
  gain.gain.exponentialRampToValueAtTime(.001, time + duration)
  note.connect(gain).connect(output)
  note.onended = () => { note.disconnect(); gain.disconnect() }
  note.start(time)
  note.stop(time + duration)
}

function makePour(context) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .48), context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) {
    const seconds = i / context.sampleRate
    samples[i] = (Math.random() * 2 - 1) * (.7 + .3 * Math.sin(100 * seconds))
  }
  return buffer
}

function pour(context, output, buffer, milk = false) {
  const time = context.currentTime
  const water = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  water.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(milk ? 640 : 1050, time)
  filter.frequency.exponentialRampToValueAtTime(milk ? 1400 : 2450, time + .41)
  filter.Q.value = .8
  gain.gain.setValueAtTime(.001, time)
  gain.gain.linearRampToValueAtTime(milk ? .17 : .24, time + .04)
  gain.gain.exponentialRampToValueAtTime(.001, time + buffer.duration)
  water.connect(filter).connect(gain).connect(output)
  water.onended = () => { water.disconnect(); filter.disconnect(); gain.disconnect() }
  water.start(time)
}

export function installSound() {
  const Engine = window.AudioContext || window.webkitAudioContext
  const listeners = new AbortController()
  const options = {signal:listeners.signal}
  let muted = false
  let context, output, water
  try { muted = localStorage.getItem(preference) === 'true' } catch {}

  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'sound-toggle'
  button.setAttribute('aria-label', 'Sound effects')
  button.style.minWidth = button.style.minHeight = '44px'
  button.disabled = !Engine
  document.querySelector('.mast nav').prepend(button)
  function render() {
    const on = Boolean(Engine) && !muted
    button.setAttribute('aria-pressed', String(on))
    button.title = !Engine ? 'Audio unavailable' : on ? 'Mute sound' : 'Unmute sound'
    button.innerHTML = icon(on ? 'sound' : 'mute')
  }
  render()

  function arm() {
    if (!Engine || muted || document.hidden) return
    try {
      if (!context) {
        context = new Engine()
        output = context.createGain()
        output.connect(context.destination)
      }
      if (context.state !== 'running') context.resume().catch(() => {})
    } catch {
      // Browsers may block playback in an iframe or after a device interruption.
    }
  }
  for (const gesture of ['pointerup', 'touchend', 'keydown']) {
    document.addEventListener(gesture, arm, {...options, capture:true, passive:true})
  }
  button.addEventListener('click', () => {
    muted = !muted
    try { localStorage.setItem(preference, String(muted)) } catch {}
    arm()
    if (output) output.gain.value = muted ? 0 : 1
    render()
  }, options)

  document.addEventListener('station:action', ({detail}) => {
    if (muted || !output || document.hidden) return
    const milk = detail === 'condensed' || detail === 'evaporated'
    if (milk || detail === 'kopi' || detail === 'teh') {
      water ??= makePour(context)
      pour(context, output, water, milk)
    } else if (['none','sugar','ice'].includes(detail)) {
      ring(context, output, 1410, context.currentTime, .12, .075)
      ring(context, output, 2780, context.currentTime + .008, .07, .035)
    }
  }, options)

  document.addEventListener('shift:serve', ({detail:{event}}) => {
    if (document.hidden || (event.type !== 'correct' && event.type !== 'wrong')) return
    try { navigator.vibrate?.(event.type === 'correct' ? 28 : [18, 35, 18]) } catch {}
    if (event.type === 'correct' && !muted && output) {
      ring(context, output, 990, context.currentTime, .09, .085)
      ring(context, output, 1490, context.currentTime + .075, .2, .10)
      ring(context, output, 2225, context.currentTime + .08, .15, .035)
    }
  }, options)

  function destroy() {
    listeners.abort()
    button.remove()
    if (context && context.state !== 'closed') context.close().catch(() => {})
  }
  window.addEventListener('pagehide', event => {
    if (!event.persisted) destroy()
    else if (context?.state === 'running') context.suspend().catch(() => {})
  }, options)
  return destroy
}
