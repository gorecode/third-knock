import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync as file } from 'node:fs'
import { execFileSync as exec } from 'node:child_process'
import { measure, checkFrames, checkEpisode, checkView } from '../../scripts/verify-v2.mjs'
import { pursuit } from '../../scripts/pursuit.mjs'

const root = process.argv[2] || 'evidence/v4'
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
for (const v of ['C', 'D']) {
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
for (const id of ['1', '2', '3', '-full']) {
  const stats = ['C', 'D'].map((v) => {
    const folder = 'perf/' + v + id
    assert.equal(stamp(folder), stamp(v))
    const log = read(folder + '/perf')
    assert.equal(log[0].quality, id === '-full' ? 'quality=full' : 'quality=eco')
    const metrics = pursuit(log)
    assert.deepEqual(metrics, JSON.parse(file(root + '/' + folder + '/fps.json')))
    console.log(v + id, metrics.mean, metrics.secondsAt30 + '/30', metrics.buffer)
    return {
      driver: metrics.driver,
      scale: metrics.scale,
      approach: log[0].approach,
      browser: log[0].browser,
    }
  })
  assert.deepEqual(...stats)
}
const fullPath = 'perf/late-full'
const full = read(fullPath + '/perf')
assert.equal(stamp(fullPath), stamp('D'))
assert.throws(() => pursuit(full), /missing bend/)
const raw = JSON.parse(file(root + '/' + fullPath + '/fps.json'))
assert.equal(raw.start, full.find((e) => e.event?.text === 'chase').ms + 100)
assert.deepEqual(raw, measure(full, raw.start))
const frames = full.filter((f) => f.kind === 'frame' && f.ms >= raw.start)
const bend = frames.filter((f) => Math.hypot(f.x - 19, f.z - 19.71) < 1)
assert.ok(bend.length > 1 && bend[0].ms > raw.start + 30000)
const sample = frames.filter((f) => f.ms < raw.start + 30000)
const differences = (list) =>
  list
    .slice(1)
    .map((f, i) => f.ms - list[i].ms)
    .sort((a, b) => a - b)
const gaps = differences(sample)
const late = {
  buffer: [1280, 720],
  mean: +(sample.length / 30).toFixed(2),
  p95ms: gaps[Math.ceil(0.95 * gaps.length) - 1],
  over100ms: gaps.filter((d) => d > 100).length,
  maxMs: gaps.at(-1),
  worst: Math.min(...raw.counts),
  secondsAt30: raw.counts.filter((n) => n >= 30).length,
  bend: { afterMs: bend[0].ms - raw.start, maxMs: differences(bend).at(-1) },
}
const view = full.find((e) => e.kind === 'viewport')
assert.deepEqual([view.w, view.h], late.buffer)
assert.deepEqual([...new Set(full.filter((f) => f.kind === 'fps').map((f) => f.scale))], [1])
assert.equal(full[0].quality, 'quality=full')
assert.deepEqual(late, JSON.parse(file(root + '/' + fullPath + '/late.json')))
console.log('First D full run rejected for a late bend', late)
