import { measure } from './verify-v2.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

const scenario = process.argv[2] || 'solo',
  dir = process.env.OUT || '.scratch/replay-b'
const record = process.argv.includes('--record')
const base = process.env.BASE || 'http://127.0.0.1:4173'
assert.ok(['pair', 'solo', 'water', 'catch', 'chase', 'perf', 'episode', 'survey'].includes(scenario))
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
const hd = { width: 1280, height: 720 }
const approach = process.env.SMALL === '1' && ['perf', 'episode', 'survey'].includes(scenario)
const context = await browser.newContext({ viewport: approach ? { width: 640, height: 360 } : hd })
const page = await context.newPage()
const log = [],
  blocked = [],
  errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.error(m.text().substring(0, 800))
  }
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
  log.push({ kind: 'recordStart', ms: await page.evaluate(() => performance.now()) })
}
async function stopRecording(name) {
  if (!record) return
  log.push({ kind: 'recordEnd', ms: await page.evaluate(() => performance.now()) })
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
      'veryfast',
      '-b:v',
      '2200k',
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
async function shot(name) {
  const path = dir + '/' + name
  const pair = process.env.STILLS === '1' && scenario === 'episode' && !record
  if (!pair) return page.screenshot({ path: path + '.jpg', quality: 94 })
  await page.keyboard.press('Escape')
  const frozen = await until((s) => s.paused)
  const cover = '#menu{display:none!important}'
  await page.screenshot({
    path: path + '.jpg',
    quality: 96,
    style: cover + '#hud[hidden]{display:block!important}',
  })
  await page.screenshot({ path: path + '-clean.jpg', quality: 96, style: cover })
  assert.deepEqual(await state(), frozen)
  log.push({ kind: 'still', name, stats: frozen })
  await click()
  await until((s) => !s.paused)
}
const down = (code) => page.keyboard.down(code),
  up = (code) => page.keyboard.up(code)
async function until(test, timeout = 15000) {
  const deadline = Date.now() + timeout * Number(process.env.TIMEOUT_FACTOR || 1)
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
async function look(yaw, pitch = 0.13, smooth = false, tries = 3) {
  const initial = await state()
  const delta = Math.atan2(Math.sin(yaw - initial.yaw), Math.cos(yaw - initial.yaw))
  mx += Math.round(delta / 0.0026)
  my += Math.round((pitch - initial.pitch) / 0.0023)
  const sample = log.findLast((e) => e.kind === 'fps')
  const turnMs = Math.abs(delta) > 1.65 ? 540 : 310
  const steps = sample ? Math.min(9, Math.max(1, Math.round((sample.frames * turnMs) / sample.duration))) : 1
  await page.mouse.move(mx, my, { steps: smooth ? steps : 1 })
  const aligned = (s) => Math.cos(yaw - s.yaw) > 0.99998 && Math.abs(pitch - s.pitch) < 0.005
  const s = await until(aligned, 380).catch(() => state())
  if (!aligned(s) && tries > 0) return look(yaw, pitch, false, tries - 1)
  assert.ok(aligned(s), 'mouse alignment')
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
  await until((s) => s.time - a.time >= ms / 1000, ms + 2600)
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
  const launch = log.find((e) => e.event?.kind === 'use' && e.event.text === 'launch')
  await until((s) => s.phase === 'ascent' && s.time >= launch.event.time + 3.04)
  await shot(scenario + '-ascent')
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
async function screen() {
  if (approach) {
    await page.setViewportSize(hd)
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  }
  const size = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    return {
      width: innerWidth,
      height: innerHeight,
      w: canvas.width,
      h: canvas.height,
      ms: performance.now(),
    }
  })
  assert.equal(size.width, 1280)
  assert.equal(size.height, 720)
  assert.ok(size.w >= 540 && Math.abs(size.w * 9 - size.h * 16) <= 16)
  log.push({ kind: 'viewport', ...size })
}
async function episode() {
  await go(23.2, 25.9)
  await look(1.56, 0.02, true)
  await screen()
  await startRecording()
  await go(26.29, 25.92, { slow: true, pitch: 0.03 })
  await look(1.125, 0.025, true)
  await shot('approach')
  await wait(490)
  const before = await state()
  await down('KeyE')
  await until((s) => !s.pump)
  await up('KeyE')
  await until((s) => s.time > before.time + 0.28)
  await shot('lever')
  await until((s) => s.time > before.time + 1.15)
  const hold = await state()
  await down('KeyA')
  await until((s) => s.p.z <= 25.66 || s.time > hold.time + 0.62)
  await up('KeyA')
  await until((s) => s.time > before.time + 2.7)
  await look(0.88, -0.01, true)
  await wait(1100)
  await look(1.09, 0.025, true)
  await until((s) => s.mode === 'chase', 18000)
  const archSequence = 'brace' in before
  const exitDistance = archSequence ? 32.3 : 35.15
  await until((s) => s.beast.x < (archSequence ? 35.5 : 37.5))
  await shot('silhouette')
  await until((s) => s.beast.x < (archSequence ? 33.2 : 36.1))
  await shot('frame')
  await until((s) => s.beast.x < exitDistance || s.brace > 1.27)
  await shot('strike')
  await until((s) => s.beast.x < exitDistance || s.brace > 1.45)
  if ((await state()).p.z < 25.83) {
    await down('KeyD')
    await until((s) => s.p.z >= 25.86)
    await up('KeyD')
  }
  await down('KeyE')
  const on = await until((s) => s.pump)
  await up('KeyE')
  await until((s) => s.time > on.time + 0.69)
  await go(17.8, 22.4, { reverse: true, smooth: false, pitch: 0.048 })
  await go(15.7, 9, { smooth: true, pitch: 0.085 })
  await go(9.8, 7.2, { smooth: true, pitch: 0.06 })
  await look(-0.965, 0.08, true)
  await wait(400)
  await shot('escape')
  const end = await state()
  assert.equal(end.phase, 'live')
  assert.ok(end.time > before.time && !['chase', 'dormant'].includes(end.mode))
  assert.ok(!log.some((e) => e.event?.kind === 'death'))
  await stopRecording('episode')
}

async function play() {
  await page.goto(base + '/?trace&' + (process.env.PROFILE || ''), { timeout: 90000 })
  await page.locator('button:enabled').waitFor()
  await click()
  await until((s) => s.phase === 'live')
  if (process.env.CLEAN === '1') {
    await page.keyboard.press('KeyH')
    await page.keyboard.press('KeyH')
    await until((s) => s.hud === 'hidden')
  }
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
  if (scenario === 'episode') return episode()
  if (scenario === 'survey') {
    await go(26.65, 26.67)
    await screen()
    await page.keyboard.press('KeyH')
    await until((s) => s.hud === 'detailed')
    await page.keyboard.press('KeyH')
    await until((s) => s.hud === 'hidden')
    for (const [label, yaw] of [
      ['panel', 2.45],
      ['side', 1.31],
      ['left', 0.18],
      ['back', -0.95],
      ['wall', -2.24],
    ]) {
      await look(yaw, 0.12, true)
      await shot(label)
      const { phase, hud, p, yaw: angle } = await state()
      log.push({
        kind: 'angle',
        label,
        phase,
        hud,
        p,
        angle,
        ms: await page.evaluate(() => performance.now()),
      })
    }
    await page.keyboard.press('KeyH')
    await until((s) => s.hud === 'normal')
    await go(24, 22)
    assert.equal((await state()).phase, 'live')
    return
  }
  if (scenario === 'solo') {
    await go(16, 0)
    await finish(false)
  } else if (scenario === 'pair') {
    await consoleVisit()
    await use('pump', 500)
    await wait(2350)
    await look(0.75, 0.05, true)
    await wait(1650)
    await look(Math.PI, 0.13, true)
    await use('pump', 490)
    await go(32, 23)
    await go(32, -1.84)
    await down('KeyE')
    await until((s) => s.pressure > 0.405)
    await shot('valve')
    await until((s) => s.pressure >= 1)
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
    await screen()
    let start = log.at(-1).ms
    await startRecording()
    await wait(2200)
    await use('pump', 500)
    await look(0.7, 0.06, true)
    await wait(3000)
    await look(1.63, 0.085, true)
    await until((s) => s.mode === 'chase' && s.beast.x < 36.5, 18000)
    if (record) await shot('hunter')
    await use('pump', 520)
    if (scenario === 'perf') {
      const pursuit = log.findLast((e) => e.event?.kind === 'hunter' && e.event.text === 'chase')
      start = pursuit.ms + 100
      await until((s) => s.beast.x <= 30.25)
      for (const [x, z] of [
        [16, 24],
        [12.86, 9],
        [19.08, 9],
        [19.08, 32],
        [12.86, 32],
        [12.86, 9],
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
    const sample = measure(log, start)
    console.log('fps', sample.counts, sample.counts.filter((n) => n >= 30).length)
    await writeFile(
      dir + (scenario === 'perf' ? '/fps.json' : '/chase-fps.json'),
      JSON.stringify(sample, null, 2),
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
      {
        scenario,
        browser: browser.version(),
        record,
        approach,
        quality: process.env.PROFILE || 'auto',
        errors,
        blocked,
        base,
        utc: new Date().toISOString(),
      },
      ...log,
    ]
      .map((a) => JSON.stringify(a))
      .join('\n') + '\n',
  )
  await browser.close()
}
