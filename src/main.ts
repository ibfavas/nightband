import './style.css'
import { DspEngine } from './audio/dspEngine'
import { setupScene } from './scene/setupScene'
import { titles } from './scene/interactions'
import { readState, saveState, knobs, switches, limits, stations, type Toggle } from './state'

const state = readState()
const canvas = document.querySelector('canvas')!
const frequency = document.querySelector('output')!
const station = document.querySelector('#station')!
const status = document.querySelector<HTMLElement>('#status')!
const power = document.querySelector<HTMLButtonElement>('#power')!
const record = document.querySelector<HTMLButtonElement>('#record')!
const sleep = document.querySelector<HTMLSelectElement>('#sleep')!
const sleepLabel = document.querySelector<HTMLElement>('.sleep span')!
let sleepTimer: number | undefined
const share = document.querySelector<HTMLButtonElement>('#share')!
const inputs = document.querySelector('#keyboard')!
const views = document.querySelectorAll<HTMLButtonElement>('nav button')
let scene: Awaited<ReturnType<typeof setupScene>> | undefined
let audio: DspEngine | undefined
let noticeTimer: number, hashTimer: number, recordTimer: number
let recording = false
const lifetime = new AbortController()
const listeners = { signal: lifetime.signal }

function notify(text: string) {
  clearTimeout(noticeTimer)
  status.textContent = text
  status.hidden = false
  noticeTimer = window.setTimeout(() => (status.hidden = true), 2600)
}
function updatePower() {
  const on = !!audio && state.Power
  const label = power.querySelector('span')!
  const text = on ? 'Power off' : state.Power ? 'Enable audio' : 'Power on'
  if (label.textContent === text) return
  power.setAttribute('aria-pressed', String(on))
  label.textContent = text
}

const keyboardControls = [...knobs, ...switches].map((key) => {
  const row = document.createElement('label')
  row.append(titles[key])
  const control = document.createElement('input')
  row.appendChild(control)
  inputs.append(row)
  if (key === 'Tuning' || key === 'Volume' || key === 'Tone') {
    control.type = 'range'
    control.min = String(limits[key][0])
    control.max = String(limits[key][1])
    control.step = '.01'
    control.addEventListener('input', () => {
      state[key] = control.valueAsNumber
      changed()
    })
  } else {
    control.type = 'checkbox'
    control.addEventListener('change', () => toggle(key))
  }
  return { control, key }
})
function reflect() {
  updatePower()
  for (const { control, key } of keyboardControls) {
    const value = state[key]
    if (typeof value === 'boolean') control.checked = value
    else if (control.valueAsNumber !== value) control.valueAsNumber = value
  }
}
function persist() {
  saveState(state)
}
function changed() {
  if (!scene || document.hidden) audio?.sync()
  scene?.invalidate()
  reflect()
  clearTimeout(hashTimer)
  hashTimer = window.setTimeout(persist, 160)
}
function unlock(key: Toggle) {
  audio ??= new DspEngine(state)
  void audio.resume().catch(() => notify('Audio blocked. Check browser permissions.'))
  audio.clack(key)
}
function toggle(key: Toggle) {
  const locked = !audio
  try {
    // A shared, powered preset still needs one gesture before its sound may start.
    unlock(key)
    state[key] = key === 'Power' && locked ? true : !state[key]
    if (key === 'Power') resetSleep()
    audio!.sync()
    changed()
  } catch {
    notify('Audio unavailable in this browser.')
  }
}
const silent = { frequency: state.Tuning, rms: 0, powered: false }
let displayed = -1
function read() {
  silent.frequency = state.Tuning
  const result = audio?.read() ?? silent
  const hundredths = Math.round(result.frequency * 100)
  if (hundredths !== displayed) {
    displayed = hundredths
    frequency.value = (hundredths / 100).toFixed(2)
    let name = 'Between stations'
    for (let i = 0; i < stations.length; i++) {
      if (Math.abs(stations[i].mhz - result.frequency) < 0.8) {
        name = stations[i].name
        break
      }
    }
    if (station.textContent !== name) station.textContent = name
  }
  return result
}

function resetSleep() {
  clearTimeout(sleepTimer)
  sleepTimer = undefined
  sleep.value = '0'
  sleepLabel.textContent = 'Sleep'
  audio?.sleep(0)
}

sleep.onchange = () => {
  const minutes = Number(sleep.value)
  sleep.blur()
  if (!minutes) {
    resetSleep()
    return
  }
  if (!audio || !state.Power) toggle('Power')
  if (!audio) return resetSleep()
  clearTimeout(sleepTimer)
  sleep.value = String(minutes)
  sleepLabel.textContent = minutes + 'm'
  audio.sleep(minutes * 60)
  sleepTimer = window.setTimeout(() => {
    state.Power = false
    audio?.sync()
    sleep.value = '0'
    sleepLabel.textContent = 'Sleep'
    sleepTimer = undefined
    changed()
  }, minutes * 60000)
}

window.addEventListener(
  'keydown',
  (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
    const focus = document.activeElement
    if (focus?.matches('select, input, [contenteditable]')) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      scene?.stepTuning(event.key === 'ArrowRight' ? 1 : -1)
    } else if (event.code === 'Space' && !focus?.matches('button:focus-visible')) {
      event.preventDefault()
      if (!event.repeat) toggle('Power')
    }
  },
  listeners,
)
power.onclick = () => toggle('Power')
share.onclick = async () => {
  saveState(state)
  try {
    await navigator.clipboard.writeText(location.href)
    notify('Tuning link copied')
  } catch {
    const dialog = document.querySelector('dialog')!
    const field = dialog.querySelector('input')!
    field.value = location.href
    dialog.showModal()
    field.select()
  }
}
record.onclick = () => {
  if (recording) {
    audio?.stopRecording()
    return
  }
  if (!DspEngine.recordingFormat) {
    notify('WebM recording requires a compatible browser such as Chrome.')
    return
  }
  if (!audio || !state.Power) toggle('Power')
  if (!audio) return
  const label = record.querySelector('.action-name')!
  try {
    audio.record((ok) => {
      if (lifetime.signal.aborted) return
      clearInterval(recordTimer)
      recording = false
      record.setAttribute('aria-pressed', 'false')
      record.setAttribute('aria-label', 'Record 60 seconds')
      record.title = 'Record a 60-second WebM audio clip'
      label.textContent = 'Record'
      notify(ok ? 'Recording saved' : 'Recording failed')
    })
    recording = true
    const end = performance.now() + 60000
    record.setAttribute('aria-pressed', 'true')
    record.setAttribute('aria-label', 'Stop recording')
    record.title = 'Stop and save recording'
    label.textContent = '1:00'
    recordTimer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((end - performance.now()) / 1000))
      if (left < 60) label.textContent = '0:' + String(left).padStart(2, '0')
    }, 250)
  } catch {
    notify('Could not start WebM recording.')
  }
}
let selected = 0
views.forEach((button, i) => {
  button.onclick = () => {
    selected = i
    scene?.preset(i)
    views.forEach((item, j) => item.setAttribute('aria-pressed', String(i === j)))
  }
})
window.addEventListener(
  'hashchange',
  () => {
    clearTimeout(hashTimer)
    Object.assign(state, readState())
    scene?.invalidate()
    resetSleep()
    reflect()
    audio?.sync()
  },
  listeners,
)
reflect()
read()
setupScene(canvas, state, toggle, changed, read)
  .then((ready) => {
    if (lifetime.signal.aborted) return ready.dispose()
    scene = ready
    if (selected) scene.preset(selected, true)
  })
  .catch((error) => {
    console.error(error)
    status.hidden = false
    status.textContent = 'The 3D radio needs WebGL 2. You can still use Tab to reach the audio controls.'
    inputs.setAttribute('style', 'opacity:1;pointer-events:auto')
  })
window.addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) {
      lifetime.abort()
      sleep.onchange = power.onclick = share.onclick = record.onclick = null
      for (const button of views) button.onclick = null
      inputs.replaceChildren()
      clearTimeout(sleepTimer)
      clearTimeout(hashTimer)
      clearTimeout(noticeTimer)
      clearInterval(recordTimer)
      scene?.dispose()
      scene = undefined
      audio?.dispose()
      audio = undefined
    }
  },
  listeners,
)
