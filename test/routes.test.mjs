/**
 * The prompt route: loopback guard, read, replace (with categories), and input rejection.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createRoutes } from '../src/routes.mjs'
import { createPromptStore } from '../src/store.mjs'

/**
 * Build the route plus a caller that drives it without a socket.
 * @param options - the Host header, Origin, and a store override.
 * @returns the route table, the call helper, and the log sink.
 */
function harness({ host = '127.0.0.1:19881', origin, store } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'prompt-menu-routes-'))
  const logged = []
  const target = store ?? createPromptStore(join(root, 'prompts.yml'), { log: message => { logged.push(message) } })
  const routes = createRoutes({ store: target, log: message => { logged.push(message) } })
  const call = async ({ method = 'GET', body = '' } = {}) => {
    const route = routes[0]
    const req = {
      method,
      url: route.path,
      headers: { host, ...origin === undefined ? {} : { origin } },
      async *[Symbol.asyncIterator]() { yield Buffer.from(body) },
    }
    const res = {
      statusCode: undefined,
      headers: undefined,
      body: '',
      writeHead(code, headers) { this.statusCode = code; this.headers = headers },
      end(chunk) { this.body = chunk ?? '' },
    }
    await route.handler(req, res)
    return res
  }
  return { routes, call, logged, root, store: target, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('路由是 exact 且路径正确', () => {
  const h = harness()
  assert.deepEqual(h.routes.map(route => [route.kind, route.path]), [['exact', '/plugins/prompt-menu/prompts']])
  h.cleanup()
})

test('GET 返回提示词、分类、文件路径与来源', async () => {
  const h = harness()
  await h.call({
    method: 'POST',
    body: JSON.stringify({
      categories: ['质量', '日常'],
      prompts: [{ title: '审查', category: '质量', text: '请审查' }],
    }),
  })
  const res = await h.call()
  assert.equal(res.statusCode, 200)
  const payload = JSON.parse(res.body)
  assert.deepEqual(payload.prompts, [{ title: '审查', category: '质量', text: '请审查' }])
  assert.deepEqual(payload.categories, ['质量', '日常'])
  assert.equal(payload.source, 'file')
  assert.match(payload.file, /prompts\.yml$/)
  h.cleanup()
})

test('POST 整表替换，分类、排序、删除与新增一次生效', async () => {
  const h = harness()
  await h.call({ method: 'POST', body: JSON.stringify({ prompts: [{ title: 'a', text: 'a' }, { title: 'b', text: 'b' }] }) })
  const res = await h.call({
    method: 'POST',
    body: JSON.stringify({
      categories: ['分组1'],
      prompts: [{ title: 'b', category: '分组1', text: 'b2' }],
    }),
  })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(JSON.parse(res.body).prompts, [{ title: 'b', category: '分组1', text: 'b2' }])
  assert.deepEqual(JSON.parse(res.body).categories, ['分组1'])
  const read = JSON.parse((await h.call()).body)
  assert.deepEqual(read.prompts, [{ title: 'b', category: '分组1', text: 'b2' }])
  assert.deepEqual(read.categories, ['分组1'])
  h.cleanup()
})

test('非 loopback Host 被拒绝', async () => {
  const h = harness({ host: 'evil.example.com' })
  const res = await h.call()
  assert.equal(res.statusCode, 403)
  assert.match(h.logged.join('\n'), /loopback/)
  h.cleanup()
})

test('Origin 与 Host 不一致的请求被拒绝', async () => {
  const h = harness({ origin: 'http://evil.example.com' })
  const res = await h.call()
  assert.equal(res.statusCode, 403)
  h.cleanup()
})

test('同源 Origin 被接受', async () => {
  const h = harness({ origin: 'http://127.0.0.1:19881' })
  const res = await h.call()
  assert.equal(res.statusCode, 200)
  h.cleanup()
})

test('不支持的方法返回 405', async () => {
  const h = harness()
  const res = await h.call({ method: 'DELETE' })
  assert.equal(res.statusCode, 405)
  h.cleanup()
})

test('请求体不是 JSON 对象或缺少 prompts 时返回 400', async () => {
  const h = harness()
  for (const body of ['not json', 'null', '[]', '{}', '{"prompts": "x"}']) {
    const res = await h.call({ method: 'POST', body })
    assert.equal(res.statusCode, 400, body)
  }
  h.cleanup()
})

test('校验失败是 400，存储失败是 500 且记日志', async () => {
  const h = harness()
  const invalid = await h.call({ method: 'POST', body: JSON.stringify({ prompts: [{ title: 'x', text: ' ' }] }) })
  assert.equal(invalid.statusCode, 400)

  const failing = {
    file: 'x',
    rows: () => [],
    categories: () => [],
    source: () => 'file',
    save: () => { throw new Error('disk on fire') },
  }
  const f = harness({ store: failing })
  const failed = await f.call({ method: 'POST', body: JSON.stringify({ prompts: [{ title: 'x', text: 'x' }] }) })
  assert.equal(failed.statusCode, 500)
  assert.match(f.logged.join('\n'), /disk on fire/)
  f.cleanup()
  h.cleanup()
})
