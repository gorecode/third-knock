import { readFileSync as file, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pursuit } from '../../scripts/pursuit.mjs'

const read = (path) => file(path, 'utf8').trim().split('\n').map(JSON.parse)
function inspect(log) {
  const start = log.find((e) => e.event?.kind === 'hunter' && e.event.text === 'chase').ms + 100
  const frames = log.filter((e) => e.kind === 'frame' && e.ms >= start && e.ms < start + 30000)
  const strike = log.findIndex((e) => e.event?.kind === 'strike')
  assert.ok(strike > 0, 'missing strike')
  const hit = log[strike].ms
  const i = frames.indexOf(log.slice(strike + 1).find((e) => e.kind === 'frame'))
  assert.ok(i > 0 && i < frames.length - 1)
  const gap = frames[i].ms - frames[i - 1].ms
  const intervals = frames.slice(1).map((f, j) => f.ms - frames[j].ms)
  const nearby = intervals
    .filter((d, j) => j !== i - 1 && Math.abs(frames[j + 1].ms - hit) < 1000)
    .sort((a, b) => a - b)
  assert.ok(nearby.length > 0)
  const prior = (row) => log.slice(0, log.indexOf(row)).findLast((e) => e.kind === 'frame')
  const release = log.find(
    (e) => e.kind === 'up' && e.code === 'KeyS' && Math.hypot(prior(e).x - 19, prior(e).z - 9) < 0.6,
  )
  const resume = log.find((e) => e.kind === 'down' && e.code === 'KeyS' && e.ms > release?.ms)
  const initial = log.find((e) => e.kind === 'frame')
  const outcome = log.find((e) => e.event?.kind === 'death')
  return {
    ready: log.find((e) => e.kind === 'ready').ms,
    clickToFrame: Math.round(initial.ms - log.find((e) => e.kind === 'click').ms),
    strikeAt: hit - start,
    gap,
    afterEvent: frames[i].ms - hit,
    peak: Math.max(...intervals),
    local: nearby[Math.floor(nearby.length / 2)],
    turnTicks: resume ? Math.round((prior(resume).t - prior(release).t) * 60) : null,
    death: outcome?.event.time,
  }
}
export function summary(name) {
  const log = read(name + '/perf.jsonl')
  const result = inspect(log)
  const raw = name + '/fps.json'
  if (existsSync(raw)) {
    const perf = pursuit(log)
    assert.equal(result.death, undefined)
    const saved = JSON.parse(file(raw, 'utf8'))
    assert.deepEqual(
      saved,
      Object.hasOwn(saved, 'mean')
        ? perf
        : {
            start: perf.start,
            counts: perf.counts,
            chaseFrames: perf.chaseFrames,
            waterFrames: perf.waterFrames,
          },
    )
    Object.assign(result, perf)
  } else assert.ok(result.death, 'incomplete run without death')
  return result
}
if (import.meta.main) {
  const names = process.argv.slice(2)
  assert.ok(names.length)
  const rows = names.map((name) => [name.split('/').at(-1), summary(name)])
  console.log(JSON.stringify(Object.fromEntries(rows), null, 2))
}
