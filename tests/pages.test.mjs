import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

const workflow = parse(readFileSync('.github/workflows/pages.yml', 'utf8'))
const { build, deploy } = workflow.jobs
const publish = "github.event_name == 'push' && github.ref == 'refs/heads/main'"

test('PRs build with read access and publishing is confined to the authorized push', () => {
  assert.deepEqual(workflow.on, {
    pull_request: { branches: ['main', 'feature/third-knock'] },
    push: { branches: ['main'] },
  })
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  assert.equal(build.permissions, undefined)
  assert.deepEqual(Object.keys(workflow.jobs).sort(), ['build', 'deploy'])
  assert.equal(deploy.needs, 'build')
  assert.equal(deploy.if, publish)
  assert.deepEqual(deploy.permissions, { pages: 'write', 'id-token': 'write' })
  assert.equal(deploy.environment.name, 'github-pages')
  assert.equal(deploy.steps.length, 1)
  assert.match(deploy.steps[0].uses, /^actions\/deploy-pages@[a-f0-9]{40}$/)
})
test('Pages receives only the checked build after all checks pass', () => {
  const artifact = build.steps.at(-1)
  assert.match(artifact.uses, /^actions\/upload-pages-artifact@[a-f0-9]{40}$/)
  assert.equal(artifact.if, publish)
  assert.deepEqual(artifact.with, { path: 'dist' })
  assert.deepEqual(
    build.steps.filter((s) => s.run).map((s) => s.run),
    [
      'npm ci',
      'npm test',
      'npm run typecheck',
      'npm run lint',
      'npm run build',
      'node scripts/check-pages.mjs',
      'git diff --exit-code -- dist',
    ],
  )
  for (const step of build.steps.slice(0, -1)) {
    assert.equal(step.if, undefined)
    assert.equal(step['continue-on-error'], undefined)
  }
})
function check(cwd) {
  return spawnSync(process.execPath, [resolve('scripts/check-pages.mjs')], { cwd, encoding: 'utf8' })
}
test('Pages accepts a self-contained dist, rejects missing, empty, linked and unrelated files', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'third-knock-pages-'))
  t.after(() => rmSync(cwd, { recursive: true }))
  const folder = join(cwd, 'dist')
  mkdirSync(folder)
  const bundle = join(folder, 'game.js')
  const license = join(folder, 'THREE-LICENSE.txt')
  const index = join(folder, 'index.html')
  copyFileSync('index.html', index)
  copyFileSync('node_modules/three/LICENSE', license)
  assert.match(check(cwd).stderr, /Unexpected Pages payload/)
  const model = join(folder, 'cast.glb')
  copyFileSync('art/cast.glb', model)
  writeFileSync(bundle, '')
  assert.match(check(cwd).stderr, /Invalid Pages file/)
  for (const path of ['/cast.glb', 'https://invalid.example/cast.glb', '../cast.glb', './hero.glb']) {
    writeFileSync(bundle, 'loader.loadAsync("' + path + '")')
    assert.match(check(cwd).stderr, /project-relative model/)
  }
  writeFileSync(bundle, 'loader.loadAsync("./cast.glb")')
  assert.equal(check(cwd).status, 0)
  writeFileSync(model, 'fake model')
  assert.match(check(cwd).stderr, /Invalid cast header/)
  rmSync(model)
  symlinkSync(resolve('art/cast.glb'), model)
  assert.match(check(cwd).stderr, /Invalid Pages file/)
  rmSync(model)
  copyFileSync('art/cast.glb', model)
  writeFileSync(index, '<script type="module" src="/game.js"></script>')
  assert.match(check(cwd).stderr, /project-relative/)
  writeFileSync(index, '<base href="/"><script type="module" src="./game.js"></script>')
  assert.match(check(cwd).stderr, /project path/)
  copyFileSync('index.html', index)
  writeFileSync(join(folder, 'debug.json'), '{}')
  assert.match(check(cwd).stderr, /Unexpected Pages payload/)
  rmSync(join(folder, 'debug.json'))
  rmSync(bundle)
  symlinkSync(license, bundle)
  assert.match(check(cwd).stderr, /Invalid Pages file/)
})

test('the first README link opens the deployed game at the project URL', () => {
  const readme = readFileSync('README.md', 'utf8')
  assert.match(
    readme.split('\n').slice(0, 4).join('\n'),
    /\[(?:▶ )?Играть\]\(https:\/\/gorecode\.github\.io\/third-knock\/\)/,
  )
})
