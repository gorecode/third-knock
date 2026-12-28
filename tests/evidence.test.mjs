import test from 'node:test'
import assert from 'node:assert/strict'
import { checkEpisode, measure, checkView, checkTurn } from '../scripts/verify-v2.mjs'

test('the pump episode requires a single timed strike, a live retreat, and loss of sight in order', () => {
  const events = [
    'use fuse',
    'use generator',
    'use pump',
    'rattle',
    'hunter chase',
    'grip',
    'strike',
    'use pump',
    'hunter search',
    'hunter pump',
  ].map((value, time) => {
    const [kind, text] = value.split(' ')
    return {
      kind: 'event',
      ms: time * 1000,
      event: { kind, text, time: kind === 'strike' ? time + 0.05 : time },
    }
  })
  checkEpisode(events)
  for (const i of [2, 3, 4, 5, 6, 7, 8, 9])
    assert.throws(() => checkEpisode(events.filter((_, index) => i !== index)))
  assert.throws(() => checkEpisode([...events, events[6]]))
  assert.throws(() => checkEpisode([...events, { kind: 'event', event: { kind: 'death' } }]))
  const late = structuredClone(events)
  late[6].event.time += 0.6
  assert.throws(() => checkEpisode(late))
  const swapped = events.slice()
  swapped.splice(5, 2, events[6], events[5])
  assert.throws(() => checkEpisode(swapped))
})
test('fps counts actual frames in a closed-open window and reports interruptions', () => {
  const frames = Array.from({ length: 902 }, (_, i) => ({
    kind: 'frame',
    mode: 'chase',
    run: true,
    water: 0.2,
    ms: 100 + Math.floor(((i - 1) * 1000) / 30),
  }))
  const observed = measure(frames, 100)
  assert.deepEqual(observed.counts, Array(30).fill(30))
  assert.equal(observed.chaseFrames, 900)
  frames[75].mode = 'pump'
  frames[33].water = 0
  frames.splice(1, 30)
  const interrupted = measure(frames, 100)
  assert.equal(interrupted.counts[0], 0)
  assert.equal(interrupted.chaseFrames, 869)
  assert.equal(interrupted.waterFrames, 869)
  assert.throws(() => measure([], 100))
  assert.throws(() => measure(frames.slice(1, 72), 100))
})
test('the comparison rejects a small viewport, an upscaled native capture or an unrecorded retreat', () => {
  const sized = { kind: 'viewport', width: 1280, height: 720, w: 678, h: 382, ms: 100 }
  const log = [
    sized,
    { kind: 'recordStart', ms: 200 },
    { kind: 'event', ms: 252, event: { kind: 'use', text: 'pump' } },
    { kind: 'event', ms: 24103, event: { kind: 'hunter', text: 'pump' } },
    { kind: 'recordEnd', ms: 25101 },
  ]
  assert.equal(checkView(log, false, true), 24901)
  assert.throws(() => checkView(log, true, true))
  assert.throws(() => checkView(log.slice(1), false, true))
  assert.throws(() => checkView(log.slice(0, 4), false, true))
  assert.throws(() => checkView([...log.slice(0, 4), { kind: 'recordEnd', ms: 23000 }], false, true))
  assert.throws(() => checkView([{ ...sized, width: 640 }, ...log.slice(1)], false, true))
  assert.equal(checkView([{ ...sized, w: 1280, h: 720 }], true, false), 0)
})
test('survey angles require a complete free turn at the pump, with the player alive and HUD hidden', () => {
  const keys = ['panel', 'side', 'left', 'back', 'wall']
  const log = keys.map((label, i) => ({
    kind: 'angle',
    label,
    phase: 'live',
    hud: 'hidden',
    p: { x: 26.65, z: 26.67 },
    angle: [2.45, 1.31, 0.18, -0.95, -2.24][i],
  }))
  checkTurn(log)
  assert.throws(() => checkTurn(log.slice(1)))
  for (const override of [{ p: { x: 27.5, z: 24 } }, { angle: 2.45 }, { phase: 'dead' }, { hud: 'normal' }]) {
    assert.throws(() => checkTurn([...log.slice(0, 4), { ...log[4], ...override }]))
  }
})

test('a single empty scene between two good frames fails verification, even with a visible HUD', async () => {
  const { checkFrames } = await import('../scripts/verify-v2.mjs')
  const good = Buffer.from([8, 21, 28, 73])
  const empty = Buffer.from([5, 6, 6, 7])
  assert.equal(checkFrames(Buffer.concat([good, good]), 4), 2)
  assert.throws(() => checkFrames(Buffer.concat([good, empty, good]), 4), /blank scene at frame 1/)
  assert.throws(() => checkFrames(Buffer.alloc(0), 4))
  assert.throws(() => checkFrames(good, 3))
})
