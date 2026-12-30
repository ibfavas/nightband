import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { clamp, type RadioState, type Toggle } from '../state'
import { studio, disposeTree, mobileGlow } from './studio'
import { dialCanvas, glassSheen } from './dialCanvas'
import { interactions } from './interactions'
import { loadRadio } from './loadRadio'

const views = [
  { center: new T.Vector3(0, -0.007, -0.065), width: 0.812, height: 0.497, yaw: 0.292, tilt: 0.232 },
  { center: new T.Vector3(0.09, 0.046, 0), width: 0.376, height: 0.186, yaw: -0.075, tilt: 0.07 },
  { center: new T.Vector3(-0.001, -0.035, 0), width: 0.19, height: 0.108, yaw: 0.09, tilt: 0.035 },
]

export interface Reading {
  frequency: number
  signal?: Float32Array
  rms: number
  powered: boolean
}

export async function setupScene(
  canvas: HTMLCanvasElement,
  state: RadioState,
  toggle: (key: Toggle) => void,
  changed: () => void,
  read: () => Reading,
) {
  const mobile = window.matchMedia('(pointer: coarse)').matches || /Mobi|Android/i.test(navigator.userAgent)
  const renderer = new T.WebGLRenderer({ canvas, antialias: mobile })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.03
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(24, 1, 0.01, 6)
  const orbit = new OrbitControls(camera, canvas)
  orbit.enablePan = false
  orbit.enableDamping = true
  orbit.dampingFactor = 0.095
  orbit.rotateSpeed = 0.45
  orbit.zoomSpeed = 0.5
  orbit.minAzimuthAngle = -0.58
  orbit.maxAzimuthAngle = 0.58
  orbit.minPolarAngle = Math.PI / 2 - 0.48
  orbit.maxPolarAngle = Math.PI / 2 + 0.04
  const model = loadRadio()
  const room = studio(scene, renderer, mobile)
  const effects = mobile ? null : desktopEffects(renderer, scene, camera)
  const root = await model
  scene.add(root)
  root.traverse((mesh) => {
    if (mesh instanceof T.Mesh) {
      mesh.castShadow = mesh.name !== 'Dial_Glass'
      mesh.receiveShadow = true
    }
  })
  const glass = root.getObjectByName('Dial_Glass') as T.Mesh<T.BufferGeometry, T.Material>
  glass.renderOrder = 3
  glass.material.dispose()
  glass.material = new T.MeshPhysicalMaterial({
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    color: 0x54402b,
    emissive: 0xffe6c6,
    emissiveMap: glassSheen(),
    emissiveIntensity: 0.42,
    roughness: 0.23,
    clearcoat: 0.96,
    clearcoatRoughness: 0.14,
    ior: 1.49,
    envMapIntensity: 1.5,
  })
  const lamp = root.getObjectByName('Pilot_Lamp') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  lamp.material.color.set(0x941707)
  const needle = root.getObjectByName('Needle_VU')!
  const tubes = [-0.044, 0.224].map((x) => {
    const light = new T.PointLight('#ff9c42', 0, 0.095, 1.7)
    light.position.set(x, 0.055, 0.0075)
    scene.add(light)
    return light
  })
  const draw = dialCanvas(root)
  const glow = mobile ? mobileGlow(root, lamp) : null
  const anisotropy = Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy())
  if (scene.background instanceof T.Texture) scene.background.anisotropy = anisotropy
  scene.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    for (const material of [mesh.material].flat()) {
      for (const value of Object.values(material)) {
        if (value instanceof T.Texture) value.anisotropy = anisotropy
      }
    }
  })
  const controls = interactions(root, camera, orbit, canvas, state, toggle, changed)
  const abort = new AbortController()
  const opts = { signal: abort.signal }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const target = new T.Vector3(),
    destination = new T.Vector3()
  const parallax = new T.Vector2(),
    offset = new T.Vector2()
  let view = 0,
    transitioning = false,
    pendingResize = true
  let frameId = 0,
    last = 0,
    disposed = false
  function invalidate() {
    if (!frameId && !disposed && !document.hidden) frameId = requestAnimationFrame(frame)
  }
  function preset(index: number, snap = false) {
    view = index
    const { center, width, height, yaw, tilt } = views[index]
    const fit = camera.aspect < 1 ? width * (index === 0 ? 0.75 : 0.94) : width
    const distance =
      Math.max(fit / camera.aspect, height) / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
    target.copy(center)
    destination.setFromSphericalCoords(distance, Math.PI / 2 - tilt, yaw).add(center)
    orbit.minDistance = 0.085
    orbit.maxDistance = Math.max(distance * 1.2, 1.35)
    transitioning = !snap && !reduced.matches
    if (!transitioning) {
      camera.position.copy(destination)
      orbit.target.copy(target)
      orbit.update()
    }
    invalidate()
  }
  function resize() {
    pendingResize = false
    const width = Math.max(1, canvas.clientWidth)
    const height = Math.max(1, canvas.clientHeight)
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    effects?.resize(canvas.width, canvas.height)
    room.resize(width / height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    preset(view, true)
  }
  window.addEventListener(
    'resize',
    () => {
      pendingResize = true
      invalidate()
    },
    opts,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      last = 0
      if (document.hidden) {
        cancelAnimationFrame(frameId)
        frameId = 0
      } else invalidate()
    },
    opts,
  )
  orbit.addEventListener('start', () => {
    transitioning = false
  })
  orbit.addEventListener('change', invalidate)
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse' && !e.buttons && !reduced.matches) {
        parallax.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5)
        invalidate()
      }
    },
    opts,
  )
  canvas.addEventListener(
    'pointerleave',
    () => {
      parallax.set(0, 0)
      invalidate()
    },
    opts,
  )

  let warmth = 0,
    envelope = 0
  const original = new T.Vector3()
  function frame(now: number) {
    frameId = 0
    if (disposed || document.hidden) return
    if (pendingResize) resize()
    const dt = last ? clamp((now - last) / 1000, 0, 1.2) : 1 / 60
    last = now
    // Knobs rotate about a symmetric silhouette. Only the toggle shadows move.
    if (controls.tick(Math.min(dt, 0.1))) {
      room.key.shadow.needsUpdate = true
      invalidate()
    }
    const { frequency, signal, rms, powered } = read()
    if (transitioning) {
      const f = 1 - Math.exp(-dt * 8)
      camera.position.lerp(destination, f)
      orbit.target.lerp(target, f)
      if (camera.position.distanceTo(destination) < 0.0001) {
        transitioning = false
        camera.position.copy(destination)
        orbit.target.copy(target)
      }
    }
    orbit.update(Math.min(dt, 0.1))
    offset.lerp(parallax, 1 - Math.exp(-dt * 4))
    warmth = clamp(warmth + dt * (powered ? 1 / 1.2 : -2))
    const warm = warmth * warmth * (3 - 2 * warmth)
    const cooling = powered ? 0 : 1 - warm
    const flicker = powered ? 1 - 0.22 * Math.sin(warmth * 39) ** 2 * Math.sin(warmth * Math.PI) : 1
    for (const light of tubes) {
      light.color.setRGB(1, 0.332 * (1 - cooling) ** 2, 0.055 * (1 - cooling) ** 4)
      light.intensity = warm * 0.0026
    }
    lamp.material.emissive.setRGB(1, 0.054 * (1 - cooling), 0.002)
    lamp.material.emissiveIntensity = 0.06 + 4.8 * warm * flicker
    draw(frequency, warm, cooling, powered ? signal : undefined, now / 1000)
    glow?.(warm, flicker)
    envelope = T.MathUtils.damp(envelope, rms, rms > envelope ? 25 : 5, dt)
    const db = 20 * Math.log10(Math.max(envelope, 0.00001) / 0.103)
    const angle = db < 0 ? -58 + 72 * Math.pow(clamp((db + 25) / 25), 2.1) : 14 + 43 * clamp(db / 4)
    needle.rotation.z = -T.MathUtils.degToRad(angle)
    original.copy(camera.position)
    camera.position.x += (offset.x * 0.012) / (view + 1)
    camera.position.y -= (offset.y * 0.009) / (view + 1)
    camera.lookAt(orbit.target)
    if (effects) effects.render(dt, powered, warmth)
    else renderer.render(scene, camera)
    camera.position.copy(original)
    camera.lookAt(orbit.target)
    if (
      powered ||
      warmth ||
      envelope > 0.0001 ||
      transitioning ||
      offset.distanceToSquared(parallax) >= 0.000001
    )
      invalidate()
    if (!frameId) last = 0
  }
  invalidate()
  canvas.dataset.model = root.name
  return {
    invalidate,
    preset,
    stepTuning: controls.stepTuning,
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      abort.abort()
      controls.dispose()
      orbit.dispose()
      disposeTree(scene)
      room.dispose()
      effects?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

function desktopEffects(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
  // HDR renderbuffers can support fewer samples than the WebGL context maximum.
  const gl = renderer.getContext()
  const supported = 'getInternalformatParameter' in gl
    ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
    : null
  const renderTarget = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: supported?.includes(4) ? 4 : supported?.includes(2) ? 2 : 0,
  })
  const composer = new EffectComposer(renderer, renderTarget)
  const bloom = new UnrealBloomPass(new T.Vector2(), 0.14, 0.27, 1.06)
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv;
      uniform sampler2D tDiffuse;
      void main() {
        vec3 col=texture2D(tDiffuse,vUv).rgb;
        vec2 p=vUv-.5;
        float vignette=1.-.67*smoothstep(.06,.48,dot(p,p));
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
        gl_FragColor=vec4(max(vec3(0.),col*vignette+grain*(.0016+.016*sqrt(max(col,vec3(0.))))),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  // Apply tone mapping and sRGB in the final screen pass without a second HDR target.
  finish.needsSwap = false
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(bloom)
  composer.addPass(finish)
  let slowFrames = 0,
    scaled = false
  function sizeBloom() {
    const { width, height } = renderer.domElement
    const bloomScale = Math.min(0.5, 800 / width) * (scaled ? 0.6 : 1)
    bloom.setSize(Math.max(32, width * bloomScale), Math.max(32, height * bloomScale))
  }
  return {
    resize(width: number, height: number) {
      // The composer was created at DPR 1, so use the physical drawing buffer size.
      composer.setSize(width, height)
      slowFrames = 0
      scaled = false
      sizeBloom()
    },
    render(dt: number, powered: boolean, warmth: number) {
      // Reduce only bloom after sustained missed frames. Keep the radio at full resolution.
      if (powered && !scaled && warmth === 1) {
        slowFrames = dt > 0.021 ? slowFrames + 1 : 0
        if (slowFrames === 8) {
          scaled = true
          sizeBloom()
        }
      } else if (!powered && scaled) {
        scaled = false
        sizeBloom()
        slowFrames = 0
      }
      composer.render(dt)
    },
    dispose() {
      for (const pass of composer.passes) pass.dispose()
      // r187 leaves this pass's extraction shader out of its dispose method.
      bloom.materialHighPassFilter.dispose()
      composer.dispose()
    },
  }
}
