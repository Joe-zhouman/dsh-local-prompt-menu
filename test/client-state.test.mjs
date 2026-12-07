/**
 * The browser half's store: decoding the Host's payload and the fetch-backed
 * refresh/save cycle, without a renderer.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPromptState, decodePrompts } from '../src/client-state.mjs'

/**
 * Replace global fetch for one test.
 * @param handler - receives (url, init) and returns `{status, ok, json}`.
 * @returns the calls seen and a restore function.
 */
function stubFetch(handler) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return handler(url, init)
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

/** A ready GET response carrying one prompt. */
const GET_OK = {
  ok: true,
  status: 200,
  json: async () => ({ prompts: [{ title: '审查', text: '请审查' }], file: 'L:/dsh/.dsh-home/prompt-menu/prompts.yml', source: 'file' }),
}

test('decodePrompts 只保留合法行，并给出文件与来源', () => {
  assert.deepEqual(
    decodePrompts({ prompts: [{ title: 'a', text: 'b' }, { title: 1, text: 'c' }, { title: 'd' }, null], file: 'x', source: 'config' }),
    { rows: [{ title: 'a', text: 'b' }, { title: '', text: 'c' }], file: 'x', source: 'config' },
  )
  assert.deepEqual(decodePrompts(null), { rows: [], file: '', source: 'file' })
})

test('refresh 拉到列表后进入 ready', async () => {
  const stub = stubFetch(() => GET_OK)
  const state = createPromptState()
  await state.refresh()
  const snapshot = state.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.deepEqual(snapshot.rows, [{ title: '审查', text: '请审查' }])
  assert.match(snapshot.file, /prompts\.yml$/)
  assert.equal(stub.calls[0].url, '/plugins/prompt-menu/prompts')
  stub.restore()
})

test('refresh 失败时保留已有列表，错误放在 error 里', async () => {
  const stub = stubFetch(() => GET_OK)
  const state = createPromptState()
  await state.refresh()
  stub.restore()
  const failing = stubFetch(() => ({ ok: false, status: 500, json: async () => ({}) }))
  await state.refresh()
  const snapshot = state.getSnapshot()
  assert.equal(snapshot.status, 'ready', '有旧列表时不退回 error')
  assert.deepEqual(snapshot.rows, [{ title: '审查', text: '请审查' }])
  assert.match(snapshot.error, /500/)
  failing.restore()
})

test('首次 refresh 失败时进入 error', async () => {
  const stub = stubFetch(() => ({ ok: false, status: 403, json: async () => ({}) }))
  const state = createPromptState()
  await state.refresh()
  assert.equal(state.getSnapshot().status, 'error')
  stub.restore()
})

test('save 用 POST 发整表，成功后把 Host 的应答写回快照', async () => {
  const stub = stubFetch((url, init) => {
    if (init.method === 'POST') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ prompts: JSON.parse(init.body).prompts, file: 'f.yml', source: 'file' }),
      }
    }
    return GET_OK
  })
  const state = createPromptState()
  await state.refresh()
  const accepted = await state.save([{ title: '新', text: '新内容' }])
  assert.equal(accepted, true)
  const post = stub.calls.find(call => call.init?.method === 'POST')
  assert.deepEqual(JSON.parse(post.init.body), { prompts: [{ title: '新', text: '新内容' }] })
  assert.deepEqual(state.getSnapshot().rows, [{ title: '新', text: '新内容' }])
  assert.equal(state.getSnapshot().saving, false)
  stub.restore()
})

test('save 失败返回 false，错误保留在快照里', async () => {
  const stub = stubFetch(() => ({ ok: false, status: 400, json: async () => ({ error: 'text 不能为空' }) }))
  const state = createPromptState()
  const accepted = await state.save([{ title: 'x', text: ' ' }])
  assert.equal(accepted, false)
  assert.equal(state.getSnapshot().error, 'text 不能为空')
  assert.equal(state.getSnapshot().saving, false)
  stub.restore()
})
