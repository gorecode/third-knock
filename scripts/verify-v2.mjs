import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { strikeTime } from '../src/game.ts'

export function checkEpisode(log, original = false) {
  const events = log.filter((e) => e.kind === 'event').map((e) => e.event)
  assert.ok(!events.some((e) => e.kind === 'death'))
  const sequence = [
    'use fuse',
    'use generator',
    'use pump',
    'rattle',
    'hunter chase',
    ...(original ? [] : ['grip', 'strike']),
    'use pump',
    'hunter search',
    'hunter pump',
  ]
  let cursor = -1
  for (const step of sequence) {
    const [kind, text] = step.split(' ')
    cursor = events.findIndex((e, i) => i > cursor && e.kind === kind && (!text || e.text === text))
    assert.ok(cursor >= 0, 'missing or out of order: ' + step)
  }
  if (!original) {
    const match = (kind) => events.filter((e) => e.kind === kind)
    assert.equal(match('grip').length, 1)
    assert.equal(match('strike').length, 1)
    assert.ok(Math.abs(match('strike')[0].time - match('grip')[0].time - strikeTime) < 0.04)
  }
}
export function measure(log, start) {
  const frames = log.filter((e) => e.kind === 'frame' && e.ms >= start)
  assert.ok(frames.at(-1)?.ms >= start + 30000, 'incomplete sample')
  const sample = frames.filter((f) => f.ms < start + 30000)
  assert.ok(sample.length && sample.some((f) => f.run && f.water > 0 && f.mode === 'chase'))
  const counts = Array(30).fill(0)
  for (const frame of sample) counts[Math.floor((frame.ms - start) / 1000)]++
  return {
    start,
    counts,
    chaseFrames: sample.filter((e) => e.mode === 'chase').length,
    waterFrames: sample.filter((e) => e.water > 0).length,
  }
}
export function checkView(log, native, record) {
  const view = log.find((e) => e.kind === 'viewport')
  assert.ok(view && view.width === 1280 && view.height === 720)
  assert.ok(view.w >= 540 && Math.abs(9 * view.w - 16 * view.h) <= 16)
  if (native) assert.ok(view.w === 1280 && view.h === 720)
  if (!record) return 0
  const start = log.find((e) => e.kind === 'recordStart')?.ms
  const end = log.find((e) => e.kind === 'recordEnd')?.ms
  const cut = log.find((e) => e.event?.kind === 'use' && e.event.text === 'pump')?.ms
  const safe = log.findLast((e) => e.event?.kind === 'hunter' && e.event.text === 'pump')?.ms
  assert.ok(view.ms <= start && start < cut && cut < safe && safe <= end)
  return end - start
}

export function checkTurn(log) {
  const angles = log.filter((e) => e.kind === 'angle')
  assert.deepEqual(
    angles.map((e) => e.label),
    ['panel', 'side', 'left', 'back', 'wall'],
  )
  for (const [i, e] of angles.entries()) {
    assert.equal(e.phase, 'live')
    assert.equal(e.hud, 'hidden')
    assert.ok(Math.hypot(e.p.x - 26.65, e.p.z - 26.67) < 0.85)
    assert.ok(Math.cos(e.angle - [2.45, 1.31, 0.18, -0.95, -2.24][i]) > 0.9999)
  }
}
export function checkFrames(pixels, size = 32 * 18) {
  assert.ok(pixels.length > 0 && size > 0 && pixels.length % size === 0)
  for (let i = 0; i < pixels.length; i += size) {
    const frame = pixels.subarray(i, i + size)
    assert.ok(Math.max(...frame) - Math.min(...frame) > 12, 'blank scene at frame ' + i / size)
  }
  return pixels.length / size
}

function verify() {
  const dir = process.env.OUT || 'evidence/v2'
  function read(name) {
    return readFileSync(dir + '/' + name)
  }
  const metrics = {}
  for (const name of [
    'A/episode',
    'episode',
    'stills',
    'solo',
    'pair',
    'water',
    'catch',
    'perf',
    'native/perf',
    'turn/survey',
  ]) {
    const [info, ...log] = read(name + '.jsonl')
      .toString()
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
    assert.deepEqual(info.errors, [])
    assert.deepEqual(info.blocked, [])
    assert.equal(info.scenario, name === 'stills' ? 'episode' : name.split('/').pop())
    const events = log.filter((e) => e.event).map((e) => e.event)
    const has = (kind, text) => events.find((e) => e.kind === kind && (!text || e.text === text))
    const click = log.find((e) => e.kind === 'click')
    const first = Math.ceil(log.find((e) => e.kind === 'frame').ms - click.ms)
    assert.ok(
      first >= 0 &&
        first < 5000 &&
        has('start') &&
        log.some((e) => e.kind === 'down' && e.code === 'KeyW') &&
        log.some((e) => e.kind === 'look'),
    )
    const row = { first }
    metrics[name] = row
    const native = ['native/perf', 'turn/survey', 'stills'].includes(name)
    if (native) assert.equal(info.quality, 'quality=full')
    if (info.scenario === 'survey') {
      checkView(log, true, false)
      checkTurn(log)
      for (const { label } of log.filter((e) => e.kind === 'angle'))
        assert.ok(read('turn/' + label + '.jpg').length > 1024)
    } else if (info.scenario === 'episode') {
      const ms = checkView(log, native, info.record)
      checkEpisode(log, name === 'A/episode')
      if (name === 'stills') {
        const shots = log.filter((e) => e.kind === 'still')
        assert.deepEqual(
          shots.map((e) => e.name),
          ['approach', 'lever', 'silhouette', 'frame', 'strike', 'escape'],
        )
        for (const shot of shots) {
          assert.ok(shot.stats.paused && shot.stats.phase === 'live')
          const raw = read(shot.name + '.jpg')
          const clean = read(shot.name + '-clean.jpg')
          assert.ok(raw.length > 1024 && clean.length > 1024 && !clean.equals(raw))
        }
        assert.ok(shots[4].stats.brace > strikeTime)
        assert.equal(shots[5].stats.mode, 'pump')
        continue
      }
      assert.ok(info.record && !has('pause'))
      const file = dir + '/' + name + '.mp4'
      const { streams } = JSON.parse(
        execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]),
      )
      const video = streams.find((a) => a.codec_type === 'video')
      const audio = streams.find((a) => a.codec_type === 'audio')
      assert.ok(
        video.width === 1280 && video.height === 720 && Math.abs(audio.duration - video.duration) < 0.5,
      )
      row.seconds = Number(video.duration)
      assert.ok(Math.abs(ms / 1000 - row.seconds) < 0.9)
      assert.ok(row.seconds >= 20 && row.seconds <= 40)
      const frames = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-threads',
        '2',
        '-i',
        file,
        '-vf',
        'crop=1024:432,scale=32:18',
        '-pix_fmt',
        'gray',
        '-f',
        'rawvideo',
        '-',
      ])
      row.videoFrames = checkFrames(frames)
      assert.equal(row.videoFrames, Number(video.nb_frames))
      const pcm = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        file,
        '-ac',
        '1',
        '-ar',
        '8000',
        '-f',
        's16le',
        '-',
      ])
      assert.ok(pcm.some((_, i) => !(i % 2) && Math.abs(pcm.readInt16LE(i)) > 2000))
    } else if (name === 'pair' || name === 'solo') {
      assert.equal(has('ending')?.text, name)
      for (const id of ['valve', 'lock', 'exit']) assert.equal(Boolean(has('use', id)), name === 'pair')
      const finale = events.filter((e) => e.kind === 'knock' && e.time >= has('use', 'launch').time)
      assert.equal(finale.length, 3)
      assert.match(finale[2].text, name === 'pair' ? /пола/ : /Снаружи/)
    } else if (name === 'water' || name === 'catch') {
      const death = log.find((e) => e.event?.kind === 'death')
      assert.match(death.event.text, name === 'water' ? /воздух/ : /Хищник/)
      const retry = log.find((e) => e.event?.kind === 'start' && e.ms > death.ms)
      assert.equal(retry.event.text, name === 'water' ? 'hatch' : 'generator')
      row.retry = retry.ms - death.ms
      if (name === 'water') assert.equal(events.filter((e) => e.kind === 'pause').length, 2)
      else assert.ok(has('hunter', 'listen') && has('hunter', 'chase'))
    } else {
      checkView(log, native, false)
      const sample = JSON.parse(read(name.replace('perf', 'fps.json')))
      assert.deepEqual(measure(log, sample.start), sample)
      const total = sample.counts.reduce((a, b) => a + b, 0)
      row.chase = sample.chaseFrames
      row.wet = sample.waterFrames
      row.frames = total
      row.fps = (total / 30).toFixed(2)
      row.fastSeconds = sample.counts.filter((n) => n >= 30).length
      row.scale = [
        ...new Set(
          log
            .filter((e) => e.kind === 'fps' && e.ms >= sample.start && e.ms < sample.start + 30000)
            .map((e) => e.scale),
        ),
      ].join(',')
      assert.ok(row.scale)
      if (name === 'native/perf') assert.equal(row.scale, '1')
    }
  }
  console.table(metrics)
}
if (import.meta.main) verify()
