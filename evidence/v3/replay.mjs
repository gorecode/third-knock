import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [version, mode] = process.argv.slice(2)
assert.ok(['B', 'C'].includes(version) && ['normal', 'detailed'].includes(mode))
const out = process.env.OUT || '.scratch/c'
const directory = `${out}/${version}-${mode}`
mkdirSync(directory, { recursive: true })
const trace = readFileSync('evidence/v2/episode.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const source = '1ae8faa8b8f26b7d221559b3a69dc7e2eb272ec1'
const root = 'http://127.0.0.1/third-knock/'
const content = new Map([
  ['index.html', 'text/html;charset=utf-8'],
  ['game.js', 'text/javascript'],
  ['cast.glb', 'model/gltf-binary'],
])
const start = 83.5 * 60,
  end = start + 360
const inputs = new Map(),
  expected = []
let tick = 0
for (const row of trace) {
  if (row.kind === 'frame') tick = Math.round(row.t * 60)
  if (row.kind === 'event' && row.event.time < end / 60) expected.push(row.event)
  if (!['look', 'up', 'down'].includes(row.kind) || tick >= end - 1) continue
  if (!inputs.has(tick)) inputs.set(tick, [])
  const { ms: _ms, ...control } = row
  inputs.get(tick).push(control)
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  headless: false,
  args: [
    '--use-gl=angle',
    '--use-angle=gl',
    '--ignore-gpu-blocklist',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = [],
    events = [],
    frames = [],
    actual = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (!m.text().startsWith('TK ')) return
    const { ms, ...r } = JSON.parse(m.text().slice(3))
    if (r.kind === 'event') events.push(r.event)
    if (['look', 'up', 'down'].includes(r.kind) && r.code !== 'KeyH') actual.push([Math.round(ms * 0.06), r])
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const file = url.pathname.slice('/third-knock/'.length) || 'index.html'
    if (!url.href.startsWith(root) || !content.has(file)) {
      errors.push('Unexpected request')
      return route.abort()
    }
    const body =
      version === 'B'
        ? execFileSync('git', ['show', `${source}:dist/${file}`], { maxBuffer: 8000000 })
        : readFileSync('dist/' + file)
    return route.fulfill({ body, contentType: content.get(file) })
  })
  await page.addInitScript(() => {
    let now = 0,
      queue = []
    performance.now = () => now
    window.requestAnimationFrame = (fn) => queue.push(fn)
    window.advanceFrame = (tick) => {
      now = (tick * 1000) / 60 + 0.01
      const callbacks = queue
      queue = []
      for (const fn of callbacks) fn(now)
      const state = JSON.parse(document.querySelector('canvas').dataset.stats)
      const text = (id) => document.getElementById(id).innerText.trim().replace(/\s+/g, ' ')
      return {
        tick,
        state,
        caption: text('captions'),
        warning: text('warning'),
        message: text('message'),
        hud: document.getElementById('hud').checkVisibility(),
      }
    }
  })
  await page.goto(root + '?trace&quality=eco')
  await page.waitForFunction(() => !document.getElementById('play').disabled, null, { polling: 100 })
  const click = trace.find((e) => e.kind === 'click')
  await page.mouse.click(click.x, click.y)
  await page.waitForFunction(() => !!document.pointerLockElement, null, { polling: 50 })
  // Chromium measures the first locked movement from the viewport centre.
  let x = page.viewportSize().width / 2,
    y = page.viewportSize().height / 2
  if (mode === 'detailed') await page.keyboard.press('KeyH')
  let number = 0
  for (let i = 1; i < end; i++) {
    if (i < start - 30 && i % 12 && !inputs.has(i)) continue
    if (i === start - 30) await page.setViewportSize({ width: 1280, height: 720 })
    const row = await page.evaluate((t) => window.advanceFrame(t), i)
    assert.equal(Math.round(row.state.time * 60), i, `step ${i} in phase ${row.state.phase}`)
    assert.equal(row.state.hud, mode)
    assert.ok(row.hud)
    if (i >= start) {
      if (i === start + Math.floor((number * 60) / 24)) {
        row.frame = number++
        await page.screenshot({ path: `${directory}/${row.frame}.jpg`, quality: 96 })
      }
      frames.push(row)
    }
    for (const control of inputs.get(i) || []) {
      if (control.kind === 'look') {
        x += control.x
        y += control.y
        await page.mouse.move(x, y)
      } else await page.keyboard[control.kind](control.code)
    }
    if (i % 600 === 0 || i === start) console.log(i / 60, row.state.p, row.caption)
  }
  writeFileSync(directory + '/result.json', JSON.stringify({ events, frames, actual, errors }))
  assert.deepEqual(errors, [])
  assert.deepEqual(
    actual,
    [...inputs].flatMap(([t, rows]) => rows.map((r) => [t, r])),
  )
  assert.deepEqual(events, expected)
  assert.equal(number, 144)
  assert.equal(frames.length, 360)
  console.log(
    version,
    mode,
    browser.version(),
    actual.length,
    'inputs',
    events.length,
    'events',
    number,
    'frames',
  )
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-framerate',
    '24',
    '-i',
    directory + '/%d.jpg',
    '-frames:v',
    '144',
    '-c:v',
    'libx264',
    '-threads',
    '3',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    directory + '.mp4',
  ])
} finally {
  await browser.close()
}
