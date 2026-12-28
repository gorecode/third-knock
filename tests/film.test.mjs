import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, PerspectiveCamera, HalfFloatType, UnsignedByteType } from 'three'
import { film } from '../src/film.ts'
import { Game } from '../src/game.ts'

for (const software of [true, false])
  test('post effects follow the real camera and resized depth buffer, software ' + software, () => {
    const game = new Game(),
      scene = new Scene(),
      camera = new PerspectiveCamera(49, 16 / 9, 0.045, 41)
    const draws = []
    let current
    const screen = { width: 1280, height: 720 }
    const renderer = {
      extensions: { has: () => !software },
      domElement: screen,
      setRenderTarget(frame) {
        current = frame
      },
      render(root, view) {
        view.updateMatrixWorld()
        draws.push([root, current])
      },
    }
    const draw = film(renderer, camera, software)
    camera.position.set(1, 2, 3)
    draw(scene, game)
    assert.equal(draws[0][0], scene)
    const display = draws.at(-1)[0].material.uniforms
    assert.equal(draws.at(-1)[0].material.defines.FILTER_EDGES, software ? 0 : 1)
    assert.ok(draws[0][1].depthTexture)
    assert.equal(display.zTex.value, draws[0][1].depthTexture)
    assert.equal(display.baseTex.value.type, software ? UnsignedByteType : HalfFloatType)
    assert.equal(current, null)
    const matrix = display.rayMatrix.value.clone()
    screen.width = 800
    screen.height = 450
    camera.rotation.y = 1
    game.start()
    game.step(1 / 60)
    draw(scene, game)
    assert.equal(draws[0][1].width, 800)
    assert.equal(draws[0][1].height, 450)
    assert.ok(!matrix.equals(display.rayMatrix.value))
    assert.equal(display.time.value, game.time)
    assert.equal(current, null)
  })
