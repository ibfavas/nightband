export const stations = [
  { mhz: 4.2, name: 'Rain & Wind', label: 'RAIN' },
  { mhz: 6.35, name: 'Night Train', label: 'TRAIN' },
  { mhz: 8.8, name: 'Ghost Drones', label: 'GHOST' },
  { mhz: 11.2, name: 'Vinyl Crackle', label: 'VINYL' },
  { mhz: 13.75, name: 'Phantom Broadcasts', label: 'PHANTOM' },
  { mhz: 16.6, name: 'Shortwave Static', label: 'STATIC' },
] as const

export const knobs = ['Tuning', 'Volume', 'Tone'] as const
export const switches = ['Power', 'CabinetEQ', 'Drift'] as const
export type Knob = (typeof knobs)[number]
export type Toggle = (typeof switches)[number]
export type RadioState = Record<Knob, number> & Record<Toggle, boolean>
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const limits = { Tuning: [3, 18], Volume: [0, 1], Tone: [0, 1] } as const

export function readState(): RadioState {
  const params = new URLSearchParams(location.hash.slice(1))
  const state: RadioState = {
    Tuning: 8.8,
    Volume: 0.52,
    Tone: 0.57,
    Power: false,
    CabinetEQ: true,
    Drift: false,
  }
  for (const key of knobs) {
    const value = params.get(key)
    if (value && Number.isFinite(+value)) {
      const [lo, hi] = limits[key]
      state[key] = clamp(+value, lo, hi)
    }
  }
  for (const key of switches) {
    if (params.has(key)) state[key] = params.get(key) === '1'
  }
  return state
}

export function saveState(state: RadioState) {
  const params = new URLSearchParams()
  for (const key of knobs) params.set(key, String(+state[key].toFixed(4)))
  for (const key of switches) params.set(key, state[key] ? '1' : '0')
  history.replaceState(null, '', '#' + params)
}
