import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, point } from '../src/game.ts'
import { warning, nextHUD, profile } from '../src/interface.ts'

test('underwater exit takes priority over a chase and optional text preserves direction', () => {
  const g = new Game()
  g.start(true)
  g.p = point(10, 24)
  g.beast = point(14, 24)
  g.wet = true
  g.mode = 'chase'
  assert.match(warning(g, false), /К воздуху.*справа/)
  g.wet = false
  assert.match(warning(g, false), /шаги.*справа/)
  assert.match(warning(g, true), /преследуют/)
  g.mode = 'search'
  assert.doesNotMatch(warning(g, false), /преследуют|ПОГОНЯ|ИЩЕТ/)
  g.inside = true
  assert.equal(warning(g, true), '')
  assert.equal(nextHUD('normal'), 'detailed')
  assert.equal(nextHUD('detailed'), 'hidden')
  assert.equal(nextHUD('hidden'), 'normal')
})
test('software can opt into native quality without throttling the hardware profile', () => {
  assert.deepEqual(profile('?trace', 'Radeon'), { software: false, scale: 1 })
  assert.equal(profile('?quality=eco', 'Radeon').software, true)
  assert.equal(profile('?quality=full', 'llvmpipe').scale, 1)
  assert.equal(profile('?trace', 'ANGLE SwiftShader').software, true)
})
test('the pump acknowledges the input, then reports motor noise when the handle trips the switch', () => {
  const g = new Game()
  g.start(true)
  assert.equal(g.switching, false)
  assert.equal(g.motorOn, true)
  for (const on of [false, true]) {
    g.use('pump')
    assert.equal(g.switching, true)
    assert.equal(g.motorOn, !on)
    g.time += 0.41
    assert.equal(g.motorOn, !on)
    g.time += 0.04
    assert.equal(g.switching, false)
    assert.equal(g.motorOn, on)
  }
  g.use('pump')
  g.start(false)
  assert.equal(g.motorOn, false)
  assert.equal(g.switching, false)
})
