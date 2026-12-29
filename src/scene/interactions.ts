import * as T from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { clamp, knobs, limits, switches, type Knob, type RadioState, type Toggle } from '../state'

export const titles = {
  Tuning: 'Tuning',
  Volume: 'Volume',
  Tone: 'Tone',
  Power: 'Power',
  CabinetEQ: 'Cabinet EQ',
  Drift: 'Drift',
}

export function interactions(
  root: T.Object3D,
  camera: T.Camera,
  orbit: OrbitControls,
  canvas: HTMLCanvasElement,
  state: RadioState,
  switchControl: (key: Toggle) => void,
  changed: () => void,
) {
  const abort = new AbortController()
  const options = { capture: true, signal: abort.signal }
  const pointer = new T.Vector2()
  const raycaster = new T.Raycaster()
  const tooltip = document.querySelector<HTMLElement>('#tooltip')!
  const wheels = knobs.map((key) => ({ key, part: root.getObjectByName('Knob_' + key)!, velocity: 0 }))
  const toggles = switches.map((key) => {
    const part = root.getObjectByName('Switch_' + key)!
    part.rotation.x = T.MathUtils.degToRad(state[key] ? -25 : 25)
    return { key, part, velocity: 0 }
  })
  const dial = root.getObjectByName('Dial_Backplate')!
  // Enlarge small metal handles without changing their visible geometry.
  const grips = [...wheels, ...toggles].map(({ key, part }) => {
    const radius = key === 'Tuning' ? 0.034 : key === 'Volume' || key === 'Tone' ? 0.024 : 0.015
    return { key, part, sphere: new T.Sphere(part.position.clone(), radius) }
  })
  const dialBounds = new T.Box3().setFromObject(dial)
  const point = new T.Vector3()
  function pick(event: PointerEvent | WheelEvent) {
    const rect = canvas.getBoundingClientRect()
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    )
    raycaster.setFromCamera(pointer, camera)
    for (const grip of grips) {
      grip.sphere.center.set(0, 0, 0.012).applyMatrix4(grip.part.matrixWorld)
      if (raycaster.ray.intersectsSphere(grip.sphere)) return grip.key
    }
    if (raycaster.ray.intersectsBox(dialBounds)) return 'Dial'
  }

  let drag: Knob | 'Dial' | undefined
  let activePointer = -1,
    previous = 0,
    time = 0
  function setKnob(key: Knob, value: number) {
    const [min, max] = limits[key]
    state[key] = clamp(value, min, max)
    changed()
  }
  const face = new T.Plane(new T.Vector3(0, 0, 1), -dial.position.z)
  function seek() {
    const pos = raycaster.ray.intersectPlane(face, point)
    if (pos) setKnob('Tuning', 3 + ((pos.x + 0.047) / 0.275) * 15)
  }
  function tip(event: MouseEvent, target?: Knob | Toggle | 'Dial') {
    const key = target === 'Dial' ? 'Tuning' : target
    tooltip.hidden = !key
    canvas.style.cursor = drag
      ? 'grabbing'
      : target === 'Dial'
        ? 'crosshair'
        : key
          ? typeof state[key] === 'boolean'
            ? 'pointer'
            : 'grab'
          : 'default'
    if (!key) return
    const value = state[key]
    const reading =
      typeof value === 'boolean'
        ? value
          ? 'On'
          : 'Off'
        : key === 'Tuning'
          ? value.toFixed(2) + ' MHz'
          : Math.round(value * 100) + '%'
    tooltip.textContent = titles[key] + '  ·  ' + reading
    tooltip.style.left = Math.max(84, Math.min(innerWidth - 84, event.clientX)) + 'px'
    tooltip.style.top = Math.max(46, event.clientY - 23) + 'px'
  }
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      const target = pick(event)
      if (activePointer !== -1 || !target || event.button !== 0) return
      event.stopImmediatePropagation()
      orbit.enabled = false
      activePointer = event.pointerId
      canvas.setPointerCapture(activePointer)
      const toggle = toggles.find((s) => s.key === target)
      if (toggle) {
        switchControl(toggle.key)
      } else {
        drag = target as Knob | 'Dial'
        const wheel = wheels.find((w) => w.key === drag || (drag === 'Dial' && w.key === 'Tuning'))!
        wheel.velocity = 0
        if (drag === 'Dial') seek()
        previous = event.clientX - event.clientY
        time = event.timeStamp
      }
      tip(event, target)
    },
    options,
  )
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (activePointer !== -1 && activePointer !== event.pointerId) return
      const target = pick(event)
      if (drag === 'Dial') seek()
      else if (drag) {
        const pos = event.clientX - event.clientY
        const delta = (pos - previous) / (drag === 'Tuning' ? 530 : 220)
        const wheel = wheels.find((w) => w.key === drag)!
        const [min, max] = limits[drag]
        setKnob(drag, state[drag] + delta * (max - min))
        const speed = (delta * 1000) / Math.max(8, event.timeStamp - time)
        wheel.velocity = 0.38 * wheel.velocity + 0.62 * clamp(speed, -1.45, 1.45)
        previous = pos
        time = event.timeStamp
      }
      tip(event, drag ?? target)
    },
    options,
  )
  function release(event: PointerEvent) {
    if (event.pointerId !== activePointer) return
    if (event.timeStamp - time > 70) wheels.forEach((w) => (w.velocity = 0))
    if (drag) changed()
    drag = undefined
    activePointer = -1
    orbit.enabled = true
    tip(event)
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, release, options)
  canvas.addEventListener(
    'pointerleave',
    (e) => {
      if (!drag) tip(e)
    },
    options,
  )
  canvas.addEventListener(
    'wheel',
    (event) => {
      const hit = pick(event)
      const wheel = wheels.find((w) => w.key === hit || (hit === 'Dial' && w.key === 'Tuning'))
      if (!wheel) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const key = wheel.key
      wheel.velocity = 0
      const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 32)
      const steps = Math.sign(pixels) * Math.min(4, Math.abs(pixels) / 80)
      setKnob(key, state[key] - steps * 0.01)
      tip(event, hit)
    },
    { ...options, passive: false },
  )

  return {
    stepTuning(direction: number) {
      const wheel = wheels.find((w) => w.key === 'Tuning')!
      wheel.velocity = 0
      setKnob('Tuning', (Math.round(state.Tuning * 100) + direction) / 100)
    },
    tick(dt: number) {
      let moving = false
      for (const w of wheels) {
        const [min, max] = limits[w.key]
        if (drag !== w.key && Math.abs(w.velocity) > 0.0007) {
          const friction = w.key === 'Tuning' ? 9 : 15
          const damp = Math.exp(-friction * dt)
          setKnob(w.key, state[w.key] + (w.velocity * (max - min) * (1 - damp)) / friction)
          w.velocity *= damp
        }
        const angle = (0.5 - (state[w.key] - min) / (max - min)) * T.MathUtils.degToRad(280)
        w.part.rotation.z = angle
      }
      for (const s of toggles) {
        const target = T.MathUtils.degToRad(state[s.key] ? -25 : 25)
        if (Math.abs(target - s.part.rotation.x) + Math.abs(s.velocity) < 0.0001) continue
        moving = true
        for (let t = dt; t > 0; t -= 0.006) {
          const h = Math.min(0.006, t)
          s.velocity += (1600 * (target - s.part.rotation.x) - 41 * s.velocity) * h
          s.part.rotation.x += s.velocity * h
        }
      }
      return moving
    },
    dispose: () => abort.abort(),
  }
}
