/**
 * The prompt file store: read, legacy fallback, categories, validation, and atomic save.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  createPromptStore,
  MAX_TEXT_BYTES,
  parseLibrary,
  parsePrompts,
  PromptListError,
  resolvePromptRoot,
  serializeLibrary,
  serializePrompts,
} from '../src/store.mjs'

/** One temp directory per test, removed afterwards. */
function harness({ legacy } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'prompt-menu-store-'))
  const file = join(root, 'prompts.yml')
  const logged = []
  const store = createPromptStore(file, { legacy: legacy ?? [], log: message => { logged.push(message) } })
  return { root, file, store, logged, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('没有文件时列表为空，来源是 file', () => {
  const h = harness()
  assert.deepEqual(h.store.rows(), [])
  assert.deepEqual(h.store.categories(), [])
  assert.equal(h.store.source(), 'file')
  h.cleanup()
})

test('没有文件但旧配置有提示词时作为回退显示，来源是 config', () => {
  const h = harness({ legacy: [{ title: '旧', text: '旧内容' }, { title: '', text: '  ' }] })
  assert.deepEqual(h.store.rows(), [{ title: '旧', text: '旧内容', category: '' }])
  assert.equal(h.store.source(), 'config')
  h.cleanup()
})

test('无分类保存写扁平 YAML 列表，再读回同样的列表', () => {
  const h = harness()
  const written = h.store.save([{ title: '审查', text: '请审查这段代码' }, { title: '', text: '第二行\n第三行' }])
  assert.deepEqual(written, [
    { title: '审查', text: '请审查这段代码', category: '' },
    { title: '', text: '第二行\n第三行', category: '' },
  ])
  assert.equal(h.store.source(), 'file')
  assert.deepEqual(h.store.rows(), written)
  assert.deepEqual(h.store.categories(), [])
  const text = readFileSync(h.file, 'utf8')
  assert.match(text, /^# 提示词菜单/)
  assert.match(text, /^- title: 审查/m)
  h.cleanup()
})

test('带分类保存写结构化 YAML，往返保留分类顺序、空分类与条目归属', () => {
  const h = harness()
  const saved = h.store.save({
    categories: ['审查', '日常', '待整理'],
    prompts: [
      { title: '交接', category: '日常', text: '/handoff' },
      { title: '查Bug', category: '审查', text: '看证据' },
      { title: '零散', category: '', text: '未分类内容' },
    ],
  })
  assert.deepEqual(saved.categories, ['审查', '日常', '待整理'])
  assert.deepEqual(saved.prompts.map(p => [p.title, p.category]), [
    ['查Bug', '审查'],
    ['交接', '日常'],
    ['零散', ''],
  ])
  const reloaded = parseLibrary(readFileSync(h.file, 'utf8'))
  assert.deepEqual(reloaded, saved)
  assert.deepEqual(h.store.categories(), ['审查', '日常', '待整理'])
  h.cleanup()
})

test('手写旧版扁平列表里直接加 category 字段也能自动识别分类', () => {
  const parsed = parseLibrary(`
- title: 一
  category: 需求
  text: 第一条
- title: 二
  text: 第二条
- title: 三
  category: 审查
  text: 第三条
`)
  assert.deepEqual(parsed.categories, ['需求', '审查'])
  assert.deepEqual(parsed.prompts.map(p => [p.title, p.category]), [
    ['一', '需求'],
    ['三', '审查'],
    ['二', ''],
  ])
})

test('往返保留反斜杠、引号与多行原文', () => {
  const h = harness()
  const tricky = 'Path C:\\Users\\joe\nregex ^\\d+$\nquote "x" and \'y\'\n\n# hash line'
  h.store.save([{ title: 'tricky', text: tricky }])
  assert.equal(h.store.rows()[0].text, tricky)
  assert.equal(parsePrompts(readFileSync(h.file, 'utf8'))[0].text, tricky)
  h.cleanup()
})

test('外部编辑文件后下一次读取能看到新内容（mtime/size 签名）', async () => {
  const h = harness()
  h.store.save([{ title: 'a', text: 'a' }])
  assert.equal(h.store.rows().length, 1)
  await new Promise(done => setTimeout(done, 20))
  writeFileSync(h.file, serializeLibrary({
    categories: ['新建'],
    prompts: [{ title: 'b', category: '新建', text: 'b' }, { title: 'c', category: '新建', text: 'c' }],
  }), 'utf8')
  assert.deepEqual(h.store.categories(), ['新建'])
  assert.deepEqual(h.store.rows().map(row => row.title), ['b', 'c'])
  h.cleanup()
})

test('文件损坏时记日志并退化为空列表，不抛给调用方', () => {
  const h = harness()
  writeFileSync(h.file, '- title: [unclosed\n', 'utf8')
  assert.deepEqual(h.store.rows(), [])
  assert.deepEqual(h.store.categories(), [])
  assert.equal(h.logged.length, 1)
  assert.match(h.logged[0], /unusable/)
  h.cleanup()
})

test('校验拒绝非数组、空 text、非法 category、超长文本', () => {
  const h = harness()
  assert.throws(() => h.store.save(null), PromptListError)
  assert.throws(() => h.store.save([{ title: 'x', text: '  ' }]), PromptListError)
  assert.throws(() => h.store.save([{ title: 'x' }]), PromptListError)
  assert.throws(() => h.store.save([{ title: 'x', category: 123, text: 'ok' }]), PromptListError)
  assert.throws(() => h.store.save({ prompts: [], categories: [123] }), PromptListError)
  assert.throws(() => h.store.save([{ title: 'x', text: 'a'.repeat(MAX_TEXT_BYTES + 1) }]), PromptListError)
  assert.deepEqual(h.store.rows(), [], '被拒绝的保存不能留下文件')
  h.cleanup()
})

test('保存后文件可被手写覆盖成任意条目顺序（顺序即菜单顺序）', () => {
  const h = harness()
  h.store.save([{ title: '一', text: '1' }, { title: '二', text: '2' }])
  writeFileSync(h.file, serializePrompts([{ title: '二', text: '2' }, { title: '一', text: '1' }]), 'utf8')
  assert.deepEqual(h.store.rows().map(row => row.title), ['二', '一'])
  h.cleanup()
})

test('resolvePromptRoot 跟随 DSH_HOME，否则落在 ~/.dsh', () => {
  assert.equal(resolvePromptRoot({ DSH_HOME: 'L:\\dsh\\.dsh-home' }, 'C:\\Users\\joe'), join('L:\\dsh\\.dsh-home', 'prompt-menu'))
  assert.equal(resolvePromptRoot({}, 'C:\\Users\\joe'), join('C:\\Users\\joe', '.dsh', 'prompt-menu'))
})
