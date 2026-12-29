import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Game, direction, point, sites } from '../src/game.ts'

const dt = 1 / 60
const current = (g) => g.heard.at(-1)
const metal = 'Др-р-р…  металл'

test('recorded pump input never brings back the old rattle when the splash expires', () => {
  const log = readFileSync('evidence/v2/episode.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  const g = new Game(),
    keys = new Set(),
    events = [],
    samples = new Map()
  g.emit = (e) => events.push(e)
  g.start()
  let tapped = false,
    tick = 0
  for (const row of log) {
    if (row.kind === 'down') {
      keys.add(row.code)
      if (row.code === 'KeyE') tapped = true
    }
    if (row.kind === 'up') keys.delete(row.code)
    if (row.kind === 'look') g.look(row.x, row.y)
    if (row.kind !== 'frame') continue
    while (tick < Math.round(row.t * 60)) {
      tick++
      g.step(dt, tapped ? new Set([...keys, 'KeyE']) : keys)
      tapped = false
      if (g.time < 85 || g.time > 88) continue
      const cue = current(g)
      samples.set(+g.time.toFixed(3), {
        time: g.time,
        pump: g.pump,
        text: cue?.text,
        until: cue?.until,
        bearing: cue && direction(g.p, cue.at, g.yaw),
      })
    }
  }
  assert.equal(events.length, 229)
  assert.deepEqual(
    JSON.parse(JSON.stringify(events)),
    log.filter((r) => r.kind === 'event').map((r) => r.event),
  )
  const valve = samples.get(85.467)
  assert.equal(valve.pump, false)
  assert.equal(valve.text, metal)
  assert.equal(valve.until, valve.time + 2.6)
  assert.equal(valve.bearing, '↑ впереди')
  const splash = samples.get(86.4)
  assert.equal(splash.text, 'Всплеск')
  assert.equal(splash.until, splash.time + 1.2)
  assert.equal(samples.get(87.2).pump, true)
  assert.equal(samples.get(87.2).text, splash.text)
  const next = samples.get(87.7)
  assert.equal(next.text, 'Тук')
  assert.equal(next.bearing, valve.bearing)
  const gap = [...samples.values()].filter((s) => s.time >= splash.until && s.time < next.time)
  assert.ok(gap.length > 0 && next.time < valve.until)
  for (const sample of gap) assert.equal(sample.text, undefined, `at ${sample.time.toFixed(3)} s`)
})

test('expiry is exclusive, including across pause and a same-tick replacement', () => {
  const g = new Game()
  assert.equal(current(g), undefined)
  g.start(true)
  assert.equal(current(g), undefined)
  g.signal('rattle', metal, sites.pipe, 2.6)
  g.signal('strike', 'Всплеск', point(31.3, 24.34), 1.2)
  const deadline = current(g).until
  g.step(deadline - dt)
  assert.equal(current(g).text, 'Всплеск')
  g.pause(true)
  g.step(3)
  assert.equal(g.time, deadline - dt)
  assert.equal(current(g).text, 'Всплеск')
  g.pause(false)
  g.step(deadline - 0.001 - g.time)
  assert.equal(current(g).text, 'Всплеск')
  g.step(deadline - g.time)
  assert.equal(g.time, deadline)
  assert.equal(current(g)?.text, undefined)
  g.step(dt)
  assert.equal(current(g), undefined)
  g.signal('rattle', metal, sites.pipe, 2.6)
  assert.equal(current(g).text, metal)
})

test('identical knocks renew the caption and a different source changes its bearing', () => {
  const g = new Game()
  g.start(true)
  const right = point(2, 47)
  g.signal('knock', 'Тук', right)
  const first = current(g)
  g.step(0.5)
  g.signal('knock', 'Тук', right)
  assert.equal(current(g).until, first.until + 0.5)
  g.step(first.until - g.time)
  assert.equal(current(g).text, 'Тук')
  assert.equal(direction(g.p, current(g).at, g.yaw), '→ справа')
  const left = point(-2, 47)
  g.signal('knock', 'Тук', left)
  left.x = 2
  assert.equal(direction(g.p, current(g).at, g.yaw), '← слева')
  g.look(Math.PI / 0.0026, 0)
  assert.equal(direction(g.p, current(g).at, g.yaw), '→ справа')
})

test('pump masks the valve and a fresh series restores the real rattle', () => {
  const g = new Game(),
    heard = []
  g.start(true)
  g.p = point(0, 0)
  g.emit = (e) => {
    if (e.kind === 'rattle') heard.push(e)
  }
  for (const pump of [true, false, true, false]) {
    if (g.pump !== pump) g.use('pump')
    const before = heard.length
    for (let i = 0; i < 145; i++) g.step(dt)
    assert.equal(g.motorOn, pump)
    assert.equal(heard.length - before, pump ? 0 : 1)
    assert.equal(current(g).text, pump ? 'Тук  •  тук    •    тук' : metal)
  }
})

test('death clears even unexpired captions on retry at the hatch or generator', () => {
  for (const checkpoint of [false, true]) {
    const g = new Game()
    g.start(checkpoint)
    g.signal('rattle', metal, sites.glass, 2.6)
    g.die('Захват')
    g.step(2.4)
    assert.ok(g.live)
    assert.equal(g.power, checkpoint)
    assert.equal(current(g), undefined)
  }
})

test('entering and launching clear the slot, all three ending sounds get their own captions', () => {
  for (const pair of [false, true]) {
    const g = new Game(),
      taps = []
    g.start(true)
    if (pair) g.crossing = 1
    g.signal('rattle', metal, sites.glass, 2.6)
    g.use('hatch')
    assert.equal(current(g), undefined)
    g.signal('shriek', 'Резкий скрежет', g.beast)
    g.use('launch')
    assert.equal(current(g), undefined)
    g.emit = (e) => {
      if (e.kind === 'knock') taps.push([e.time, current(g).text, current(g).until])
    }
    for (let i = 0; i < 460; i++) g.step(dt)
    const sources = pair ? ['Из кресла', 'Из кресла', 'Из-под пола'] : Array(3).fill('Снаружи')
    assert.deepEqual(
      taps.map(([, text]) => text),
      sources.map((s) => `${s}   •   Тук`),
    )
    for (const [time, , until] of taps) assert.ok(Math.abs(until - time - 1.85) < 0.001)
    assert.equal(g.phase, 'end')
    assert.equal(current(g), undefined)
  }
})
