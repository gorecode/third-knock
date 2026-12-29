import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const out = process.env.OUT || '.scratch/c'
function capture(name) {
  const data = JSON.parse(readFileSync(`${out}/${name}/result.json`, 'utf8'))
  assert.deepEqual(data.errors, [])
  assert.equal(data.actual.length, 113)
  assert.equal(data.events.length, 203)
  assert.equal(data.frames.length, 360)
  assert.equal(data.frames.filter((r) => r.frame !== undefined).length, 144)
  return data
}

const b = capture('B-normal')
const c = capture('C-normal')
const bd = capture('B-detailed')
const cd = capture('C-detailed')
for (const run of [c, bd, cd]) {
  assert.deepEqual(run.actual, b.actual)
  assert.deepEqual(run.events, b.events)
}

const changes = []
console.log('tick\ttime_s\tframe_24fps\tevents\tB\tC\twarning_normal\twarning_detailed\tmessage')
for (const [i, before] of b.frames.entries()) {
  const { tick, state, frame, warning, caption, message } = before
  const after = c.frames[i]
  const detailed = bd.frames[i]
  assert.equal(tick, 5010 + i)
  assert.ok(before.hud && state.hud === 'normal')
  assert.deepEqual(after, { ...before, caption: after.caption })
  assert.deepEqual(detailed, { ...before, state: { ...state, hud: 'detailed' }, warning: detailed.warning })
  assert.deepEqual(cd.frames[i], { ...detailed, caption: after.caption })
  if (caption !== after.caption) {
    changes.push(tick)
    assert.equal(caption, 'Др-р-р… металл ↑ впереди')
    assert.equal(after.caption, tick === 5257 ? 'Капли с труб ↗ справа' : 'Ровный гул → справа')
    assert.equal(warning, 'Тяжёлые шаги ↗ справа')
    assert.equal(detailed.warning, 'Вас преследуют ↗ справа')
  }
  if (tick === 5128) assert.equal(caption, 'Др-р-р… металл ↑ впереди')
  if (tick === 5184 || tick === 5256) assert.equal(caption, 'Всплеск ↑ впереди')
  if (tick === 5262) assert.equal(caption, 'Тук ↑ впереди')
  const events = b.events
    .filter((e) => Math.round(e.time * 60) === tick)
    .map((e) => [e.kind, e.text].join(' ').trim())
    .join(' | ')
  console.log(
    [
      tick,
      state.time,
      frame ?? '',
      events,
      caption,
      after.caption,
      warning,
      detailed.warning,
      message || '-',
    ].join('\t'),
  )
}
assert.deepEqual(changes, [5257, 5258, 5259, 5260, 5261])
