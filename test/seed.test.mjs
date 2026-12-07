/**
 * The seeded example library: it matches the repository examples file, validates,
 * and lands on disk as an ordinary categorized prompt file.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { renderSeedModule, TARGET, EXAMPLES } from '../scripts/build-seed.mjs'
import { SEED_CATEGORIES, SEED_PROMPTS, seedPromptsFile } from '../src/seed.mjs'
import { normalizeLibrary, parseLibrary } from '../src/store.mjs'

/** The seeded examples plus a temp directory to write them into. */
function harness() {
  const root = mkdtempSync(join(tmpdir(), 'prompt-menu-seed-'))
  return { root, file: join(root, 'prompts.yml'), cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('生成的 seed-data.mjs 与 examples/prompts.yml 一致', () => {
  const committed = readFileSync(TARGET, 'utf8')
  const generated = renderSeedModule(readFileSync(EXAMPLES, 'utf8'))
  assert.equal(committed, generated, '改了 examples/prompts.yml 之后要重跑 node scripts/build-seed.mjs')
})

test('示例库与 examples/prompts.yml 条数和分类一致，且每条都合法', () => {
  const examples = parseLibrary(readFileSync(EXAMPLES, 'utf8'))
  assert.deepEqual(SEED_CATEGORIES, examples.categories)
  assert.equal(SEED_PROMPTS.length, examples.prompts.length)
  assert.ok(SEED_CATEGORIES.length > 0)
  assert.ok(SEED_PROMPTS.length > 0)
  assert.doesNotThrow(() => normalizeLibrary({ categories: SEED_CATEGORIES, prompts: SEED_PROMPTS }))
  assert.equal(SEED_PROMPTS[0].title, 'handoff读取')
})

test('seedPromptsFile 写出可直接读回的带分类提示词文件', () => {
  const h = harness()
  const written = seedPromptsFile(h.file)
  assert.deepEqual(written, SEED_PROMPTS)
  assert.deepEqual(parseLibrary(readFileSync(h.file, 'utf8')), {
    categories: SEED_CATEGORIES,
    prompts: SEED_PROMPTS,
  })
  h.cleanup()
})

test('seedPromptsFile 记录一条日志，说明写入了多少条', () => {
  const h = harness()
  const logged = []
  seedPromptsFile(h.file, message => { logged.push(message) })
  assert.equal(logged.length, 1)
  assert.match(logged[0], new RegExp(`seeded ${String(SEED_PROMPTS.length)} example prompts`))
  h.cleanup()
})
