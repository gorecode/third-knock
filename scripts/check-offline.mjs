import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const prefix = '/third-knock/'
const content = {
  'index.html': 'text/html;charset=utf-8',
  'game.js': 'text/javascript',
  'cast.glb': 'model/gltf-binary',
}
let missing = false
const server = createServer((req, res) => {
  const file = req.url.split('?')[0].slice(prefix.length) || 'index.html'
  if (!req.url.startsWith(prefix) || !Object.hasOwn(content, file) || (missing && file === 'cast.glb'))
    return res.writeHead(404).end()
  res.setHeader('content-type', content[file])
  res.end(readFileSync((process.env.ROOT || 'dist') + '/' + file))
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
try {
  for (const mode of ['no-webgl', 'no-model', 'ready']) {
    missing = mode === 'no-model'
    const disabled = mode === 'no-webgl'
    const browser = await chromium.launch({
      executablePath: process.env.CHROME,
      headless: false,
      args: [
        '--disable-dev-shm-usage',
        '--disable-background-networking',
        ...(disabled ? ['--disable-webgl'] : ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']),
      ],
    })
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      const blocked = [],
        urls = [],
        failures = []
      page.on('pageerror', (e) => failures.push(e.message))
      await page.route('**/*', (r) => {
        const url = r.request().url()
        if (!url.startsWith(host + prefix)) {
          blocked.push(url)
          return r.abort()
        }
        urls.push(new URL(url).pathname)
        return r.continue()
      })
      await page.goto(host + prefix)
      const button = page.locator('button')
      if (missing || disabled) {
        await page
          .locator('#story')
          .filter({ hasText: disabled ? 'WebGL 2' : 'Не удалось загрузить модель' })
          .waitFor({ timeout: 15000 })
        assert.equal(await button.isDisabled(), true)
      } else {
        await page.locator('button:enabled').waitFor({ timeout: 50000 })
        await button.click()
        await page.keyboard.down('KeyW')
        await page.waitForTimeout(1000)
        await page.keyboard.up('KeyW')
        assert.equal(await page.locator('#hud').isVisible(), true)
        await page.keyboard.press('Escape')
        await page.getByText('Продолжить', { exact: false }).first().waitFor({ timeout: 4000 })
        const size = () => page.locator('canvas').evaluate((c) => [c.width, c.height])
        const paused = await size()
        await page.setViewportSize({ width: 980, height: 640 })
        await page.waitForTimeout(300)
        assert.deepEqual(await size(), paused, 'resizing while paused erased the last frame')
        await button.click()
        await page.waitForFunction(
          ([w, h]) => {
            const c = document.querySelector('canvas')
            return (
              c.width !== w &&
              c.height !== h &&
              Math.abs(c.width / c.height - innerWidth / innerHeight) < 0.01
            )
          },
          paused,
          { timeout: 5000 },
        )
        assert.deepEqual(failures, [])
      }
      assert.deepEqual(blocked, [])
      assert.deepEqual(
        [...new Set(urls)],
        [prefix, prefix + 'game.js', ...(disabled ? [] : [prefix + 'cast.glb'])],
      )
      console.log(JSON.stringify({ mode, urls, blocked: blocked.length, pass: true }))
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
