import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { knobs, switches } from '../state'
import { disposeTree } from './studio'

const required = [
  'Radio_Chassis',
  'Dial_Glass',
  'Dial_Backplate',
  'VU_Backplate',
  'Needle_VU',
  'Pilot_Lamp',
  ...knobs.map((k) => 'Knob_' + k),
  ...switches.map((k) => 'Switch_' + k),
]

export async function loadRadio() {
  const decoder = new DRACOLoader().setDecoderPath({
    js: `${import.meta.env.BASE_URL}draco/draco_wasm_wrapper.js`,
    wasm: `${import.meta.env.BASE_URL}draco/draco_decoder.wasm`,
  })
  try {
    const loader = new GLTFLoader().setDRACOLoader(decoder)
    const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/nightband.glb`)
    for (const name of required) {
      if (!scene.getObjectByName(name)) {
        disposeTree(scene)
        throw new Error('Missing part ' + name)
      }
    }
    scene.name = 'glb'
    return scene
  } catch (error) {
    if (import.meta.env.DEV) console.warn('NightBand using procedural fallback.', error)
    return fallback()
  } finally {
    decoder.dispose()
  }
}

// Same meters, local axes and control origins as the Blender assembly.
function fallback() {
  const root = new T.Group()
  root.name = 'fallback'
  const walnut = new T.MeshStandardMaterial({ color: 0x763b20 })
  const metal = new T.MeshStandardMaterial({ color: 0xc7b69a, metalness: 0.65, roughness: 0.37 })
  const dark = new T.MeshStandardMaterial({ color: 0x231b17, roughness: 0.33 })
  const brass = new T.MeshStandardMaterial({ color: 0xbb8545, metalness: 0.75, roughness: 0.33 })
  function add(
    parent: T.Object3D,
    name: string,
    geom: T.BufferGeometry,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(geom, mat)
    mesh.name = name
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const box = (w: number, h: number, d: number, r = 0.002) => new RoundedBoxGeometry(w, h, d, 2, r)
  const rod = (r: number, d: number) => new T.CylinderGeometry(r, r, d, 48).rotateX(Math.PI / 2)
  const body = add(root, 'Radio_Chassis', box(0.54, 0.25, 0.176, 0.014), walnut, 0, 0, -0.088)
  add(body, '', box(0.506, 0.216, 0.006), metal, 0, 0, 0.09)
  for (const x of [-0.207, 0.207]) add(body, '', box(0.035, 0.015, 0.12), dark, x, -0.1315, 0)
  add(body, '', box(0.168, 0.201, 0.004), dark, -0.156, 0, 0.095)
  for (let i = 0; i < 27; i++)
    add(body, '', new T.BoxGeometry(0.0016, 0.196, 0.003), brass, -0.234 + i * 0.006, 0, 0.098)
  for (const [x, y, w, h] of [
    [0.09, 0.054, 0.3, 0.078],
    [-0.001, -0.03, 0.092, 0.044],
  ]) {
    add(root, '', box(w + 0.011, h + 0.011, 0.006), dark, x, y, 0.007)
    add(
      root,
      x > 0 ? 'Dial_Backplate' : 'VU_Backplate',
      new T.PlaneGeometry(w, h),
      dark.clone(),
      x,
      y,
      0.0102,
    )
  }
  add(root, 'Dial_Glass', new T.PlaneGeometry(0.3, 0.078), dark.clone(), 0.09, 0.054, 0.012)
  add(
    root,
    'Needle_VU',
    new T.BoxGeometry(0.001, 0.033, 0.0005).translate(0, 0.016, 0),
    dark,
    -0.001,
    -0.049,
    0.011,
  )
  add(root, 'Pilot_Lamp', new T.SphereGeometry(0.005), brass.clone(), -0.201, -0.056, 0.013)
  knobs.forEach((key, i) => {
    const r = i ? 0.02 : 0.03
    const k = add(root, 'Knob_' + key, rod(r, 0.023), dark, [0.213, 0.085, 0.146][i], -0.046, 0.017)
    add(k, '', rod(r - 0.001, 0.002), brass, 0, 0, 0.012)
    add(k, '', rod(r - 0.004, 0.002), dark, 0, 0, 0.014)
    add(k, '', box(0.002, 0.01, 0.001), metal, 0, r - 0.008, 0.0155)
  })
  switches.forEach((key, i) => {
    const x = -0.035 + i * 0.038
    add(root, '', rod(0.008, 0.005), brass, x, -0.081, 0.008)
    add(root, 'Switch_' + key, rod(0.0035, 0.022).translate(0, 0, 0.011), metal, x, -0.081, 0.011)
  })
  return root
}
