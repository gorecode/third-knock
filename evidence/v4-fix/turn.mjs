import { Game } from '../../src/game.ts'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

function trial(log, delay) {
  const g = new Game(),
    keys = new Set()
  let tapped = false,
    tick = 0,
    recorded = 0,
    turn,
    pause,
    error = 0,
    death,
    bend
  g.emit = (e) => {
    if (e.kind === 'death') death = e.time
  }
  g.start()
  function step() {
    g.step(1 / 60, tapped ? new Set([...keys, 'KeyE']) : keys)
    tapped = false
    tick++
    if (pause !== undefined && g.p.z >= 19) bend = tick
  }
  for (const e of log) {
    if (e.event?.kind === 'death' && delay !== undefined) break
    if (e.kind === 'down') {
      if (turn !== undefined && pause === undefined && e.code === 'KeyS') {
        pause = recorded - turn
        if (delay !== undefined) for (let i = 0; i < delay; i++) step()
      }
      keys.add(e.code)
      if (e.code === 'KeyE') tapped = true
    }
    if (e.kind === 'up') {
      if (e.code === 'KeyS' && Math.hypot(g.p.x - 19, g.p.z - 9) < 0.6) turn = tick
      keys.delete(e.code)
    }
    if (e.kind === 'look') g.look(e.x, e.y)
    if (e.kind !== 'frame') continue
    recorded = Math.round(e.t * 60)
    if (delay !== undefined && turn !== undefined && pause === undefined) continue
    const change = delay !== undefined && pause !== undefined ? delay - pause : 0
    while (tick < recorded + change && !death && !bend) step()
    if (delay === undefined && !death && !bend) error = Math.max(error, Math.hypot(g.p.x - e.x, g.p.z - e.z))
    if (death || bend) break
  }
  if (delay !== undefined) while (!death && !bend && tick < turn + 360) step()
  assert.ok(pause > 0 && (death || bend), 'missing turn or outcome')
  if (delay === undefined) {
    assert.ok(error < 0.008, 'position mismatch')
    assert.equal(death, log.find((e) => e.event?.kind === 'death')?.event.time)
    return { pause, error: +error.toFixed(6), death, bend }
  }
  return { death, bend }
}
for (const name of ['C1', 'D1', 'C2', 'D2', 'C3', 'D3', 'aborted', 'aborted-again', 'aborted-third']) {
  const log = readFileSync('evidence/v4/perf/' + name + '/perf.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  const original = trial(log),
    short = trial(log, 6),
    long = trial(log, 18)
  console.log(JSON.stringify({ name, original, short, long }))
  assert.ok(short.bend && long.death)
}
