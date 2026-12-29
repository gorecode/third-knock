import { chromium } from 'playwright'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [baseline, current, out] = process.argv.slice(2)
const types = {
  'index.html': 'text/html;charset=utf-8',
  'game.js': 'text/javascript',
  'cast.glb': 'model/gltf-binary',
}
const rows = []
for (const dir of [baseline, current, current, baseline]) {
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const log = [],
      errors = []
    page.on('console', (m) => {
      if (m.text().startsWith('TK ')) log.push(JSON.parse(m.text().slice(3)))
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const file = new URL(route.request().url()).pathname.slice(1) || 'index.html'
      if (!Object.hasOwn(types, file)) return route.abort()
      return route.fulfill({ body: read(dir + '/' + file), contentType: types[file] })
    })
    await page.addInitScript(() =>
      addEventListener(
        'pointerdown',
        () => console.debug('TK ' + JSON.stringify({ kind: 'click', ms: performance.now() })),
        { once: true },
      ),
    )
    await page.goto('http://127.0.0.1/?trace', { waitUntil: 'domcontentloaded' })
    await page.locator('button:enabled').first().click()
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(1700)
    await page.keyboard.up('KeyW')
    assert.deepEqual(errors, [])
    const get = (kind) => log.find((e) => e.kind === kind)
    const ready = get('ready'),
      click = get('click').ms
    const frames = log.filter((e) => e.kind === 'frame')
    const first = frames[0].ms
    const motion = frames.find((f) => f.z < 5.1).ms
    assert.ok(frames.at(-1).ms - first > 1000 && motion > click && first >= click)
    const gaps = frames.slice(1).map((f, i) => f.ms - frames[i].ms)
    const data = {
      sha: createHash('sha256')
        .update(read(dir + '/game.js'))
        .digest('hex'),
      ready,
      click,
      first,
      clickToFrame: Math.round(first - click),
      clickToMotion: Math.round(motion - click),
      secondGap: gaps[0],
      maxFirstSecond: Math.max(...gaps.filter((_, i) => frames[i].ms < first + 1000)),
      log,
    }
    rows.push(data)
    console.log(
      data.sha.slice(0, 8),
      ready.ms,
      data.clickToFrame,
      data.clickToMotion,
      data.secondGap,
      data.maxFirstSecond,
    )
    write(out, JSON.stringify(rows, null, 2) + '\n')
  } finally {
    await browser.close()
  }
}
