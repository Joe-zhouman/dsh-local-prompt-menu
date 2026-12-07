/**
 * Pure category, grouping, sorting, and drag-and-drop reorder pipeline tests.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addCategory,
  buildMenuSections,
  canonicalizeLibrary,
  effectiveCategories,
  moveCategory,
  moveCategoryTo,
  movePromptInCategory,
  movePromptTo,
  movePromptToCategory,
  promptLabel,
  removeCategory,
  renameCategory,
  sortPromptsByTitle,
} from '../src/pipeline.mjs'

function sampleLibrary() {
  return {
    categories: ['日常', '审查', '空分类'],
    prompts: [
      { id: 'p1', title: '交接', category: '日常', text: '/handoff' },
      { id: 'p2', title: '复述', category: '日常', text: '先复述一遍' },
      { id: 'p3', title: '查Bug', category: '审查', text: '基于证据排查' },
      { id: 'p4', title: '删注释', category: '审查', text: '清理废话注释' },
      { id: 'p5', title: '杂项', category: '', text: '未归类提示词' },
    ],
  }
}

test('没有分类时 buildMenuSections 输出扁平单分组，不显示多余分类标题', () => {
  const built = buildMenuSections([
    { id: 'a', title: '一', category: '', text: '1' },
    { id: 'b', title: '', category: '', text: '第二条首行\n第二行' },
  ])
  assert.equal(built.grouped, false)
  assert.equal(built.sections.length, 1)
  assert.equal(built.sections[0].label, '')
  assert.deepEqual(built.items.map(item => item.label), ['一', '第二条首行'])
})

test('有分类时按 categories 顺序分组，默认跳过空分类，未分类排在最后', () => {
  const lib = sampleLibrary()
  const built = buildMenuSections(lib.prompts, lib.categories)
  assert.equal(built.grouped, true)
  assert.deepEqual(built.sections.map(s => s.label), ['日常', '审查', '未分类'])
  assert.deepEqual(built.sections[0].items.map(i => i.label), ['交接', '复述'])
  assert.deepEqual(built.sections[1].items.map(i => i.label), ['查Bug', '删注释'])
  assert.deepEqual(built.sections[2].items.map(i => i.label), ['杂项'])

  const withEmpty = buildMenuSections(lib.prompts, lib.categories, { includeEmptyCategories: true })
  assert.deepEqual(withEmpty.sections.map(s => s.label), ['日常', '审查', '空分类', '未分类'])
})

test('搜索同时匹配标题、分类名与正文，并支持按分类过滤', () => {
  const lib = sampleLibrary()
  const byCategoryName = buildMenuSections(lib.prompts, lib.categories, { query: '审查' })
  assert.deepEqual(byCategoryName.sections.map(s => s.label), ['审查'])
  assert.equal(byCategoryName.items.length, 2)

  const byText = buildMenuSections(lib.prompts, lib.categories, { query: 'handoff' })
  assert.deepEqual(byText.items.map(i => i.id), ['p1'])

  const filtered = buildMenuSections(lib.prompts, lib.categories, { categoryFilter: '日常' })
  assert.deepEqual(filtered.sections.map(s => s.label), ['日常'])
  assert.deepEqual(filtered.items.map(i => i.id), ['p1', 'p2'])
})

test('effectiveCategories 保留显式顺序并补全条目里出现的新分类', () => {
  const cats = effectiveCategories(
    [{ title: 'a', category: '额外', text: '1' }, { title: 'b', category: '日常', text: '2' }],
    ['日常', '审查'],
  )
  assert.deepEqual(cats, ['日常', '审查', '额外'])
})

test('addCategory / renameCategory / removeCategory 保持引用完整且不误删条目', () => {
  const lib = sampleLibrary()
  const dup = addCategory(lib, '日常')
  assert.equal(dup.added, false)
  assert.equal(dup.reason, 'duplicate')

  const added = addCategory(lib, '  写作 ')
  assert.equal(added.added, true)
  assert.deepEqual(added.library.categories, ['日常', '审查', '空分类', '写作'])

  const renamed = renameCategory(added.library, '审查', '质量把关')
  assert.equal(renamed.renamed, true)
  assert.deepEqual(renamed.library.categories, ['日常', '质量把关', '空分类', '写作'])
  assert.deepEqual(
    renamed.library.prompts.filter(p => p.category === '质量把关').map(p => p.id),
    ['p3', 'p4'],
  )

  const dupRename = renameCategory(renamed.library, '质量把关', '日常')
  assert.equal(dupRename.renamed, false)
  assert.equal(dupRename.reason, 'duplicate')

  const removed = removeCategory(renamed.library, '质量把关')
  assert.deepEqual(removed.categories, ['日常', '空分类', '写作'])
  assert.deepEqual(
    removed.prompts.filter(p => p.category === '').map(p => p.id),
    ['p3', 'p4', 'p5'],
  )
})

test('moveCategory 与 moveCategoryTo 调整分类显示顺序', () => {
  const lib = sampleLibrary()
  const up = moveCategory(lib, '审查', -1)
  assert.deepEqual(up.categories, ['审查', '日常', '空分类'])

  const dragged = moveCategoryTo(lib, '空分类', '日常', false)
  assert.deepEqual(dragged.categories, ['空分类', '日常', '审查'])

  const draggedAfter = moveCategoryTo(lib, '日常', '审查', true)
  assert.deepEqual(draggedAfter.categories, ['审查', '日常', '空分类'])
})

test('movePromptTo 支持分类内排序与跨分类拖放', () => {
  const lib = sampleLibrary()
  const within = movePromptTo(lib, 'p2', 'p1', false)
  assert.deepEqual(
    buildMenuSections(within.prompts, within.categories).sections[0].items.map(i => i.id),
    ['p2', 'p1'],
  )

  // Drag p1 (日常) after p3 (审查) -> p1 adopts category 审查 and sits right after p3
  const cross = movePromptTo(lib, 'p1', 'p3', true)
  const sections = buildMenuSections(cross.prompts, cross.categories).sections
  assert.deepEqual(sections[0].items.map(i => i.id), ['p2'])
  assert.deepEqual(sections[1].items.map(i => i.id), ['p3', 'p1', 'p4'])
  assert.equal(cross.prompts.find(p => p.id === 'p1').category, '审查')
})

test('movePromptToCategory 可把条目拖进空分类或另一个分类顶部', () => {
  const lib = sampleLibrary()
  const intoEmpty = movePromptToCategory(lib, 'p5', '空分类')
  const built = buildMenuSections(intoEmpty.prompts, intoEmpty.categories)
  assert.deepEqual(built.sections.map(s => s.label), ['日常', '审查', '空分类'])
  assert.deepEqual(built.sections[2].items.map(i => i.id), ['p5'])

  const intoTop = movePromptToCategory(lib, 'p5', '日常')
  assert.deepEqual(
    buildMenuSections(intoTop.prompts, intoTop.categories).sections[0].items.map(i => i.id),
    ['p5', 'p1', 'p2'],
  )
})

test('movePromptInCategory 只在所属分类内上下移动，不越界', () => {
  const lib = sampleLibrary()
  const movedDown = movePromptInCategory(lib, 'p1', 1)
  assert.deepEqual(
    buildMenuSections(movedDown.prompts, movedDown.categories).sections[0].items.map(i => i.id),
    ['p2', 'p1'],
  )
  // Moving first item up is a no-op
  const noop = movePromptInCategory(lib, 'p3', -1)
  assert.deepEqual(
    buildMenuSections(noop.prompts, noop.categories).sections[1].items.map(i => i.id),
    ['p3', 'p4'],
  )
})

test('sortPromptsByTitle 可按标题排序单个分类或全部分类', () => {
  const lib = {
    categories: ['组A', '组B'],
    prompts: [
      { id: '1', title: 'B2', category: '组A', text: 'x' },
      { id: '2', title: 'A1', category: '组A', text: 'x' },
      { id: '3', title: 'Z', category: '组B', text: 'x' },
      { id: '4', title: 'C', category: '组B', text: 'x' },
    ],
  }
  const onlyA = sortPromptsByTitle(lib, '组A')
  assert.deepEqual(onlyA.prompts.map(p => p.title), ['A1', 'B2', 'Z', 'C'])

  const all = sortPromptsByTitle(lib, null)
  assert.deepEqual(all.prompts.map(p => p.title), ['A1', 'B2', 'C', 'Z'])
})

test('canonicalizeLibrary 把散乱条目按分类顺序整理，同时保留同分类内相对顺序', () => {
  const res = canonicalizeLibrary(
    [
      { id: '1', title: 'b1', category: 'B', text: '1' },
      { id: '2', title: 'a1', category: 'A', text: '2' },
      { id: '3', title: 'u1', category: '', text: '3' },
      { id: '4', title: 'a2', category: 'A', text: '4' },
      { id: '5', title: 'b2', category: 'B', text: '5' },
    ],
    ['A', 'B'],
  )
  assert.deepEqual(res.categories, ['A', 'B'])
  assert.deepEqual(res.prompts.map(p => p.id), ['2', '4', '1', '5', '3'])
  assert.equal(promptLabel({ title: '  标题 ', text: 'abc' }), '标题')
})
