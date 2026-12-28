import { bearing, distance, sites, type Event, type Game, type Point } from './game.ts'
import { rand } from './material.ts'
export class Sound {
  ctx = new AudioContext()
  mix = this.ctx.createGain()
  noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 3, this.ctx.sampleRate)
  motor = this.ctx.createGain()
  motorPan = this.ctx.createStereoPanner()
  breathing = this.ctx.createGain()
  filter = this.ctx.createBiquadFilter()
  echo = this.ctx.createDelay()
  rumble = this.ctx.createGain()
  constructor() {
    const c = this.ctx
    this.mix.gain.value = 0.44
    this.mix.connect(this.filter).connect(c.destination)
    this.echo.delayTime.value = 0.193
    const damp = c.createGain()
    damp.gain.value = 0.26
    this.mix.connect(this.echo).connect(damp).connect(this.filter)
    damp.connect(this.echo)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = rand() * 2 - 1
    const loop = (output: AudioNode, f: number, q: number) => {
      const node = c.createBufferSource(),
        bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f
      bp.Q.value = q
      node.buffer = this.noise
      node.loop = true
      node.connect(bp).connect(output)
      node.start()
    }
    loop(this.breathing, 826, 0.85)
    this.breathing.connect(this.mix)
    loop(this.motor, 293, 2.4)
    loop(this.motor, 92, 1.9)
    this.motor.connect(this.motorPan).connect(this.mix)
    loop(this.rumble, 61, 1.8)
    this.rumble.connect(this.mix)
    for (const f of [48, 49.8, 96.3]) {
      const hum = c.createOscillator(),
        gain = c.createGain()
      hum.frequency.value = f
      gain.gain.value = 0.129
      hum.connect(gain).connect(this.motor)
      hum.start()
    }
    this.motor.gain.value = this.rumble.gain.value = this.breathing.gain.value = 0
  }
  pos(g: Game, q: Point) {
    return Math.sin(bearing(g.p, q, g.yaw))
  }
  update(g: Game) {
    const t = this.ctx.currentTime
    const volume = g.inside ? 0.08 : 1
    this.motor.gain.setTargetAtTime(
      g.motorOn
        ? volume *
            (0.7 + 1.35 / (1 + distance(g.p, sites.pump) * 0.113)) *
            (0.92 + 0.08 * Math.sin(g.time * 14))
        : 0,
      t,
      0.17,
    )
    this.motorPan.pan.setTargetAtTime(this.pos(g, sites.pump) * 0.61, t, 0.1)
    this.rumble.gain.setTargetAtTime(g.phase === 'ascent' ? 1.8 : 0.27, t, 0.15)
    this.filter.frequency.setTargetAtTime(g.wet ? 510 : 15000, t, 0.082)
    const b = Math.sin(g.time * (g.running || g.air < 36 ? 3.7 : 1.55))
    this.breathing.gain.setTargetAtTime(
      (g.phase === 'live' ? 0.12 : 0.026) * Math.abs(b) ** 1.5 * (b > 0 ? 1 : 0.5),
      t,
      0.08,
    )
  }
  play(e: Event, g: Game) {
    const c = this.ctx,
      pan = c.createStereoPanner(),
      t = c.currentTime
    const d = e.at ? distance(e.at, g.p) : 0
    pan.pan.value = e.at && d > 0.2 ? this.pos(g, e.at) * 0.88 : 0
    pan.connect(this.mix)
    const amp = 1 / (1 + d * 0.074)
    const hit = (f: number, end: number, strength: number, duration: number, delay = 0, hiss = false) => {
      const gain = c.createGain(),
        start = t + delay
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(amp * strength, start + 0.007)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      gain.connect(pan)
      const ease = (param: AudioParam) => {
        param.setValueAtTime(f, start)
        param.exponentialRampToValueAtTime(end, start + duration)
      }
      if (hiss) {
        const src = c.createBufferSource(),
          bp = c.createBiquadFilter()
        src.buffer = this.noise
        bp.type = 'bandpass'
        bp.Q.value = 1.3
        ease(bp.frequency)
        src.connect(bp).connect(gain)
        src.start(start, rand())
        src.stop(start + duration)
      } else {
        const osc = c.createOscillator()
        ease(osc.frequency)
        osc.connect(gain)
        osc.start(start)
        osc.stop(start + duration)
      }
    }
    switch (e.kind) {
      case 'knock':
        hit(231, 105, 1.1, 0.42)
        hit(737, 687, 0.43, 0.25)
        hit(1748, 1632, 0.26, 0.38)
        hit(3100, 225, 1, 0.12, 0, true)
        break
      case 'rattle':
        for (let i = 0; i < 8; i++) {
          hit(1860, 1643, 0.22, 0.07, i * 0.06)
          hit(3320, 2300, 0.85, 0.063, i * 0.06, true)
        }
        break
      case 'step':
        hit(84, 39, 0.32, 0.19)
        hit(e.text === 'steel' ? 1570 : 784, 324, g.running ? 0.7 : 0.34, 0.36, 0, true)
        if (e.text === 'splash') hit(280, 1854, g.running ? 0.99 : 0.34, 0.47, 0.03, true)
        break
      case 'grip':
        hit(270, 61, 0.64, 0.59)
        hit(2100, 455, 1.1, 0.64, 0.022, true)
        hit(610, 481, 0.12, 0.88, 0.11)
        break
      case 'strike':
        hit(142, 31, 1.94, 0.76)
        hit(956, 75, 1.58, 0.51, 0, true)
        hit(302, 1328, 1.28, 0.88, 0.04, true)
        hit(2325, 870, 0.74, 1.37, 0.11, true)
        break
      case 'shriek':
        hit(680, 87, 1.66, 1.6, 0, true)
        hit(119, 56, 0.63, 1.8)
        hit(1603, 187, 0.17, 0.85)
        break
      case 'death':
      case 'blackout':
      case 'dive':
        hit(137, 29, 0.95, 0.98)
        hit(438, 61, 0.96, 1.1, 0, true)
        break
      case 'ring':
      case 'use':
      case 'surface':
        hit(743, 285, 0.23, 0.33)
        hit(931, 125, 0.86, 0.54, 0.01, true)
        break
    }
  }
}
