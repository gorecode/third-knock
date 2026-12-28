import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

const scenario = process.argv[2] || 'solo',
  dir = process.env.OUT || 'evidence'
const record = process.argv.includes('--record')
const base = process.env.BASE || 'http://127.0.0.1:4173'
assert.ok(['pair', 'solo', 'water', 'catch', 'chase', 'perf'].includes(scenario))
await mkdir('.scratch', { recursive: true })
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  headless: false,
  args: [
    '--use-gl=angle',
    '--use-angle=gl',
    '--ignore-gpu-blocklist',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-features=Translate',
  ],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const page = await context.newPage()
const log = [],
  blocked = [],
  errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e)
})
page.on('console', (m) => {
  if (m.text().startsWith('TK ')) {
    const e = JSON.parse(m.text().slice(3))
    log.push(e)
    if (e.event && e.event.kind !== 'step' && e.event.kind !== 'knock')
      console.log(e.ms, e.event.kind, e.event.text)
  }
})
await page.route('**/*', (r) => {
  if (
    r
      .request()
      .url()
      .startsWith(base + '/')
  )
    return r.continue()
  blocked.push(r.request().url())
  return r.abort()
})
if (record)
  await page.addInitScript(() => {
    const original = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const capture = this.context.createMediaStreamDestination()
        original.call(this, capture)
        window.audioTap = new MediaRecorder(capture.stream)
      }
      return original.call(this, destination, ...args)
    }
  })
let encoder
async function startRecording() {
  if (!record) return
  const [x, y] = await page.evaluate(() => [screenX, screenY + outerHeight - innerHeight + 2])
  encoder = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'x11grab',
      '-draw_mouse',
      '0',
      '-framerate',
      '24',
      '-video_size',
      '1280x720',
      '-i',
      process.env.DISPLAY + '+' + x + ',' + y,
      '-threads',
      '3',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '.scratch/' + scenario + '.mp4',
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  await page.evaluate(() => window.audioTap.start())
}
async function stopRecording(name) {
  if (!record) return
  const ending = once(encoder, 'exit')
  encoder.stdin.write('q')
  const buffer = await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.audioTap.ondataavailable = async (e) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result.split(',')[1])
          reader.readAsDataURL(e.data)
        }
        window.audioTap.stop()
      }),
  )
  await writeFile('.scratch/' + scenario + '.webm', Buffer.from(buffer, 'base64'))
  assert.equal((await ending)[0], 0)
  encoder = null
  const ff = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      '.scratch/' + scenario + '.mp4',
      '-i',
      '.scratch/' + scenario + '.webm',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-preset',
      'fast',
      '-b:v',
      '1150k',
      '-c:a',
      'aac',
      '-b:a',
      '112k',
      '-movflags',
      '+faststart',
      '-shortest',
      dir + '/' + name + '.mp4',
    ],
    { stdio: 'inherit' },
  )
  assert.equal((await once(ff, 'exit'))[0], 0)
}
const state = async () => JSON.parse(await page.getAttribute('canvas', 'data-stats'))
const shot = (name) => page.screenshot({ path: dir + '/' + name + '.jpg', quality: 90 })
const down = (code) => page.keyboard.down(code),
  up = (code) => page.keyboard.up(code)
async function until(test, timeout = 15000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const s = await state()
    if (s && test(s)) return s
    await wait(29)
  }
  throw Error('timeout ' + test + ' ' + JSON.stringify(await state()))
}
let mx = 0,
  my = 0
async function click() {
  const b = await page.locator('button').boundingBox()
  mx = Math.round(b.x + b.width / 2)
  my = Math.round(b.y + b.height / 2)
  log.push({ kind: 'click', ms: await page.evaluate(() => performance.now()), x: mx, y: my })
  await page.mouse.click(mx, my)
  await wait(350)
}
async function look(yaw, pitch = 0.13, smooth = false) {
  const initial = await state()
  const delta = Math.atan2(Math.sin(yaw - initial.yaw), Math.cos(yaw - initial.yaw))
  mx += Math.round(delta / 0.0026)
  my += Math.round((pitch - initial.pitch) / 0.0023)
  await page.mouse.move(mx, my, { steps: smooth ? 16 : 1 })
  await wait(86)
  const s = await state()
  assert.ok(Math.cos(yaw - s.yaw) > 0.99, 'mouse ' + yaw + ' ' + s.yaw)
}
async function go(x, z, { slow = false, reverse = false, smooth = false, pitch = 0.14 } = {}) {
  const s = await state(),
    dx = x - s.p.x,
    dz = z - s.p.z,
    len = Math.hypot(dx, dz)
  if (len < 0.28) return
  await look(Math.atan2(dx, -dz) + (reverse ? Math.PI : 0), pitch, smooth)
  const key = reverse ? 'KeyS' : 'KeyW'
  if (!slow) await down('ShiftLeft')
  await down(key)
  try {
    await until(
      (a) =>
        a.phase !== 'live' ||
        ((a.p.x - s.p.x) * dx + (a.p.z - s.p.z) * dz) / len >= len - (slow ? 0.06 : 0.16),
      Math.round(6000 + len * (slow ? 3100 : 940)),
    )
  } finally {
    await up(key)
    if (!slow) await up('ShiftLeft')
  }
  const a = await state()
  console.log('at', a.time.toFixed(1), a.p.x.toFixed(1), a.p.z.toFixed(1), a.mode)
  assert.ok(Math.hypot(a.p.x - x, a.p.z - z) < 0.85, 'missed ' + x + ' ' + z)
}
async function use(name, ms) {
  const a = await state()
  assert.equal(a.action, name)
  await down('KeyE')
  await wait(ms)
  await up('KeyE')
  await wait(100)
  assert.ok(
    log.some((e) => e.event?.kind === 'use' && e.event.text === name && e.event.time >= a.time - 0.1),
    name,
  )
}
async function power() {
  await go(-1, 0.22)
  await go(-32, 0)
  await go(-32, -1.9)
  if (scenario === 'pair') await shot('fuse')
  await use('fuse', 410)
  await go(-32, 40)
  await go(0, 40)
  await go(0, 49.5)
  if (scenario === 'pair') await shot('generator')
  await use('generator', 1600)
  await look(0, 0.1)
  await until((s) => s.cycle === 1, 17000)
  await go(0.1, 40)
  await go(16, 40)
  await go(16, 24)
}
async function finish(pair) {
  await go(-1.6, -1.77)
  await look(0, 0.1)
  await use('hatch', 500)
  if (pair) {
    await shot('seats')
    await use('exit', 440)
    await look(0)
    await use('hatch', 500)
  }
  await startRecording()
  await wait(1600)
  await go(-1.65, -7.84, { slow: true })
  await use('launch', 2600)
  await until((s) => s.phase === 'end')
  await wait(1300)
  await shot(scenario + '-ending')
  await stopRecording(scenario)
  assert.equal(log.find((e) => e.event?.kind === 'ending')?.event.text, pair ? 'pair' : 'solo')
}
async function consoleVisit() {
  await go(26.65, 25.43)
  await look(2.94, 0.15, true)
  await wait(600)
}
async function play() {
  await page.goto(base + '/?trace')
  await page.locator('button:enabled').waitFor()
  await click()
  await until((s) => s.phase === 'live')
  if (scenario === 'water') {
    await go(16, 6)
    await go(16, 24)
    await go(4, 24)
    await look(Math.PI / 2, 0.08)
    await shot('underwater')
    const s = await state()
    assert.ok(s.wet)
    await page.keyboard.press('Escape')
    await wait(550)
    const frozen = await state()
    assert.ok(frozen.paused)
    await wait(700)
    assert.deepEqual(await state(), frozen)
    await click()
    const other = await page.context().newPage()
    await other.bringToFront()
    await wait(600)
    const lost = await state()
    assert.ok(lost.paused)
    await other.close()
    await page.bringToFront()
    await wait(450)
    assert.deepEqual(await state(), lost)
    await click()
    await until((a) => a.phase === 'dead', 23000)
    await shot('air')
    await until((a) => a.phase === 'live', 3000)
    assert.equal((await state()).power, false)
    return
  }
  if (scenario === 'pair') {
    await shot('start')
    await go(2.9, -1.05)
    await look(0.26, 0.025)
    await wait(2800)
    await shot('glass')
  }
  await power()
  if (scenario === 'solo') {
    await go(16, 0)
    await finish(false)
  } else if (scenario === 'pair') {
    await consoleVisit()
    await use('pump', 500)
    await wait(3000)
    await look(0.75, 0.05, true)
    await wait(2700)
    await look(Math.PI, 0.13, true)
    await use('pump', 490)
    await go(32, 23)
    await go(32, -1.84)
    await down('KeyE')
    await wait(4900)
    await shot('valve')
    await wait(7900)
    await up('KeyE')
    assert.equal((await state()).pressure, 1)
    await go(32, 24)
    await go(16, 24)
    await go(16, 0)
    await go(1, -1.8)
    await look(0.16, 0.045)
    await use('lock', 1650)
    await wait(3350)
    await shot('crossing')
    await until((s) => s.rescued)
    await finish(true)
  } else if (scenario === 'catch') {
    await consoleVisit()
    await use('pump', 430)
    await wait(800)
    assert.equal((await state()).mode, 'patrol')
    await down('KeyA')
    await wait(340)
    await up('KeyA')
    assert.equal((await state()).mode, 'patrol')
    await down('ShiftLeft')
    await down('KeyA')
    await until((s) => s.mode === 'listen', 1500)
    await up('KeyA')
    await up('ShiftLeft')
    await use('pump', 450)
    assert.equal((await state()).mode, 'pump')
    await go(40, 24)
    await go(40, 32)
    await until((a) => a.phase === 'dead')
    await shot('capture')
    await until((a) => a.phase === 'live', 3000)
    assert.equal((await state()).power, true)
  } else {
    await consoleVisit()
    let start = log.at(-1).ms
    await startRecording()
    await wait(2200)
    await use('pump', 500)
    await look(0.7, 0.06, true)
    await wait(3400)
    await look(1.63, 0.085, true)
    await wait(5200)
    await until((s) => s.mode === 'chase', 5000)
    if (record) await shot('hunter')
    await use('pump', 520)
    if (scenario === 'perf') {
      const pursuit = log.find((e) => e.event?.kind === 'hunter' && e.event.text === 'chase')
      start = pursuit.ms + 100
      await until((s) => s.time > pursuit.event.time + 4.25)
      for (const [x, z] of [
        [16, 24],
        [12.55, 9],
        [19.42, 9],
        [19.42, 32],
        [12.55, 32],
        [12.55, 9],
      ]) {
        await go(x, z, { reverse: true })
      }
    } else {
      await go(16, 24, { reverse: true, smooth: true })
      await go(16, 6, { reverse: true, smooth: true })
    }
    await go(8, 6, { reverse: true, smooth: true })
    if (record) await shot('safe')
    await until((s) => s.mode === 'pump')
    await wait(2500)
    await go(16, 6, { smooth: true })
    await go(16, 20, { smooth: true })
    await look(Math.PI / 2, 0.1, true)
    await wait(Math.max(2000, 38000 - (log.at(-1).ms - start)))
    await stopRecording('chase')
    const frames = log.filter((e) => e.kind === 'frame' && e.ms >= start && e.ms < start + 30000)
    const counts = Array.from(
      { length: 30 },
      (_, i) => frames.filter((e) => Math.floor((e.ms - start) / 1000) === i).length,
    )
    assert.ok(frames.some((e) => e.mode === 'chase' && e.water > 0))
    console.log('fps', counts, counts.filter((n) => n >= 30).length)
    await writeFile(
      dir + (scenario === 'perf' ? '/fps.json' : '/chase-fps.json'),
      JSON.stringify(
        {
          start,
          counts,
          chaseFrames: frames.filter((e) => e.mode === 'chase').length,
          waterFrames: frames.filter((e) => e.water > 0).length,
        },
        null,
        2,
      ),
    )
  }
}
try {
  await play()
  assert.deepEqual(errors, [])
  assert.deepEqual(blocked, [])
  console.log('PASS', scenario)
} catch (e) {
  await shot(scenario + '-error')
  console.error(e, await state())
  process.exitCode = 1
} finally {
  if (encoder) encoder.stdin.write('q')
  await writeFile(
    dir + '/' + scenario + '.jsonl',
    [
      { scenario, browser: browser.version(), record, errors, blocked, base, utc: new Date().toISOString() },
      ...log,
    ]
      .map((a) => JSON.stringify(a))
      .join('\n') + '\n',
  )
  await browser.close()
}
