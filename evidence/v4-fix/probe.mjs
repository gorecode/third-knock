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
window.capture = {T,seaFrame,game, scene, camera, draw, renderer, gl, animate, size, setSize(){scale=.53;size()},driver}
`
const built = await build({
  stdin: { contents: input, loader: 'ts', resolveDir: root + '/src' },
  format: 'esm',
  bundle: true,
  write: false,
  target: 'es2022',
})
const rows = []
for (const mode of process.argv.slice(4)) {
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
      async ({ feed, start, mode }) => {
        const live = mode.startsWith('queued-')
        mode = mode.replace('queued-', '')
        const next = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const {
          T,
          game: g,
          scene,
          camera,
          renderer: r,
          gl,
          draw,
          animate,
          setSize,
          driver,
          seaFrame,
        } = window.capture
        setSize()
        const orig = r.render.bind(r)
        const crown = scene.getObjectByName('SplashCrown')
        const pixel = new Uint8Array(4)
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        sync()
        let warm = 0
        if (mode === 'prime') {
          const t = performance.now()
          const target = new T.WebGLRenderTarget(32, 32, {
            type: T.HalfFloatType,
            depthTexture: new T.DepthTexture(32, 32),
          })
          const eye = new T.PerspectiveCamera()
          eye.position.set(0, 0.15, 1.3)
          eye.layers.mask = crown.layers.mask
          crown.visible = true
          crown.material.uniforms.elapsed.value = 0.12
          r.setRenderTarget(target)
          orig(crown, eye)
          r.setRenderTarget(null)
          crown.visible = false
          crown.material.uniforms.elapsed.value = 0
          sync()
          warm = performance.now() - t
          target.dispose()
        }
        let previous,
          tick = 0,
          tapped = false,
          struck = false,
          mirrors = 0,
          sheets = 0,
          testing = false,
          mirror = null,
          target = null
        const keys = new Set(),
          poses = []
        const steady = mode === 'steady'
        const anchor = steady ? [1.6, 10.6, 20.4, 22.1, 23.5] : []
        g.emit = (e) => {
          if (e.kind === 'strike') struck = true
        }
        crown.onBeforeRender = () => {
          sheets++
        }
        function track(o, c) {
          if (o === scene && c !== camera) {
            if (testing && mode === 'noMirror') return
            mirror = c
            target = r.getRenderTarget()
            mirrors++
          }
          const hide = testing && mode === 'noCrown' && crown.visible
          if (hide) crown.visible = false
          orig(o, c)
          if (hide) crown.visible = true
        }
        r.render = track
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
          if (Math.hypot(g.p.x - e.x, g.p.z - e.z) > 0.02) throw new Error('position diverged')
          if (!steady) {
            if (!struck) {
              if (e.ms >= start + 3850) {
                if (live) await next()
                draw(0)
                if (!live) sync()
                previous = performance.now()
              }
              continue
            }
            testing = true
            const trials = []
            for (let i = 0; i < 5; i++) {
              if (live) await next()
              if (i) seaFrame.impact(31.3, 24.34, 1.8, g.brace - 1.08)
              mirrors = sheets = 0
              const before = r.info.programs.length
              const t = performance.now()
              draw(0)
              const submit = performance.now() - t
              if (!live) sync()
              const now = performance.now()
              trials.push({
                ms: now - t,
                interval: now - previous,
                submit,
                mirrors,
                sheets,
                before,
                after: r.info.programs.length,
                triangles: r.info.render.triangles,
              })
              previous = now
            }
            poses.push({ t: g.time, x: e.x, z: e.z, trials })
            break
          }
          if (e.ms < start + anchor[0] * 1000) continue
          r.render = track
          draw(0)
          sync()
          const samples = {}
          for (const name of [
            'main',
            'withMirror',
            'noWater',
            'noStation',
            'noHunter',
            'noDiver',
            'mainAgain',
          ]) {
            const hidden = []
            scene.traverse((o) => {
              if (!o.visible) return
              if (
                (name === 'noHunter' && o.name === 'Hunter') ||
                (name === 'noDiver' && o.name === 'DBody') ||
                (name === 'noStation' && o.geometry?.hasAttribute('lit')) ||
                (name === 'noWater' && o.geometry?.hasAttribute('sump'))
              )
                hidden.push(name === 'noDiver' ? o.parent : o)
            })
            r.render = (o, c) => {
              if (o === scene && c !== camera) return
              for (const h of hidden) h.visible = false
              orig(o, c)
            }
            const timings = []
            for (let i = 0; i < 19; i++) {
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
            for (const n of hidden) n.visible = true
            samples[name] = {
              median: [...timings].sort((a, b) => a - b)[7],
              triangles: r.info.render.triangles,
              ms: timings,
            }
          }
          poses.push({ at: anchor.shift(), x: e.x, z: e.z, samples })
          if (!anchor.length) break
        }
        return { driver, mode, live, warm, poses, dims: [r.domElement.width, r.domElement.height] }
      },
      { feed, start, mode },
    )
    assert.deepEqual(result.dims, [678, 382])
    if (mode === 'steady') {
      assert.equal(result.poses.length, 5)
      for (const p of result.poses) {
        assert.ok(p.samples.main.triangles < p.samples.withMirror.triangles)
        console.log(
          p.at,
          Object.values(p.samples)
            .map((s) => s.median.toFixed(1) + '/' + s.triangles)
            .join(' '),
        )
      }
    } else {
      const trials = result.poses[0].trials
      for (const s of trials) {
        assert.equal(s.sheets, Number(result.mode !== 'noCrown'))
        assert.equal(s.mirrors, Number(result.mode !== 'noMirror'))
      }
      console.log(
        mode,
        result.warm,
        trials.map((s) => (result.live ? s.interval : s.ms).toFixed(1)).join(' '),
        trials[0].after - trials[0].before,
      )
    }
    rows.push(result)
    save(out, JSON.stringify(rows, (_k, v) => (typeof v === 'number' ? +v.toFixed(3) : v), 2) + '\n')
  } finally {
    await browser.close()
  }
}
