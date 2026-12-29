import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// The archived replay's C slot loads the current dist.
const read = (file) => readFileSync(file, 'utf8')
const expected = read('evidence/v3/timeline.tsv').trimEnd().split('\n').slice(1)
assert.equal(expected.length, 360)
for (const mode of ['normal', 'detailed']) {
  const { frames, events, actual, errors } = JSON.parse(read(`${process.argv[2]}/C-${mode}/result.json`))
  assert.deepEqual(errors, [])
  assert.equal(actual.length, 113)
  assert.equal(events.length, 203)
  assert.equal(frames.length, expected.length)
  for (const [index, f] of frames.entries()) {
    const [tick, , , , , caption, normal, detailed, hint] = expected[index].split('\t')
    assert.ok(f.hud)
    assert.equal(f.state.hud, mode)
    assert.equal(f.tick, Number(tick))
    assert.equal(f.caption, caption)
    assert.equal(f.warning, mode === 'normal' ? normal : detailed)
    assert.equal(f.message || '-', hint)
  }
  console.log(mode, frames.length, 'HUD samples match the C timeline')
}
