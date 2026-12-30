import * as T from 'three'

function randomSequence() {
  let seed = 1968
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}

function backdrop() {
  // A defocused window, distant streetlights and shelving beyond the desk.
  const c = canvas(1800, 1000)
  const rand = randomSequence()
  function glow(x: number, y: number, r: number, color: string) {
    const a = c.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, color)
    a.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = a
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  c.fillStyle = '#100e0d'
  c.fillRect(0, 0, 1800, 1000)
  glow(1550, 150, 800, '#30475cff')
  glow(1780, 230, 340, '#63829777')
  for (let i = 0; i < 34; i++) {
    const x = 980 + rand() * 890
    const y = 230 + rand() * 200
    c.fillStyle = '#0b1118aa'
    c.fillRect(x, y, 35 + rand() * 91, 620)
    for (let j = 0; j < 4; j++) {
      const lx = x + rand() * 57,
        ly = y + rand() * 148
      const color = rand() < 0.33 ? '#ffa54f' : '#9cc3da'
      glow(lx, ly, 46, color + '38')
      glow(lx, ly, 13 + rand() * 27, color + 'd5')
    }
  }
  c.fillStyle = '#0c1013eb'
  for (const x of [1160, 1470, 1720]) c.fillRect(x, -20, 39, 800)
  c.fillRect(1100, 148, 740, 25)
  c.fillRect(1100, 466, 740, 68)
  for (let i = 0; i < 45; i++) {
    const x = 755 + rand() * 480
    c.fillStyle = 'rgba(11,12,14,' + (0.13 + rand() * 0.36) + ')'
    c.fillRect(x, 0, 65, 880)
  }
  glow(205, 265, 510, '#874722bc')
  for (let i = 0; i < 21; i++) {
    const height = rand() * 120 + 85
    c.fillStyle = ['#1b1511', '#140f0c', '#342016', '#291b17'][i % 4]
    c.fillRect(100 + i * 43, 290 - height, 39, height)
  }
  c.fillStyle = '#110e0a'
  c.fillRect(0, 290, 900, 28)
  c.fillRect(445, 0, 45, 850)
  c.fillRect(0, 505, 850, 44)
  glow(5, 280, 380, '#ce803a84')
  glow(148, 342, 195, '#b255165a')
  for (const [x, y, r] of [
    [80, 238, 17],
    [149, 302, 12],
    [191, 305, 14],
    [152, 372, 8],
    [283, 184, 8],
    [306, 184, 6],
    [92, 443, 22],
  ]) {
    glow(x, y, r * 5, '#ff831e80')
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = '#ffd38be3'
    c.fill()
  }
  const out = canvas(1800, 1000)
  out.filter = 'blur(11px)'
  out.drawImage(c.canvas, -32, -32, 1864, 1064)
  const map = new T.CanvasTexture(out.canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function tableMap() {
  const c = canvas(2048, 1024)
  const rand = randomSequence()
  const image = c.createImageData(2048, 1024)
  // Interpolate several grain scales along the length of each board.
  const field = Float32Array.from({ length: 256 * 1024 }, () => rand() - 0.5)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = x - i,
      b = y - j
    const at = (u: number, v: number) => field[(u & 255) + ((v & 1023) << 8)]
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    )
  }
  for (let y = 0; y < 1024; y++) {
    const shift = Math.floor(y / 206) * 43
    for (let x = 0; x < 2048; x++) {
      const u = x + shift
      const v = y + noise(u / 400, y / 180) * 17 + noise(u / 160, y / 48) * 3
      const value =
        1 +
        noise(u / 180, v / 13) * 0.45 +
        noise(u / 80, v / 2) * 0.39 +
        noise(u / 24, v) * 0.35 +
        (rand() - 0.5) * 0.21 +
        Math.sin(v * 1.6) * 0.045
      const tone = (y % 206 === 0 ? 0.4 : y % 206 === 1 ? 1.2 : 1) * value
      const i = (y * 2048 + x) * 4
      image.data[i] = 101 * tone
      image.data[i + 1] = 57 * tone
      image.data[i + 2] = 33 * tone
      image.data[i + 3] = 255
    }
  }
  c.putImageData(image, 0, 0)
  for (let i = 0; i < 800; i++) {
    const x = rand() * 2048,
      y = rand() * 1024
    c.strokeStyle = rand() < 0.5 ? '#d79a6450' : '#1b0c0745'
    c.lineWidth = rand() * 0.9
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + rand() * rand() * 160, y + rand() * 4 - 2)
    c.stroke()
  }
  const texture = new T.CanvasTexture(c.canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(3, 3)
  return texture
}

function contactShadow() {
  const c = canvas(768, 384)
  c.filter = 'blur(35px)'
  c.fillStyle = '#000000'
  c.fillRect(94, 89, 580, 206)
  c.filter = 'blur(9px)'
  for (const x of [149, 619])
    for (const y of [120, 264]) {
      c.beginPath()
      c.arc(x, y, 25, 0, Math.PI * 2)
      c.fill()
    }
  const mesh = new T.Mesh(
    new T.PlaneGeometry(0.68, 0.34),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c.canvas),
      transparent: true,
      depthWrite: false,
      opacity: 0.93,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, -0.1389, -0.087)
  return mesh
}

export function mobileGlow(root: T.Object3D, lamp: T.Mesh) {
  const dial = root.getObjectByName('Dial_Backplate') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  const c = canvas(64, 64)
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffffffff')
  gradient.addColorStop(0.3, '#ffffff66')
  gradient.addColorStop(1, '#ffffff00')
  c.fillStyle = gradient
  c.fillRect(0, 0, 64, 64)
  const halo = new T.Mesh(
    new T.PlaneGeometry(0.038, 0.038),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c.canvas),
      color: 0xff5017,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  halo.position.z = 0.006
  halo.renderOrder = 4
  lamp.add(halo)
  return (warm: number, flicker: number) => {
    halo.visible = warm > 0
    halo.material.opacity = 0.68 * warm * flicker
    // The unlit dial resets its color each frame. Boost its warm channels after drawing.
    dial.material.color.r += 0.32 * warm
    dial.material.color.g += 0.12 * warm
  }
}

export function studio(scene: T.Scene, renderer: T.WebGLRenderer, mobile: boolean) {
  const background = backdrop()
  scene.background = background
  const grain = tableMap()
  const table = new T.Mesh(
    new T.PlaneGeometry(4, 2),
    new T.MeshStandardMaterial({
      color: 0xc3beb6,
      map: grain,
      bumpMap: grain,
      bumpScale: 0.00033,
      roughness: 0.55,
      metalness: 0.08,
      transparent: true,
    }),
  )
  table.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      diffuseColor.a *= smoothstep(0.,.43,3.-vMapUv.y);
      #include <opaque_fragment>`,
    )
  }
  table.rotation.x = -Math.PI / 2
  table.position.set(0, -0.139, 0.43)
  table.receiveShadow = true
  table.renderOrder = -1
  scene.add(table, contactShadow())

  const room = new T.Scene()
  room.background = new T.Color(0.055, 0.041, 0.036)
  function card(x: number, y: number, z: number, w: number, h: number, tint: number, power: number) {
    const light = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(power) }),
    )
    light.position.set(x, y, z)
    light.lookAt(0, 0, 0)
    room.add(light)
  }
  card(-2, 1.25, 1.4, 1.2, 3.5, 0xffdaa4, 6)
  card(0.1, 2, 0.3, 3.4, 0.5, 0xffeed4, 4)
  card(2, 0.8, -1, 1.4, 2.8, 0xa5d8ff, 6)
  card(1.3, 0.45, 2, 0.22, 2, 0xffeedb, 2.5)
  const pmrem = new T.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(room, 0.035, 0.1, 8, { size: 64 })
  scene.environment = environment.texture
  scene.environmentIntensity = 0.88
  pmrem.dispose()
  disposeTree(room)

  const key = new T.DirectionalLight(0xffd49d, 2.05)
  key.position.set(-0.55, 0.77, 0.54)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -0.52, right: 0.52, bottom: -0.43, top: 0.43, near: 0.15, far: 2 })
  key.shadow.mapSize.setScalar(mobile ? 1024 : 1536)
  key.shadow.normalBias = 0.00032
  key.shadow.bias = -0.000035
  key.shadow.radius = 3
  key.shadow.autoUpdate = false
  key.shadow.needsUpdate = true
  const blue = new T.DirectionalLight(0x9fcfff, 1.55)
  blue.position.set(0.55, 0.42, -0.43)
  const lamp = new T.PointLight(0xffa554, 0.235, 1.2, 2)
  lamp.position.set(-0.47, 0.19, 0.055)
  scene.add(key, blue, lamp)
  return {
    key,
    resize(aspect: number) {
      // Keep the distant streetlights round on portrait displays.
      const span = Math.min(3, Math.max(1, 1.55 / aspect))
      background.repeat.y = span
      background.offset.y = (1 - span) * 0.67
    },
    dispose() {
      background.dispose()
      environment.dispose()
      key.shadow.dispose()
    },
  }
}

export function disposeTree(root: T.Object3D) {
  const resources = new Set<T.Material | T.Texture | T.BufferGeometry>()
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    resources.add(obj.geometry)
    for (const mat of [obj.material].flat()) {
      resources.add(mat)
      for (const value of Object.values(mat)) {
        if (value instanceof T.Texture) resources.add(value)
      }
    }
  })
  for (const resource of resources) {
    if (
      resource instanceof T.Texture &&
      typeof ImageBitmap !== 'undefined' &&
      resource.image instanceof ImageBitmap
    ) {
      resource.image.close()
    }
    resource.dispose()
  }
}
