import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { measure } from './verify-v2.mjs'

export function pursuit(log) {
  const header = log[0]
  assert.ok(header?.scenario === 'perf' && !header.record, 'use an unrecorded perf run')
  assert.deepEqual(header.errors, [])
  assert.deepEqual(header.blocked, [])
  const chase = log.find((e) => e.event?.kind === 'hunter' && e.event.text === 'chase')
  assert.ok(chase, 'no chase')
  const start = chase.ms + 100
  const viewport = log.find((e) => e.kind === 'viewport')
  assert.ok(viewport?.width === 1280 && viewport.height === 720 && viewport.ms < start, 'viewport')
  const sample = measure(log, start)
  const frames = log.filter((e) => e.kind === 'frame' && e.ms >= start && e.ms < start + 30000)
  const scales = new Set(
    log.filter((e) => e.kind === 'fps' && e.ms >= start && e.ms < start + 30000).map((e) => e.scale),
  )
  assert.equal(scales.size, 1, 'expected one stable scale')
  const [scale] = scales
  const intervals = frames
    .slice(1)
    .map((f, i) => f.ms - frames[i].ms)
    .sort((a, b) => a - b)
  const bend = frames.filter((f) => Math.hypot(f.x - 19, f.z - 19.71) < 1)
  assert.ok(bend.length > 1, 'missing bend')
  const gaps = bend.slice(1).map((f, i) => f.ms - bend[i].ms)
  return {
    ...sample,
    driver: log.find((e) => e.kind === 'ready').driver,
    scale,
    buffer: [Math.round(scale * 1280), Math.round(scale * 720)],
    mean: +(frames.length / 30).toFixed(2),
    secondsAt30: sample.counts.filter((n) => n >= 30).length,
    worst: Math.min(...sample.counts),
    p95ms: intervals[Math.ceil(intervals.length * 0.95) - 1],
    over100ms: intervals.filter((d) => d > 100).length,
    maxMs: intervals.at(-1),
    bend: { frames: bend.length, maxMs: Math.max(...gaps) },
  }
}
if (import.meta.main) {
  const log = readFileSync(process.argv[2], 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  console.log(JSON.stringify(pursuit(log), null, 2))
}
