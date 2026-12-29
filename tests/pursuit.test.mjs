import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pursuit } from '../scripts/pursuit.mjs'

const source = readFileSync('evidence/v2/perf.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))

test('the pursuit report uses the 30 complete seconds after the 100 ms offset including the flooded bend', () => {
  const { start, counts } = JSON.parse(readFileSync('evidence/v2/fps.json'))
  const stats = pursuit(source)
  assert.equal(stats.start, start)
  assert.deepEqual(stats.counts, counts)
  assert.equal(stats.secondsAt30, 2)
  assert.equal(stats.worst, 10)
  assert.equal(stats.scale, 0.53)
  assert.ok(stats.bend.frames > 5)
  const frames = source.filter((f) => f.kind === 'frame' && f.ms >= start && f.ms < start + 30000)
  const gaps = frames
    .slice(1)
    .map((f, i) => f.ms - frames[i].ms)
    .sort((a, b) => a - b)
  assert.equal(stats.p95ms, gaps[Math.ceil(0.95 * gaps.length) - 1])
  assert.equal(stats.over100ms, gaps.filter((d) => d > 100).length)
})

test('incomplete or off-route runs and recordings cannot stand in for a benchmark', () => {
  const keep = (predicate) => source.filter(predicate)
  assert.throws(() => pursuit([]))
  assert.throws(() => pursuit(keep((e) => e.ms < 100000 || !e.ms)), /incomplete/)
  assert.throws(() => pursuit(keep((e) => e.event?.text !== 'chase')), /chase/)
  assert.throws(() => pursuit(keep((e) => e.kind !== 'viewport')), /viewport/)
  assert.throws(() => pursuit(keep((e) => e.kind !== 'fps')), /scale/)
  assert.throws(
    () => pursuit(keep((e) => e.kind !== 'frame' || e.x < 18 || e.x > 20 || e.z < 18 || e.z > 22)),
    /bend/,
  )
  assert.throws(() => pursuit([{ ...source[0], record: true }, ...source.slice(1)]), /record/)
})
