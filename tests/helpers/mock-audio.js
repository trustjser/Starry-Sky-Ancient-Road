export class MockParam {
  constructor(initial = 0) {
    this.value = initial
    this.events = []
  }
  setValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'set', v, t })
  }
  linearRampToValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'linear', v, t })
  }
  exponentialRampToValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'exp', v, t })
  }
  setTargetAtTime(v, t, tc) {
    this.value = v
    this.events.push({ op: 'target', v, t, tc })
  }
  setValueCurveAtTime(values, t, dur) {
    this.value = values[values.length - 1]
    this.events.push({ op: 'curve', len: values.length, t, dur })
  }
  cancelScheduledValues(t) {
    this.events.push({ op: 'cancel', t })
  }
  cancelAndHoldAtTime(t) {
    this.events.push({ op: 'hold', t })
  }
}

class MockNode {
  constructor(kind) {
    this.kind = kind
    this.connections = []
    this.disconnected = false
  }
  connect(dest) {
    this.connections.push(dest)
    return dest
  }
  disconnect() {
    this.disconnected = true
  }
}

export class MockAudioBuffer {
  constructor(channels, length, sampleRate) {
    this.numberOfChannels = channels
    this.length = length
    this.sampleRate = sampleRate
    this.duration = length / sampleRate
    this._data = Array.from({ length: channels }, () => new Float32Array(length))
  }
  getChannelData(c) {
    return this._data[c]
  }
}

export class MockAudioContext {
  constructor({ sampleRate = 48000, state = 'running', decodeDelayMs = 0, failDecode = new Set() } = {}) {
    this.sampleRate = sampleRate
    this.state = state
    this.currentTime = 1.0
    this.destination = new MockNode('destination')
    this.onstatechange = null
    this.closed = false
    this.nodes = []
    this.sources = []
    this.oscillators = []
    this.decodedBuffers = []
    this._decodeDelayMs = decodeDelayMs
    this._failDecode = failDecode
  }

  advance(sec) {
    this.currentTime += sec
  }

  resume() {
    this.state = 'running'
    if (this.onstatechange) this.onstatechange()
    return Promise.resolve()
  }

  close() {
    this.closed = true
    this.state = 'closed'
    return Promise.resolve()
  }

  createBuffer(channels, length, sampleRate) {
    return new MockAudioBuffer(channels, length, sampleRate)
  }

  createGain() {
    const n = Object.assign(new MockNode('gain'), { gain: new MockParam(1) })
    this.nodes.push(n)
    return n
  }

  createBiquadFilter() {
    const n = Object.assign(new MockNode('biquad'), {
      type: 'lowpass',
      frequency: new MockParam(350),
      Q: new MockParam(1),
      gain: new MockParam(0),
    })
    this.nodes.push(n)
    return n
  }

  createConvolver() {
    const n = Object.assign(new MockNode('convolver'), { buffer: null })
    this.nodes.push(n)
    return n
  }

  createDynamicsCompressor() {
    const n = Object.assign(new MockNode('compressor'), {
      threshold: new MockParam(-24),
      knee: new MockParam(30),
      ratio: new MockParam(12),
      attack: new MockParam(0.003),
      release: new MockParam(0.25),
    })
    this.nodes.push(n)
    return n
  }

  createWaveShaper() {
    const n = Object.assign(new MockNode('shaper'), { curve: null })
    this.nodes.push(n)
    return n
  }

  createStereoPanner() {
    const n = Object.assign(new MockNode('panner'), { pan: new MockParam(0) })
    this.nodes.push(n)
    return n
  }

  createPeriodicWave(real, imag) {
    return { real, imag }
  }

  createOscillator() {
    const n = Object.assign(new MockNode('osc'), {
      type: 'sine',
      frequency: new MockParam(440),
      detune: new MockParam(0),
      started: null,
      stopped: null,
      setPeriodicWave(w) { this.periodicWave = w },
      start(t = 0) { this.started = t },
      stop(t = 0) { this.stopped = t },
    })
    this.oscillators.push(n)
    this.nodes.push(n)
    return n
  }

  createBufferSource() {
    const n = Object.assign(new MockNode('bufferSource'), {
      buffer: null,
      loop: false,
      playbackRate: new MockParam(1),
      started: null,
      stopped: null,
      onended: null,
      start(t = 0, offset = 0, duration) {
        this.started = { t, offset, duration }
      },
      stop(t = 0) {
        this.stopped = t
      },
    })
    this.sources.push(n)
    this.nodes.push(n)
    return n
  }

  async decodeAudioData(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer)
    const tag = new TextDecoder().decode(bytes)
    if (this._decodeDelayMs > 0) {
      await new Promise(r => setTimeout(r, this._decodeDelayMs))
    }
    if (this._failDecode.has(tag)) throw new Error('decode failed: ' + tag)
    const duration = tag.includes('bgm-intro') ? 11.5
      : tag.includes('bgm-arrival') ? 13.5
      : tag.includes('bgm-') ? 20
      : 0.8
    const buf = new MockAudioBuffer(2, Math.floor(this.sampleRate * duration), this.sampleRate)
    buf.tag = tag
    this.decodedBuffers.push(buf)
    return buf
  }
}
