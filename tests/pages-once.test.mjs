import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import assert from 'node:assert/strict'
import test from 'node:test'

const workflow = parse(readFileSync('.github/workflows/pages-once.yml', 'utf8'))
const main = parse(readFileSync('.github/workflows/pages.yml', 'utf8'))
const revision = '1ae8faa8b8f26b7d221559b3a69dc7e2eb272ec1'
const guard =
  "github.repository == 'gorecode/third-knock' && github.event_name == 'push' && github.ref == 'refs/heads/feature/pages-b-1ae8faa' && github.event.created && github.run_attempt == 1"

function verify(w) {
  assert.deepEqual(w.on, { push: { branches: ['feature/pages-b-1ae8faa'] } })
  assert.deepEqual(w.permissions, { contents: 'read' })
  assert.deepEqual(Object.keys(w.jobs), ['build', 'deploy'])
  assert.deepEqual(w.jobs.deploy, { ...main.jobs.deploy, if: guard })
  const build = structuredClone(main.jobs.build)
  build.if = guard
  build.steps[0].with.ref = revision
  build.steps.at(-1).if = guard
  build.steps.splice(2, 0, { run: `test "$(git rev-parse HEAD)" = ${revision}` })
  build.steps.splice(-1, 0, { run: 'sha256sum -c evidence/v2/SHA256SUMS' })
  assert.deepEqual(w.jobs.build, build)
}

test('B publishes the pinned build on branch creation once, with all main checks', () => {
  verify(workflow)
})

test('the release gate rejects broader permissions, unpinned inputs and missing checks', () => {
  for (const mutate of [
    (w) => w.on.push.branches.push('main'),
    (w) => {
      w.jobs.build.if = 'always()'
    },
    (w) => {
      w.jobs.deploy.if = 'success()'
    },
    (w) => {
      w.jobs.build.steps[0].with.ref = 'main'
    },
    (w) => w.jobs.build.steps.splice(-2, 1),
    (w) => {
      w.jobs.build.steps.at(-1).with.path = '.'
    },
    (w) => {
      w.jobs.deploy.environment.name = 'other'
    },
  ]) {
    const changed = structuredClone(workflow)
    mutate(changed)
    assert.throws(() => verify(changed), assert.AssertionError)
  }
})
