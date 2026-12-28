import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = process.env.OUT || 'evidence'
const summary = {}
for (const name of ['water', 'catch', 'solo', 'pair', 'chase', 'perf']) {
  const [header, ...log] = readFileSync(dir + '/' + name + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
  assert.equal(header.scenario, name)
  assert.deepEqual(header.errors, [])
  assert.deepEqual(header.blocked, [])
  const frames = log.filter((e) => e.kind === 'frame')
  const events = log.filter((e) => e.kind === 'event')
  const find = (kind, text) => events.find((e) => e.event.kind === kind && (!text || e.event.text === text))
  assert.ok(frames.length > 30 && find('start') && log.some((e) => e.kind === 'down'))
  const start = log.find((e) => e.kind === 'click')
  assert.ok(start, name + ' is missing click time')
  const first = Math.ceil(frames[0].ms - start.ms)
  assert.ok(first >= 0 && first < 5000)
  const s = {
    firstFrameMs: first,
    elapsedSeconds: (frames.at(-1).ms - start.ms) / 1000,
    frames: frames.length,
  }
  summary[name] = s
  if (name === 'solo' || name === 'pair') {
    assert.equal(find('ending')?.event.text, name)
    assert.equal(Boolean(find('use', 'lock')), name === 'pair')
    assert.equal(Boolean(find('use', 'valve')), name === 'pair')
    assert.equal(Boolean(find('use', 'exit')), name === 'pair')
    const finale = events.filter((e) => e.event.kind === 'knock' && e.ms >= find('use', 'launch').ms)
    assert.equal(finale.length, 3)
    s.taps = finale.map((e) => e.event.text)
    assert.match(s.taps[2], name === 'pair' ? /пола/ : /Снаружи/)
  }
  if (name === 'chase' || name === 'perf') {
    const chase = find('hunter', 'chase'),
      search = find('hunter', 'search')
    assert.ok(chase.ms < search.ms && events.some((e) => e.ms >= search.ms && e.event.text === 'pump'))
    const off = find('use', 'pump')
    const rattle = events.find((e) => e.event.kind === 'rattle' && e.ms > off.ms)
    assert.ok(rattle && rattle.ms < chase.ms)
    const knocks = events.filter((e) => e.event.kind === 'knock' && e.ms > rattle.ms && e.ms < chase.ms)
    assert.ok(knocks.length >= 3 && !find('death'))
    s.chaseSeconds = (search.ms - chase.ms) / 1000
    if (name === 'perf') {
      const data = JSON.parse(readFileSync(dir + '/fps.json', 'utf8'))
      const window = frames.filter((f) => f.ms >= data.start && f.ms < data.start + 30000)
      const counts = Array.from(
        { length: 30 },
        (_, i) => window.filter((f) => Math.floor((f.ms - data.start) / 1000) === i).length,
      )
      assert.deepEqual(data.counts, counts)
      assert.ok(
        window.length > 0 &&
          window.every((f) => f.water > 0 && f.mode === 'chase') &&
          window.some((f) => f.run),
      )
      const samples = log.filter((e) => e.kind === 'fps' && e.ms >= data.start && e.ms < data.start + 30000)
      assert.ok(samples.length >= 25)
      s.scales = [...new Set(samples.map((e) => e.scale))]
      s.atLeast30 = counts.filter((n) => n >= 30).length
      s.fps = window.length / 30
      s.metGoal = s.atLeast30 / 30 >= 0.95
    }
  }
  if (name === 'water' || name === 'catch') {
    const death = find('death')
    assert.ok(death, name + ' is missing its death event')
    assert.match(death.event.text, name === 'water' ? /воздух/ : /Хищник/)
    const retry = events.find((e) => e.event.kind === 'start' && e.ms > death.ms)
    assert.ok(retry, name + ' did not restart')
    assert.equal(retry.event.text, name === 'water' ? 'hatch' : 'generator')
    s.retryMs = retry.ms - death.ms
    assert.ok(s.retryMs <= 3000)
    if (name === 'catch') assert.ok(find('hunter', 'listen') && find('hunter', 'chase'))
    else assert.equal(events.filter((e) => e.event.kind === 'pause').length, 2)
  }
  assert.equal(header.record, ['solo', 'pair', 'chase'].includes(name))
  if (header.record) {
    const file = dir + '/' + name + '.mp4'
    const { streams } = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]),
    )
    const video = streams.find((a) => a.codec_type === 'video'),
      audio = streams.find((a) => a.codec_type === 'audio')
    assert.ok(video.width === 1280 && video.height === 720 && audio.duration > 7)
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
    assert.ok(pcm.some((_, i) => i % 2 === 0 && Math.abs(pcm.readInt16LE(i)) > 2000))
    s.videoSeconds = Number(video.duration)
    if (name === 'chase') assert.ok(s.videoSeconds >= 30 && s.videoSeconds <= 60)
  }
}
console.table(summary)
writeFileSync(dir + '/summary.json', JSON.stringify(summary, null, 2) + '\n')
