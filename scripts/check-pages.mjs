import { checkCast } from './check-cast.mjs'
import { deepStrictEqual, ok } from 'node:assert/strict'
import { lstat, readdir, readFile } from 'node:fs/promises'

const expected = ['THREE-LICENSE.txt', 'cast.glb', 'game.js', 'index.html']
ok((await lstat('dist')).isDirectory(), 'dist must be a real directory')
deepStrictEqual((await readdir('dist')).sort(), expected, 'Unexpected Pages payload')
for (const name of expected) {
  const file = await lstat(`dist/${name}`)
  ok(file.isFile() && file.size > 0 && file.nlink === 1, `Invalid Pages file: ${name}`)
}

const html = await readFile('dist/index.html', 'utf8')
ok(!/<base\b/i.test(html), 'Pages must use the project path')
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)]
deepStrictEqual(
  scripts.map((match) => match[1]),
  ['./game.js'],
  'Expected the project-relative bundle',
)
checkCast(await readFile('dist/cast.glb'))
const bundle = await readFile('dist/game.js', 'utf8')
const models = [...bundle.matchAll(/\.loadAsync\(["']([^"']+\.glb)["']\)/g)]
deepStrictEqual(
  models.map((match) => match[1]),
  ['./cast.glb'],
  'Expected the project-relative model',
)
