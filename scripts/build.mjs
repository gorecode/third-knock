import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/main.ts'],
  format: 'esm',
  outfile: 'dist/game.js',
  minify: true,
  bundle: true,
  legalComments: 'none',
  target: 'es2022',
})
await copyFile('index.html', 'dist/index.html')
await copyFile('node_modules/three/LICENSE', 'dist/THREE-LICENSE.txt')
await copyFile('art/cast.glb', 'dist/cast.glb')
