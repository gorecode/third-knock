import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync as file } from 'node:fs'
import { execFileSync as exec } from 'node:child_process'
import { checkFrames, checkEpisode, checkView } from '../../scripts/verify-v2.mjs'
import { summary } from './stats.mjs'

const root = process.argv[2] || 'evidence/v4-fix'
const stamp = (name) => file(root + '/' + name + '/game.sha256', 'utf8').trim()
assert.equal(
  stamp('D'),
  createHash('sha256').update(file('dist/game.js')).digest('hex'),
  'different game build',
)
function read(name) {
  const log = file(root + '/' + name + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.deepEqual(log[0].errors, [])
  assert.deepEqual(log[0].blocked, [])
  assert.ok(log.some((e) => e.kind === 'down') && log.some((e) => e.kind === 'look'))
  return log
}
{
  const v = 'D'
  for (const name of ['episode', 'side']) {
    const log = read(v + '/' + name)
    checkEpisode(log)
    assert.ok(!log.some((e) => e.event?.kind === 'pause') && log[0].record)
    const duration = checkView(log, false, true) / 1000
    const path = root + '/' + v + '/' + name + '.mp4'
    const { streams } = JSON.parse(exec('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path]))
    const video = streams.find((s) => s.codec_type === 'video')
    const audio = streams.find((s) => s.codec_type === 'audio')
    assert.ok(video.width === 1280 && video.height === 720 && video.avg_frame_rate === '24/1')
    assert.ok(Math.abs(audio.duration - video.duration) < 0.5 && Math.abs(video.duration - duration) < 0.9)
    assert.ok(duration >= 20 && duration <= 40)
    const decode = (args) => exec('ffmpeg', ['-v', 'error', '-threads', '2', '-i', path, ...args, '-'])
    const frames = checkFrames(decode(['-vf', 'scale=32:18', '-pix_fmt', 'gray', '-f', 'rawvideo']))
    assert.equal(frames, Number(video.nb_frames))
    const pcm = decode(['-vn', '-ar', '8000', '-ac', '1', '-f', 's16le'])
    assert.ok(pcm.some((_, i) => !(i % 2) && Math.abs(pcm.readInt16LE(i)) > 2000))
    console.log(v, name, video.duration, 's', frames, 'video frames + audio')
  }
}
for (const name of ['water', 'catch', 'solo', 'pair']) {
  const log = read('qa/' + name)
  assert.equal(log[0].scenario, name)
  const events = log.filter((e) => e.event)
  const event = (kind, text) => events.find((e) => e.event.kind === kind && (!text || e.event.text === text))
  if (name === 'water' || name === 'catch') {
    const death = event('death')
    assert.match(death.event.text, name === 'water' ? /воздух/ : /Хищник/)
    const retry = events.find((e) => e.event.kind === 'start' && e.ms > death.ms)
    assert.equal(retry.event.text, name === 'water' ? 'hatch' : 'generator')
    assert.ok(retry.ms - death.ms < 3000)
    if (name === 'water') assert.equal(events.filter((e) => e.event.kind === 'pause').length, 2)
    console.log(name, retry.event.text, retry.ms - death.ms, 'ms')
  } else {
    assert.equal(event('ending').event.text, name)
    const launch = event('use', 'launch')
    const knocks = events.filter((e) => e.event.kind === 'knock' && e.ms >= launch.ms)
    assert.equal(knocks.length, 3)
    assert.match(knocks[2].event.text, name === 'pair' ? /пола/ : /Снаружи/)
    for (const action of ['valve', 'lock', 'exit']) assert.equal(!!event('use', action), name === 'pair')
    console.log(name, knocks[2].event.text)
  }
}

const queued = JSON.parse(file(root + '/queued.json'))
assert.equal(queued.length, 8)
for (const mode of ['cold', 'noCrown', 'noMirror', 'prime']) {
  const rows = queued.filter((r) => r.mode === mode)
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.deepEqual(row.dims, [678, 382])
    const trials = row.poses[0].trials
    assert.ok(row.live && trials.length === 5)
    for (const [i, t] of trials.entries()) {
      assert.equal(t.after - t.before, Number(!i && (mode === 'cold' || mode === 'noMirror')))
      assert.equal(t.mirrors, Number(mode !== 'noMirror'))
      assert.equal(t.sheets, Number(mode !== 'noCrown'))
    }
  }
}
const cold = JSON.parse(file(root + '/cold.json'))
assert.equal(cold.length, 4)
for (const [i, s] of cold.entries()) {
  assert.equal(s.sha, [1, 2].includes(i) ? stamp('D') : stamp('perf/before1'))
  assert.ok(s.clickToFrame > 0 && s.clickToMotion >= s.clickToFrame && s.clickToMotion < 5000)
}
const stats = JSON.parse(file(root + '/stats.json'))
assert.ok(Object.keys(stats).length >= 4)
for (const [name, row] of Object.entries(stats)) {
  read('perf/' + name + '/perf')
  if (name.startsWith('after')) assert.equal(stamp('perf/' + name), stamp('D'))
  if (name.startsWith('before')) assert.equal(stamp('perf/' + name), stamp('perf/before1'))
  assert.deepEqual(row, JSON.parse(JSON.stringify(summary(root + '/perf/' + name))))
}
for (const prefix of ['before', 'after'])
  assert.ok(
    Object.keys(stats).some(
      (k) => k.startsWith(prefix) && stats[k].counts?.length === 30 && stats[k].scale === 0.53,
    ),
  )
console.log('First draw controls, launch and pursuit stamps OK')
assert.equal(stamp('trials/auto-scale'), stamp('D'))
assert.throws(() => summary(root + '/trials/auto-scale'), /expected one stable scale/)
const [fixed, steady] = JSON.parse(file(root + '/final.json'))
const first = fixed.poses[0].trials[0]
assert.equal(first.mirrors, 1)
assert.equal(first.sheets, 1)
assert.equal(first.before, first.after)
assert.equal(steady.poses.length, 5)
assert.ok(
  steady.poses.some(
    (p) => p.x === 19 && p.z === 19.71 && p.samples.main.triangles < p.samples.withMirror.triangles,
  ),
)
const replay = exec(process.execPath, [root + '/turn.mjs'])
assert.deepEqual(replay, file(root + '/turn.jsonl'))
const historical = JSON.parse(file(root + '/historical.json'))
for (const name of ['C1', 'D1', 'C2', 'D2', 'C3', 'D3']) {
  const sample = summary('evidence/v4/perf/' + name)
  assert.deepEqual(JSON.parse(JSON.stringify(sample)), historical[name])
  assert.equal(sample.peak, sample.gap)
}
console.log('Mixed scale rejected, warm splash visible, turn replay and historical peaks OK')
