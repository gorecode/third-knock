import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as save } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const root = resolve(process.argv[2] || '.')
const out = process.argv[3] || '.scratch/probe.json'
const feed = read('evidence/v2/perf.jsonl', 'utf8').trim().split('\n').map(JSON.parse)
const start = feed.find((e) => e.event?.kind === 'hunter' && e.event.text === 'chase').ms
const input =
  read(root + '/src/main.ts', 'utf8') +
  `
window.capture = {game, scene, camera, draw, renderer, gl, animate, size, setSize(){scale=.53;size()},driver}
`
const built = await build({
  stdin: { contents: input, loader: 'ts', resolveDir: root + '/src' },
  format: 'esm',
  bundle: true,
  write: false,
  target: 'es2022',
})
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
  page.on('pageerror', (err) => console.error(err.message.substring(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().substring(0, 200))
  })
  await page.route('**/*', (r) => {
    const file = new URL(r.request().url()).pathname.slice(1) || 'index.html'
    if (!['index.html', 'game.js', 'cast.glb'].includes(file)) return r.abort()
    return r.fulfill({
      body: file === 'game.js' ? Buffer.from(built.outputFiles[0].contents) : read(root + '/dist/' + file),
      contentType:
        file === 'game.js' ? 'text/javascript' : file === 'index.html' ? 'text/html' : 'model/gltf-binary',
    })
  })
  await page.goto('http://127.0.0.1/?quality=eco', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!window.capture)
  const result = await page.evaluate(
    ({ feed, start }) => {
      const { game: g, scene, camera, renderer: r, gl, draw, animate, setSize, driver } = window.capture
      setSize()
      const orig = r.render.bind(r)
      let mirror = null,
        target = null
      r.render = (o, c) => {
        if (o === scene && c !== camera) {
          mirror = c
          target = r.getRenderTarget()
        }
        orig(o, c)
      }
      let tick = 0,
        tapped = false
      const keys = new Set(),
        poses = []
      const anchor = [1.6, 10.6, 20.4, 22.1, 23.5]
      g.start()
      for (const e of feed) {
        if (e.kind === 'down') {
          keys.add(e.code)
          if (e.code === 'KeyE') tapped = true
        }
        if (e.kind === 'up') keys.delete(e.code)
        if (e.kind === 'look') g.look(e.x, e.y)
        if (e.kind !== 'frame') continue
        while (tick < Math.round(e.t * 60)) {
          g.step(1 / 60, tapped ? new Set([...keys, 'KeyE']) : keys)
          tapped = false
          tick++
          animate(g, 1 / 60)
        }
        if (e.ms < start + anchor[0] * 1000) continue
        if (Math.hypot(g.p.x - e.x, g.p.z - e.z) > 0.02) throw new Error('position diverged')
        draw(0)
        const dims = [r.domElement.width, r.domElement.height]
        const pixels = new Uint8Array(4)
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        const samples = {}
        // The same scene at the same tick, with one optional draw to the game's real mirror target.
        for (const name of ['main', 'withMirror']) {
          r.render = (o, c) => {
            if (o === scene && c !== camera) return
            orig(o, c)
          }
          const timings = []
          for (let i = 0; i < 25; i++) {
            const t = performance.now()
            draw(0)
            if (name === 'withMirror') {
              r.setRenderTarget(target)
              orig(scene, mirror)
              r.setRenderTarget(null)
            }
            sync()
            if (i >= 4) timings.push(performance.now() - t)
          }

          samples[name] = {
            median: +[...timings].sort((a, b) => a - b)[10].toFixed(2),
            triangles: r.info.render.triangles,
            ms: timings.map((t) => +t.toFixed(2)),
          }
        }
        r.render = (o, c) => {
          if (o === scene && c !== camera) {
            mirror = c
            target = r.getRenderTarget()
          }
          orig(o, c)
        }
        poses.push({ at: anchor.shift(), x: e.x, z: e.z, beast: { ...g.beast }, yaw: g.yaw, dims, samples })
        if (!anchor.length) break
      }
      return { driver, poses }
    },
    { feed, start },
  )
  assert.equal(result.poses.length, 5)
  for (const pose of result.poses) {
    assert.deepEqual(pose.dims, [678, 382])
    assert.ok(pose.samples.withMirror.triangles > pose.samples.main.triangles)
  }
  save(out, JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser.close()
}
