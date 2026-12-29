import { clamp, stations, type RadioState, type Toggle } from '../state'

function tuned(state: RadioState, time: number) {
  const wander = state.Power && state.Drift ? 0.13 * Math.sin(time * 0.23) + 0.045 * Math.sin(time * 0.67) : 0
  return clamp(state.Tuning + wander, 3, 18)
}

function target(param: AudioParam, value: number, now: number, tau = 0.035) {
  param.setTargetAtTime(value, now, tau)
}

export class DspEngine {
  static readonly recordingFormat =
    typeof MediaRecorder === 'undefined'
      ? undefined
      : ['audio/webm;codecs=opus', 'audio/webm'].find((type) => MediaRecorder.isTypeSupported(type))

  private readonly ctx = new AudioContext()
  private readonly mix = this.ctx.createGain()
  private readonly channels = stations.map(() => {
    const channel = this.ctx.createGain()
    channel.gain.value = 0
    channel.connect(this.mix)
    return channel
  })
  private readonly tone = this.filter(this.mix, 'lowpass', 8500, 0.55)
  private readonly high = this.filter(this.tone, 'highpass', 30, 0.7)
  private readonly peak = this.filter(this.high, 'peaking', 860, 1.25)
  private readonly low = this.filter(this.peak, 'lowpass', 17500, 0.72)
  private readonly stereo = this.gain(this.low, 1)
  private readonly mono = this.gain(this.low, 0)
  private readonly tube = this.ctx.createWaveShaper()
  private readonly power = this.gain(this.tube, 0)
  private readonly sleepGain = this.gain(this.power, 1)
  private readonly volume = this.gain(this.sleepGain, 0)
  private readonly analyser = this.ctx.createAnalyser()
  private readonly limiter = this.ctx.createDynamicsCompressor()
  private readonly capture = this.ctx.createMediaStreamDestination()
  private readonly sweep = this.oscillator('sine', 390)
  private readonly whistle = this.gain(this.sweep, 0)
  private readonly chime = this.ctx.createGain()
  private readonly thunder = this.ctx.createGain()
  private readonly friction = this.ctx.createGain()
  private readonly samples = new Float32Array(1024)
  private readonly reading = { frequency: 0, rms: 0, powered: false, signal: this.samples }
  private readonly clickNoise = this.noise('white', 0.06)
  private readonly timer: number
  private previous?: RadioState
  private lastFrequency = NaN
  private lastTime = 0
  private recorder?: MediaRecorder
  private stopTimer?: number

  constructor(private readonly state: RadioState) {
    const [rain, train, droneChannel, vinyl, phantomChannel, radio] = this.channels
    const ghost = this.fading(droneChannel, 23, 37, 720)
    const broadcast = this.fading(phantomChannel, 17, 31, 2650)
    const pink = this.noise('pink', 7.19)
    const brown = this.noise('brown', 9.31)
    const white = this.noise('white', 8.77)

    const air = this.filter(this.loop(pink), 'bandpass', 1850, 0.52)
    this.modulate(air.frequency, 0.16, 500)
    this.pan(this.gain(air, 0.75), -0.24).connect(rain)
    const wind = this.filter(this.loop(brown), 'bandpass', 325, 1.05)
    this.modulate(wind.frequency, 0.073, 180)
    this.pan(this.gain(wind, 0.64), 0.25).connect(rain)
    this.gain(this.filter(this.loop(white), 'highpass', 5300, 0.7), 0.034).connect(rain)

    const rumble = this.filter(this.loop(brown), 'lowpass', 210, 0.9)
    this.modulate(rumble.frequency, 0.095, 50)
    this.gain(rumble, 0.59).connect(train)
    const rails = this.filter(this.loop(pink), 'bandpass', 498, 1.1)
    const seams = this.gain(rails, 0.16)
    const pulse = this.buffer(1.41, (t) => {
      const p = t % 0.705
      return 1.9 * Math.exp(-p * 32) + (p > 0.14 ? 1.55 * Math.exp(-(p - 0.14) * 42) : 0)
    })
    this.loop(pulse).connect(seams.gain)
    seams.connect(train)
    this.gain(this.oscillator('sine', 55), 0.027).connect(train)

    const verb = this.ctx.createConvolver()
    const impulse = this.ctx.createBuffer(2, this.ctx.sampleRate * 3.5, this.ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel)
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3)
    }
    verb.buffer = impulse
    this.gain(verb, 0.95).connect(ghost)
    for (const [i, f] of [73.42, 110.12, 146.83, 147.22, 219.84, 293.7, 440.5].entries()) {
      const voice = this.oscillator(i === 1 ? 'triangle' : 'sine', f)
      this.modulate(voice.frequency, 0.025 + i * 0.009, 0.26)
      const amplitude = i < 4 ? 0.062 : 0.023
      const g = this.gain(voice, amplitude)
      this.modulate(g.gain, 0.074 + i * 0.019, amplitude * 0.74)
      g.connect(verb)
      this.pan(g, i === 0 ? 0 : i % 2 ? -0.18 : 0.18).connect(ghost)
    }

    const dust = this.buffer(12.49, () =>
      Math.random() < 0.00046 ? Math.sign(Math.random() - 0.5) * Math.pow(Math.random(), 3) : 0,
    )
    const pops = this.filter(this.loop(dust), 'lowpass', 4900, 0.85)
    this.gain(pops, 2.9).connect(vinyl)
    this.gain(this.filter(this.loop(pink), 'highpass', 1300, 0.65), 0.45).connect(vinyl)
    this.gain(this.oscillator('sine', 59.94), 0.013).connect(vinyl)

    const band = this.filter(this.loop(white), 'bandpass', 1540, 1.5)
    this.modulate(band.frequency, 0.27, 300)
    this.gain(band, 0.47).connect(radio)
    const carrier = this.oscillator('sine', 825)
    this.modulate(carrier.frequency, 0.077, 575)
    this.gain(carrier, 0.018).connect(radio)
    this.whistle.connect(this.mix)
    this.friction.gain.value = 0
    this.filter(this.loop(pink), 'bandpass', 1180, 0.68).connect(this.friction)
    this.friction.connect(this.mix)

    // A softly keyed Morse beacon and unvoiced formants through one narrow receiver.
    const receiver = this.ctx.createGain()
    const cut = this.filter(receiver, 'highpass', 300, 0.72)
    this.filter(cut, 'lowpass', 3000, 0.75).connect(broadcast)
    this.gain(band, 0.26).connect(receiver)
    const code = '... --- ...   -. -...   -.-. --.-'
    const units =
      [...code].map((c) => (c === '.' ? '10' : c === '-' ? '1110' : '00')).join('') + '000000000000000'
    const key = this.buffer(units.length * 0.104, (t) => {
      const u = t / 0.104
      const i = Math.floor(u)
      if (units[i] !== '1') return 0
      const attack = units[i - 1] === '1' ? 1 : (u - i) * 15
      const release = units[i + 1] === '1' ? 1 : (1 - u + i) * 15
      return 0.092 * clamp(Math.min(attack, release))
    })
    const beacon = this.oscillator('sine', 720)
    this.modulate(beacon.frequency, 0.12, 13)
    const keyed = this.gain(beacon, 0)
    this.loop(key).connect(keyed.gain)
    keyed.connect(receiver)
    const breath = this.loop(white)
    const whisper = this.ctx.createGain()
    for (const [i, f] of [510, 1120, 2220].entries()) {
      const formant = this.filter(breath, 'bandpass', f, 9 + i)
      this.modulate(formant.frequency, 0.65 + i * 0.29, 160 + i * 95)
      formant.connect(whisper)
    }
    const syllables = this.gain(whisper, 0)
    this.loop(
      this.buffer(
        6.7,
        (t) =>
          0.63 *
          Math.pow(Math.max(0, Math.sin(2 * t) + 0.24), 2) *
          (0.6 + 0.4 * Math.sin(16 * t + Math.sin(6 * t) * 2)),
      ),
    ).connect(syllables.gain)
    syllables.connect(receiver)

    this.hiddenSignals()

    // Explicit single-channel mixing averages L and R before the cabinet resonance reaches the tube.
    this.mono.channelCountMode = 'explicit'
    this.mono.channelCount = 1
    this.mono.connect(this.tube)
    this.stereo.connect(this.tube)
    this.gain(this.oscillator('sine', 50), 0.0024).connect(this.tube)
    this.gain(this.oscillator('sine', 100), 0.00065).connect(this.tube)
    this.tube.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1
      return 0.8 * Math.tanh(1.3 * x + 0.065 * x * x)
    })
    this.tube.oversample = '2x'
    this.volume.connect(this.limiter)
    this.limiter.threshold.value = -11
    this.limiter.knee.value = 9
    this.limiter.ratio.value = 6
    this.analyser.fftSize = this.samples.length
    this.limiter.connect(this.analyser)
    this.analyser.connect(this.ctx.destination)
    this.analyser.connect(this.capture)
    this.sync()
    // Keep reception drifting while the tab is hidden and RAF is suspended.
    this.timer = window.setInterval(() => {
      if (document.hidden && this.state.Power && this.state.Drift) this.sync()
    }, 100)
  }

  private hiddenSignals() {
    this.chime.gain.value = this.thunder.gain.value = 0
    this.chime.connect(this.mix)
    this.thunder.connect(this.mix)
    const phrase = [659.26, 493.88, 587.33, 493.88, 739.99]
    this.loop(
      this.buffer(5.4, (t) => {
        const hz = phrase[Math.floor(t / 0.58)]
        if (!hz) return 0
        const time = t % 0.58
        const phase = 2 * Math.PI * hz * time
        const strike = clamp(time * 180) * Math.exp(-time * 7) * clamp((0.58 - time) * 30)
        return strike * (Math.sin(phase) + 0.24 * Math.sin(phase * 2.003))
      }),
    ).connect(this.chime)

    const storm = this.filter(this.loop(this.noise('brown', 8.3)), 'lowpass', 179, 1.1)
    const roll = this.gain(storm, 0)
    this.loop(
      this.buffer(10.7, (t) => {
        const swell = (start: number, decay: number) => {
          const elapsed = Math.max(0, t - start)
          return (1 - Math.exp(-elapsed * 12)) * Math.exp(-elapsed * decay)
        }
        return (swell(0, 0.84) + 0.8 * swell(0.72, 0.75) + 0.6 * swell(2.3, 0.6)) * clamp(10.7 - t)
      }),
    ).connect(roll.gain)
    roll.connect(this.thunder)
  }

  private gain(input: AudioNode, level: number) {
    const gain = this.ctx.createGain()
    gain.gain.value = level
    input.connect(gain)
    return gain
  }
  private filter(input: AudioNode, type: BiquadFilterType, hz: number, q: number) {
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    input.connect(filter)
    return filter
  }
  private oscillator(type: OscillatorType, hz: number) {
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.value = hz
    osc.start()
    return osc
  }
  private modulate(param: AudioParam, hz: number, depth: number) {
    this.gain(this.oscillator('sine', hz), depth).connect(param)
  }
  private pan(input: AudioNode, position: number) {
    const panner = this.ctx.createStereoPanner()
    panner.pan.value = position
    input.connect(panner)
    return panner
  }

  // Two independent fades beat against each other. A weak signal loses treble first.
  private fading(channel: GainNode, period: number, secondary: number, cutoff: number) {
    const fade = this.ctx.createGain()
    fade.gain.value = 0.93
    const highCut = this.filter(fade, 'lowpass', cutoff, 0.65)
    highCut.connect(channel)
    for (const [seconds, depth] of [
      [period, 0.14],
      [secondary, 0.09],
    ]) {
      const lfo = this.oscillator('sine', 1 / seconds)
      this.gain(lfo, depth).connect(fade.gain)
      this.gain(lfo, cutoff * depth * 2.5).connect(highCut.frequency)
    }
    return fade
  }

  private buffer(seconds: number, sample: (t: number) => number) {
    const b = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * seconds), this.ctx.sampleRate)
    const data = b.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = sample(i / b.sampleRate)
    return b
  }
  private noise(color: 'pink' | 'brown' | 'white', seconds: number) {
    let a = 0,
      b = 0,
      c = 0
    return this.buffer(seconds, (t) => {
      const n = Math.random() * 2 - 1
      const edge = clamp(Math.min(t, seconds - t) * 350)
      if (color === 'white') return n * edge
      if (color === 'brown') return (a = 0.993 * a + 0.043 * n) * edge
      a = 0.99765 * a + n * 0.099046
      b = 0.963 * b + n * 0.2965164
      c = 0.57 * c + n * 1.0526913
      return (a + b + c + n * 0.1848) * 0.12 * edge
    })
  }
  private loop(buffer: AudioBuffer) {
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.start()
    return source
  }

  resume() {
    return this.ctx.resume()
  }

  // Schedule the fade on the audio clock so background tabs can still fall silent.
  sleep(seconds: number) {
    const gain = this.sleepGain.gain
    const now = this.ctx.currentTime
    gain.cancelScheduledValues(now)
    target(gain, 1, now, 0.08)
    if (seconds > 0) {
      const fade = Math.min(seconds, 10)
      target(gain, 0, now + seconds - fade, fade / 8)
    }
  }

  sync() {
    const state = this.state
    const before = this.previous
    const now = this.ctx.currentTime
    if (before?.Power !== state.Power) {
      this.power.gain.cancelScheduledValues(now)
      target(this.power.gain, state.Power ? 1 : 0, now, state.Power ? 0.29 : 0.047)
    }
    if (before?.Volume !== state.Volume) target(this.volume.gain, state.Volume * 1.3, now)
    if (before?.Tone !== state.Tone) target(this.tone.frequency, 450 * Math.pow(37, state.Tone), now)
    if (before?.CabinetEQ !== state.CabinetEQ) {
      target(this.stereo.gain, state.CabinetEQ ? 0 : 1, now)
      target(this.mono.gain, state.CabinetEQ ? 1 : 0, now)
      target(this.high.frequency, state.CabinetEQ ? 106 : 24, now)
      target(this.low.frequency, state.CabinetEQ ? 4380 : 18000, now)
      target(this.peak.gain, state.CabinetEQ ? 4.7 : 0, now)
    }
    if (before && state.Tuning !== before.Tuning) {
      const speed = Math.abs(state.Tuning - before.Tuning) / Math.max(0.016, now - this.lastTime)
      this.friction.gain.cancelScheduledValues(now)
      target(this.friction.gain, 0.075 * clamp((speed - 1.5) / 9), now, 0.035)
      target(this.friction.gain, 0, now + 0.055, 0.11)
    }
    if (!before) this.previous = { ...state }
    else Object.assign(before, state)
    const frequency = tuned(state, now)
    if (frequency !== this.lastFrequency) {
      const speed = Number.isNaN(this.lastFrequency)
        ? 0
        : Math.abs(frequency - this.lastFrequency) / Math.max(0.01, now - this.lastTime)
      const bell = Math.exp(-(((frequency - 11.11) / 0.026) ** 2))
      const storm = Math.exp(-(((frequency - 4.85) / 0.055) ** 2))
      target(this.chime.gain, 0.076 * bell, now)
      target(this.thunder.gain, 0.86 * storm, now)
      const background = 1 - 0.55 * Math.max(bell, storm)
      let reception = 0
      // Static is the last channel, so its noise floor includes all the station peaks.
      for (let i = 0; i < stations.length; i++) {
        const d = Math.abs(stations[i].mhz - frequency)
        const level = 1 / (1 + (d / 0.52) ** 2)
        reception = Math.max(reception, level)
        const staticBed = i === stations.length - 1 ? (1 - reception) * 0.52 + 0.013 : 0
        target(this.channels[i].gain, (level + staticBed) * background, now, 0.06)
      }
      target(this.sweep.frequency, 205 + clamp(speed * 80, 0, 1800), now, 0.025)
      this.whistle.gain.cancelScheduledValues(now)
      target(this.whistle.gain, clamp(speed * 0.004, 0, 0.04), now, 0.018)
      target(this.whistle.gain, 0, now + 0.042, 0.069)
      this.lastFrequency = frequency
    }
    this.lastTime = now
    return frequency
  }

  read() {
    const reading = this.reading
    reading.frequency = this.sync()
    reading.powered = this.state.Power
    reading.rms = 0
    if (reading.powered) {
      this.analyser.getFloatTimeDomainData(this.samples)
      let sum = 0
      for (let i = 0; i < this.samples.length; i++) sum += this.samples[i] ** 2
      reading.rms = Math.sqrt(sum / this.samples.length)
    }
    return reading
  }

  clack(key: Toggle) {
    const now = this.ctx.currentTime
    const relay = key === 'Power'
    const strikes = relay
      ? [
          [0, 620, 0.68],
          [0.039, 310, 0.85],
        ]
      : [
          [0, 2800, 0.28],
          [0.014, 1570, 0.24],
        ]
    for (const [delay, hz, level] of strikes) {
      const source = this.ctx.createBufferSource()
      source.buffer = this.clickNoise
      const hit = this.gain(this.filter(source, 'bandpass', hz, 1.2), level)
      target(hit.gain, 0, now + delay, relay ? 0.013 : 0.005)
      hit.connect(this.limiter)
      source.start(now + delay)
      source.onended = () => hit.disconnect()
    }
    if (relay) {
      const armature = this.oscillator('sine', 154)
      target(armature.frequency, 74, now, 0.015)
      const knock = this.gain(armature, 0.145)
      target(knock.gain, 0, now, 0.024)
      knock.connect(this.limiter)
      armature.stop(now + 0.18)
      armature.onended = () => knock.disconnect()
    }
  }

  record(done: (success: boolean) => void) {
    const mimeType = DspEngine.recordingFormat
    if (!mimeType) throw new Error('WebM audio recording unavailable')
    const recorder = new MediaRecorder(this.capture.stream, { mimeType })
    this.recorder = recorder
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data)
    }
    let failed = false
    recorder.onerror = () => {
      failed = true
    }
    recorder.onstop = () => {
      clearTimeout(this.stopTimer)
      this.recorder = undefined
      if (!failed && parts.length) {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob(parts, { type: mimeType }))
        link.download = 'NightBand-' + this.state.Tuning.toFixed(2) + 'MHz.webm'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      }
      done(!failed && parts.length > 0)
    }
    recorder.start()
    this.stopTimer = window.setTimeout(() => this.stopRecording(), 60000)
  }
  stopRecording() {
    if (this.recorder?.state === 'recording') this.recorder.stop()
  }
  dispose() {
    clearInterval(this.timer)
    this.stopRecording()
    this.analyser.disconnect()
    this.limiter.disconnect()
    this.capture.stream.getTracks().forEach((t) => t.stop())
    void this.ctx.close()
  }
}
