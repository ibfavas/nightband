import * as T from 'three'
import { stations } from '../state'

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.lineCap = 'round'
  return ctx
}

function display(root: T.Object3D, name: string, ctx: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.flipY = root.name !== 'glb'
  map.anisotropy = 4
  const mesh = root.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.Material>
  mesh.material.dispose()
  const material = new T.MeshBasicMaterial({ map })
  mesh.material = material
  return material
}

function meterFace() {
  const c = surface(920, 440)
  const g = c.createRadialGradient(460, 275, 0, 460, 200, 500)
  g.addColorStop(0, '#ffe3a0')
  g.addColorStop(0.65, '#ffc164')
  g.addColorStop(1, '#99511a')
  c.fillStyle = g
  c.fillRect(0, 0, 920, 440)
  c.translate(460, 410)
  const ink = '#291808'
  const red = '#ac240b'
  const marks = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]
  const angles = [-58, -45, -34, -25, -14, -6, 3, 14, 26, 40, 57]
  const rad = Math.PI / 180
  for (let i = 0; i < angles.length - 1; i++) {
    const a = angles[i],
      b = angles[i + 1]
    c.strokeStyle = a >= 14 ? red : ink
    c.beginPath()
    c.arc(0, 0, 292, (a - 90) * rad, (b - 90) * rad)
    c.lineWidth = a >= 14 ? 19 : 6
    c.stroke()
    for (let j = 1; j <= 3; j++) {
      c.save()
      c.rotate((a + ((b - a) * j) / 4) * rad)
      c.fillStyle = c.strokeStyle
      c.fillRect(-2, -309, 4, 16)
      c.restore()
    }
  }
  angles.forEach((angle, i) => {
    c.save()
    c.rotate(angle * rad)
    c.fillStyle = angle >= 14 ? red : ink
    c.fillRect(-3, -326, 6, 36)
    c.font = 'bold 35px Arial, sans-serif'
    c.fillText(String(marks[i]), 0, -339)
    c.restore()
  })
  c.fillStyle = ink
  c.font = 'bold 68px Georgia, serif'
  c.fillText('VU', 0, -101)
  c.font = 'bold 26px Arial, sans-serif'
  c.fillText('−', -336, -81)
  c.fillText('+', 336, -81)
  return c
}

const scaleX = (frequency: number) => 78 + (frequency - 3) * 110

function printedDial() {
  const c = surface(1800, 468)
  const bg = c.createLinearGradient(0, 0, 0, 468)
  bg.addColorStop(0, '#160c06')
  bg.addColorStop(0.26, '#4c260d')
  bg.addColorStop(0.53, '#371b09')
  bg.addColorStop(0.75, '#1e1009')
  bg.addColorStop(1, '#0e0a07')
  c.fillStyle = bg
  c.fillRect(0, 0, 1800, 468)
  for (const x of [55, 1745]) {
    const pool = c.createRadialGradient(x, 177, 2, x, 177, 540)
    pool.addColorStop(0, '#ff921e62')
    pool.addColorStop(0.35, '#ff761235')
    pool.addColorStop(1, '#ff720000')
    c.fillStyle = pool
    c.fillRect(0, 0, 1800, 468)
  }

  c.fillStyle = '#ffad49'
  c.font = 'bold 25px Arial, sans-serif'
  c.fillText('S H O R T W A V E', 195, 59)
  c.fillText('M H z', 1662, 59)
  c.fillRect(343, 49, 1216, 2)
  for (let i = 0; i <= 150; i++) {
    const x = scaleX(3 + i / 10)
    const major = i % 10 === 0,
      middle = i % 5 === 0
    const h = major ? 75 : middle ? 51 : 26
    c.fillStyle = major ? '#ffe5a2' : '#ffbd59'
    c.fillRect(x - (major ? 2.5 : 1.5), 232 - h, major ? 5 : 3, h)
    if (major) {
      c.font = 'bold 59px Arial, sans-serif'
      c.fillText(String(3 + i / 10), x, 135)
    }
  }
  c.fillStyle = '#ffca72'
  c.fillRect(50, 231, 1700, 4)
  for (const { mhz, label } of stations) {
    const x = scaleX(mhz)
    c.beginPath()
    c.moveTo(x, 240)
    c.lineTo(x + 12, 260)
    c.lineTo(x - 12, 260)
    c.fill()
    c.font = 'bold 31px Arial, sans-serif'
    c.fillText(label.split('').join(' '), x, 300)
  }
  c.fillStyle = '#f8aa4a88'
  c.fillRect(50, 323, 1700, 2)
  c.fillRect(50, 422, 1700, 2)
  c.fillStyle = '#f2a35222'
  for (let x = 75; x < 1750; x += 33) c.fillRect(x, 325, 2, 97)
  return c
}

export function glassSheen() {
  const c = surface(512, 128)
  // Emissive maps read RGB only. Composite onto black to retain the soft edges.
  c.fillStyle = '#000'
  c.fillRect(0, 0, 512, 128)
  const sheen = c.createLinearGradient(0, 0, 438, 182)
  for (const [stop, value] of [
    [0, 0],
    [0.26, 0],
    [0.39, 0.52],
    [0.42, 0.18],
    [0.46, 0.32],
    [0.59, 0],
    [1, 0],
  ]) {
    sheen.addColorStop(stop, `rgba(255, 235, 205, ${value})`)
  }
  c.fillStyle = sheen
  c.fillRect(0, 0, 512, 128)
  const map = new T.CanvasTexture(c.canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Keep the printed scale and meter immutable. Only the narrow scope strip streams pixels.
function overlay(
  face: T.Object3D,
  c: CanvasRenderingContext2D,
  width: number,
  height: number,
  order: number,
) {
  const map = new T.CanvasTexture(c.canvas)
  map.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  mesh.renderOrder = order
  mesh.position.z = order * 0.0003
  face.add(mesh)
  return mesh
}

function tuningNeedle(face: T.Object3D) {
  const c = surface(128, 468)
  c.shadowColor = '#100300dd'
  c.shadowOffsetX = 14
  c.shadowBlur = 11
  c.fillStyle = '#1c0804'
  c.fillRect(59, 0, 10, 468)
  c.shadowOffsetX = 0
  c.shadowColor = '#ff3017'
  c.shadowBlur = 24
  c.fillStyle = '#ff3517'
  c.fillRect(58, 0, 12, 468)
  c.fillRect(48, 0, 32, 40)
  c.fillStyle = '#ffbaa0'
  c.fillRect(62.5, 0, 3, 468)
  return overlay(face, c, 128 / 6000, 0.078, 2)
}

export function dialCanvas(root: T.Object3D) {
  const face = root.getObjectByName('Dial_Backplate')!
  const dial = display(root, 'Dial_Backplate', printedDial())
  const meter = display(root, 'VU_Backplate', meterFace())
  const needle = tuningNeedle(face)
  const c = surface(850, 48)
  const scope = overlay(face, c, 1700 / 6000, 96 / 6000, 1)
  scope.position.y = (234 - 373) / 6000
  const map = scope.material.map!
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  c.lineWidth = 1.75
  c.shadowBlur = 6
  c.shadowColor = '#ffab39'
  c.strokeStyle = '#ffcf73'
  const heights = new Int16Array(800)
  let lastDraw = -Infinity
  return (
    frequency: number,
    warm: number,
    cooling: number,
    signal: Float32Array | undefined,
    now: number,
  ) => {
    const green = warm * (1 - cooling) ** 2
    const blue = green * (1 - cooling) ** 3
    dial.color.setRGB(warm, green, blue).multiplyScalar(1.15).addScalar(0.91)
    meter.color.setRGB(warm, green, blue).multiplyScalar(0.72).addScalar(0.66)
    needle.position.x = (scaleX(frequency) - 900) / 6000
    needle.material.color.copy(dial.color)
    scope.material.color.copy(dial.color).multiplyScalar(signal ? 1 : 0.54)
    if (now - lastDraw < 1 / 30) return
    let changed = lastDraw === -Infinity
    lastDraw = now
    for (let i = 0; i < heights.length; i++) {
      const y = signal ? Math.round(signal[Math.floor((i * signal.length) / heights.length)] * 115) : 0
      if (heights[i] !== y) {
        heights[i] = y
        changed = true
      }
    }
    if (!changed) return
    c.clearRect(0, 0, 850, 48)
    c.beginPath()
    for (let i = 0; i < heights.length; i++) c.lineTo((i * 850) / (heights.length - 1), 24 - heights[i])
    c.stroke()
    map.needsUpdate = true
  }
}
