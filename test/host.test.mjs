/**
 * Built-artifact integration: the Host half registers its route and the route
 * reads and writes the prompt library under `$DSH_HOME`.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { SEED_CATEGORIES, SEED_PROMPTS } from '../src/seed.mjs'

const home = mkdtempSync(join(tmpdir(), 'prompt-menu-host-'))
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = home
after(() => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  rmSync(home, { recursive: true, force: true })
})

const host = await import(pathToFileURL(new URL('../lib/index.js', import.meta.url).pathname.slice(1)).href)

/** Apply the Host half and capture the registered routes. */
function applyHost({ legacy = [] } = {}) {
  const registered = []
  const logged = []
  const ctx = {
    logger: { warn: message => { logged.push(message) } },
    effect: factory => { factory() },
    webServer: { register: registration => { registered.push(registration); return () => {} } },
  }
  host.apply(ctx, host.Config({ prompts: legacy }))
  return { registered, logged }
}

/** Drive one registered route without a socket. */
async function call(registration, { method = 'GET', body = '', host: requestHost = '127.0.0.1:19881' } = {}) {
  const req = {
    method,
    url: registration.path,
    headers: { host: requestHost },
    async *[Symbol.asyncIterator]() { yield Buffer.from(body) },
  }
  const res = {
    statusCode: undefined,
    body: '',
    writeHead(code) { this.statusCode = code },
    end(chunk) { this.body = chunk ?? '' },
  }
  await registration.handler(req, res)
  return res
}

test('Host 半区注册一条 exact 路由', () => {
  const { registered } = applyHost()
  assert.equal(registered.length, 1)
  assert.deepEqual({ kind: registered[0].kind, path: registered[0].path }, { kind: 'exact', path: '/plugins/prompt-menu/prompts' })
})

test('路由把写完的列表与分类读回来，文件落在 $DSH_HOME/prompt-menu/prompts.yml', async () => {
  const { registered } = applyHost()
  const save = await call(registered[0], {
    method: 'POST',
    body: JSON.stringify({
      categories: ['审查'],
      prompts: [{ title: '审查', category: '审查', text: '请审查' }],
    }),
  })
  assert.equal(save.statusCode, 200)
  const read = await call(registered[0])
  assert.equal(read.statusCode, 200)
  const payload = JSON.parse(read.body)
  assert.deepEqual(payload.prompts, [{ title: '审查', category: '审查', text: '请审查' }])
  assert.deepEqual(payload.categories, ['审查'])
  assert.equal(payload.file, join(home, 'prompt-menu', 'prompts.yml'))
  assert.match(readFileSync(payload.file, 'utf8'), /title: 审查/)
})

test('全新 home（没有文件也没有旧配置）首次启动写入带分类的示例库', async () => {
  const freshHome = mkdtempSync(join(tmpdir(), 'prompt-menu-host-seed-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = freshHome
  try {
    const { registered } = applyHost()
    const res = await call(registered[0])
    const payload = JSON.parse(res.body)
    assert.equal(payload.source, 'file')
    assert.equal(payload.prompts.length, SEED_PROMPTS.length)
    assert.deepEqual(payload.categories, SEED_CATEGORIES)
    assert.equal(payload.prompts[0].title, 'handoff读取')
    assert.match(readFileSync(join(freshHome, 'prompt-menu', 'prompts.yml'), 'utf8'), /handoff读取/)
  } finally {
    process.env.DSH_HOME = savedHome
    rmSync(freshHome, { recursive: true, force: true })
  }
})

test('旧 Config 列表在文件不存在时可见，保存后文件接管', async () => {
  const freshHome = mkdtempSync(join(tmpdir(), 'prompt-menu-host-legacy-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = freshHome
  try {
    const { registered } = applyHost({ legacy: [{ title: '旧', text: '旧内容' }] })
    const before = JSON.parse((await call(registered[0])).body)
    assert.equal(before.source, 'config')
    assert.deepEqual(before.prompts, [{ title: '旧', text: '旧内容', category: '' }])
    await call(registered[0], { method: 'POST', body: JSON.stringify({ prompts: [{ title: '新', text: '新内容' }] }) })
    const after = JSON.parse((await call(registered[0])).body)
    assert.equal(after.source, 'file')
    assert.deepEqual(after.prompts, [{ title: '新', text: '新内容', category: '' }])
  } finally {
    process.env.DSH_HOME = savedHome
    rmSync(freshHome, { recursive: true, force: true })
  }
})
