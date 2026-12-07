/**
 * Pure display and editing pipeline for the prompt library: category ordering,
 * grouping, search filtering, drag-and-drop reordering, and title sorting.
 *
 * Kept free of DOM and React so both the composer popover and the settings live
 * preview share the exact same grouping/order rules and every operation is
 * unit-testable in plain Node.
 * @module dsh-local-prompt-menu/src/pipeline
 */

/** Label shown for prompts without a category when named categories exist. */
export const UNCATEGORIZED_LABEL = '未分类'

/**
 * Visible menu label for one prompt: trimmed title, or first line of text
 * truncated to 48 characters.
 * @param prompt - one prompt row.
 * @returns the display label.
 */
export function promptLabel(prompt) {
  const title = String(prompt?.title ?? '').trim()
  if (title !== '') return title
  return String(prompt?.text ?? '').split('\n')[0].trim().slice(0, 48)
}

/**
 * Single-line excerpt of a prompt's body text for compact preview rows.
 * @param prompt - one prompt row.
 * @param maxChars - maximum characters before ellipsis.
 * @returns trimmed single-line snippet.
 */
export function promptSnippet(prompt, maxChars = 64) {
  const compact = String(prompt?.text ?? '').replace(/\s+/g, ' ').trim()
  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, Math.max(0, maxChars - 1))}…`
}

/**
 * Deduplicate and trim a category list while preserving order.
 * @param categories - candidate category names.
 * @returns clean ordered list of unique non-empty names.
 */
export function uniqueCategories(categories) {
  if (!Array.isArray(categories)) return []
  const seen = new Set()
  const result = []
  for (const raw of categories) {
    if (typeof raw !== 'string') continue
    const name = raw.trim()
    if (name === '' || seen.has(name)) continue
    seen.add(name)
    result.push(name)
  }
  return result
}

/**
 * Compute the effective ordered category list: explicit `categories` first,
 * followed by any non-empty `prompt.category` not yet listed (first-seen order).
 * @param prompts - prompt rows.
 * @param categories - explicit ordered category names.
 * @returns complete ordered list of unique category names.
 */
export function effectiveCategories(prompts, categories = []) {
  const ordered = uniqueCategories(categories)
  const seen = new Set(ordered)
  if (Array.isArray(prompts)) {
    for (const row of prompts) {
      const name = typeof row?.category === 'string' ? row.category.trim() : ''
      if (name === '' || seen.has(name)) continue
      seen.add(name)
      ordered.push(name)
    }
  }
  return ordered
}

/**
 * Reorder prompts into canonical display order (grouped by effective category
 * order, with uncategorized prompts last) while preserving relative order inside
 * each category.
 * @param prompts - prompt rows.
 * @param categories - explicit category order.
 * @returns `{ categories, prompts }` in canonical menu order.
 */
export function canonicalizeLibrary(prompts, categories = []) {
  const orderedCategories = effectiveCategories(prompts, categories)
  const buckets = new Map(orderedCategories.map(name => [name, []]))
  const uncategorized = []
  for (const row of prompts) {
    const name = typeof row?.category === 'string' ? row.category.trim() : ''
    const bucket = name !== '' ? buckets.get(name) : undefined
    if (bucket !== undefined) bucket.push(row)
    else uncategorized.push(row)
  }
  const orderedPrompts = [
    ...orderedCategories.flatMap(name => buckets.get(name) ?? []),
    ...uncategorized,
  ]
  return { categories: orderedCategories, prompts: orderedPrompts }
}

/**
 * Check whether one prompt matches a lowercase search needle (title, category,
 * or body text).
 * @param prompt - one prompt row.
 * @param needle - trimmed lowercase query.
 * @returns true when matched.
 */
function matchesQuery(prompt, needle) {
  if (needle === '') return true
  const haystack = `${prompt.title ?? ''}\n${prompt.category ?? ''}\n${prompt.text ?? ''}`.toLowerCase()
  return haystack.includes(needle)
}

/**
 * Build the ordered menu sections shared by the composer popover and the
 * settings live preview.
 *
 * When no named categories exist, returns a single unnamed section (`label: ''`)
 * so flat libraries render without a redundant heading. When at least one named
 * category exists, returns named category sections in `categories` order,
 * followed by an uncategorized section when uncategorized prompts exist.
 *
 * @param prompts - prompt rows (each may carry an optional stable `id`).
 * @param categories - explicit ordered category names.
 * @param opts - optional `{ query, categoryFilter, includeEmptyCategories, uncategorizedLabel }`.
 * @returns `{ sections, items, categories, grouped }`.
 */
export function buildMenuSections(prompts, categories = [], opts = {}) {
  const {
    query = '',
    categoryFilter = null,
    includeEmptyCategories = false,
    uncategorizedLabel = UNCATEGORIZED_LABEL,
  } = opts
  const needle = String(query).trim().toLowerCase()
  const orderedCategories = effectiveCategories(prompts, categories)
  const hasNamedCategories = orderedCategories.length > 0

  const buckets = new Map(orderedCategories.map(name => [name, []]))
  const uncategorized = []

  prompts.forEach((prompt, index) => {
    const category = typeof prompt.category === 'string' ? prompt.category.trim() : ''
    const item = {
      id: prompt.id ?? `idx-${String(index)}`,
      index,
      prompt,
      category,
      label: promptLabel(prompt),
      snippet: promptSnippet(prompt),
    }
    if (!matchesQuery(prompt, needle)) return
    if (category !== '' && buckets.has(category)) {
      buckets.get(category).push(item)
    } else {
      uncategorized.push(item)
    }
  })

  if (!hasNamedCategories) {
    const sections = uncategorized.length > 0
      ? [{ id: '', label: '', uncategorized: true, items: uncategorized }]
      : []
    return {
      sections,
      items: uncategorized,
      categories: [],
      grouped: false,
    }
  }

  const sections = []
  for (const name of orderedCategories) {
    if (categoryFilter !== null && categoryFilter !== name) continue
    const items = buckets.get(name) ?? []
    if (items.length === 0 && !includeEmptyCategories) continue
    sections.push({ id: name, label: name, uncategorized: false, items })
  }

  if (categoryFilter === null || categoryFilter === '') {
    if (uncategorized.length > 0) {
      sections.push({ id: '', label: uncategorizedLabel, uncategorized: true, items: uncategorized })
    }
  }

  return {
    sections,
    items: sections.flatMap(section => section.items),
    categories: orderedCategories,
    grouped: true,
  }
}

/**
 * Add a new category name to the end of `categories`. Rejects blank or duplicate
 * names without mutating the input.
 * @param library - `{ categories, prompts }`.
 * @param rawName - new category name.
 * @returns `{ library, added, reason? }`.
 */
export function addCategory(library, rawName) {
  const name = String(rawName ?? '').trim()
  const categories = effectiveCategories(library.prompts, library.categories)
  if (name === '') return { library: { categories, prompts: library.prompts }, added: false, reason: 'empty' }
  if (categories.includes(name)) return { library: { categories, prompts: library.prompts }, added: false, reason: 'duplicate' }
  return {
    library: { categories: [...categories, name], prompts: library.prompts },
    added: true,
  }
}

/**
 * Rename an existing category and update every prompt assigned to it.
 * @param library - `{ categories, prompts }`.
 * @param oldName - existing category name.
 * @param rawNewName - replacement category name.
 * @returns `{ library, renamed, reason? }`.
 */
export function renameCategory(library, oldName, rawNewName) {
  const nextName = String(rawNewName ?? '').trim()
  const categories = effectiveCategories(library.prompts, library.categories)
  if (!categories.includes(oldName)) return { library: { categories, prompts: library.prompts }, renamed: false, reason: 'missing' }
  if (nextName === '') return { library: { categories, prompts: library.prompts }, renamed: false, reason: 'empty' }
  if (nextName === oldName) return { library: { categories, prompts: library.prompts }, renamed: false, reason: 'unchanged' }
  if (categories.includes(nextName)) return { library: { categories, prompts: library.prompts }, renamed: false, reason: 'duplicate' }
  return {
    library: {
      categories: categories.map(name => (name === oldName ? nextName : name)),
      prompts: library.prompts.map(row => (row.category === oldName ? { ...row, category: nextName } : row)),
    },
    renamed: true,
  }
}

/**
 * Delete a category; prompts inside it become uncategorized (`category: ''`)
 * rather than being deleted.
 * @param library - `{ categories, prompts }`.
 * @param name - category to delete.
 * @returns updated `{ categories, prompts }`.
 */
export function removeCategory(library, name) {
  const categories = effectiveCategories(library.prompts, library.categories).filter(item => item !== name)
  const prompts = library.prompts.map(row => (row.category === name ? { ...row, category: '' } : row))
  return { categories, prompts }
}

/**
 * Move a category one or more positions (`delta = -1` up, `+1` down).
 * @param library - `{ categories, prompts }`.
 * @param name - category to move.
 * @param delta - index offset.
 * @returns updated `{ categories, prompts }`.
 */
export function moveCategory(library, name, delta) {
  const categories = effectiveCategories(library.prompts, library.categories)
  const from = categories.indexOf(name)
  const to = from + delta
  if (from < 0 || to < 0 || to >= categories.length) return { categories, prompts: library.prompts }
  const next = [...categories]
  ;[next[from], next[to]] = [next[to], next[from]]
  return { categories: next, prompts: library.prompts }
}

/**
 * Drag-and-drop reorder a category right before (or after) `targetName`.
 * @param library - `{ categories, prompts }`.
 * @param name - dragged category name.
 * @param targetName - drop-target category name.
 * @param after - true to insert after `targetName`, false for before.
 * @returns updated `{ categories, prompts }`.
 */
export function moveCategoryTo(library, name, targetName, after = false) {
  const categories = effectiveCategories(library.prompts, library.categories)
  if (name === targetName) return { categories, prompts: library.prompts }
  const from = categories.indexOf(name)
  if (from < 0 || !categories.includes(targetName)) return { categories, prompts: library.prompts }
  const next = [...categories]
  next.splice(from, 1)
  const targetAt = next.indexOf(targetName)
  next.splice(targetAt + (after ? 1 : 0), 0, name)
  return { categories: next, prompts: library.prompts }
}

/**
 * Find a prompt's array index by its stable `id` (or fall back to index if numeric).
 * @param prompts - prompt array.
 * @param id - stable prompt id.
 * @returns array index, or -1.
 */
function findPromptIndex(prompts, id) {
  return prompts.findIndex((row, index) => (row.id ?? `idx-${String(index)}`) === id)
}

/**
 * Drag-and-drop reorder one prompt before or after another prompt. When the
 * target sits in a different category, the dragged prompt adopts the target's
 * category automatically.
 * @param library - `{ categories, prompts }`.
 * @param draggedId - id of the dragged prompt.
 * @param targetId - id of the drop-target prompt.
 * @param after - true to place after target, false for before.
 * @returns updated `{ categories, prompts }`.
 */
export function movePromptTo(library, draggedId, targetId, after = false) {
  if (draggedId === targetId) return library
  const canonical = canonicalizeLibrary(library.prompts, library.categories)
  const prompts = [...canonical.prompts]
  const from = findPromptIndex(prompts, draggedId)
  const initialTarget = findPromptIndex(prompts, targetId)
  if (from < 0 || initialTarget < 0) return library
  const targetCategory = typeof prompts[initialTarget].category === 'string' ? prompts[initialTarget].category.trim() : ''
  const [moved] = prompts.splice(from, 1)
  const updated = moved.category === targetCategory ? moved : { ...moved, category: targetCategory }
  const targetAt = findPromptIndex(prompts, targetId)
  prompts.splice(targetAt + (after ? 1 : 0), 0, updated)
  return { categories: canonical.categories, prompts }
}

/**
 * Move a prompt into a target category (for example, dropping onto a category
 * header or empty category zone), placing it at the top of that category.
 * @param library - `{ categories, prompts }`.
 * @param draggedId - id of the dragged prompt.
 * @param targetCategory - destination category name (`''` for uncategorized).
 * @returns updated `{ categories, prompts }`.
 */
export function movePromptToCategory(library, draggedId, targetCategory) {
  const category = String(targetCategory ?? '').trim()
  const canonical = canonicalizeLibrary(library.prompts, library.categories)
  const prompts = [...canonical.prompts]
  const from = findPromptIndex(prompts, draggedId)
  if (from < 0) return library
  const [moved] = prompts.splice(from, 1)
  const updated = { ...moved, category }
  const firstInCategory = prompts.findIndex(row => (typeof row.category === 'string' ? row.category.trim() : '') === category)
  if (firstInCategory >= 0) {
    prompts.splice(firstInCategory, 0, updated)
  } else {
    prompts.push(updated)
  }
  return canonicalizeLibrary(prompts, canonical.categories)
}

/**
 * Move a prompt up (`-1`) or down (`+1`) within its own category.
 * @param library - `{ categories, prompts }`.
 * @param promptId - id of the prompt to move.
 * @param delta - `-1` (up) or `+1` (down).
 * @returns updated `{ categories, prompts }`.
 */
export function movePromptInCategory(library, promptId, delta) {
  const canonical = canonicalizeLibrary(library.prompts, library.categories)
  const prompts = [...canonical.prompts]
  const from = findPromptIndex(prompts, promptId)
  if (from < 0) return library
  const category = typeof prompts[from].category === 'string' ? prompts[from].category.trim() : ''
  const groupIndices = []
  prompts.forEach((row, index) => {
    const rowCat = typeof row.category === 'string' ? row.category.trim() : ''
    if (rowCat === category) groupIndices.push(index)
  })
  const pos = groupIndices.indexOf(from)
  const targetPos = pos + delta
  if (pos < 0 || targetPos < 0 || targetPos >= groupIndices.length) return library
  const targetIndex = groupIndices[targetPos]
  ;[prompts[from], prompts[targetIndex]] = [prompts[targetIndex], prompts[from]]
  return { categories: canonical.categories, prompts }
}

/**
 * Sort prompts by display label within one category, or within every category
 * when `categoryName` is `null`.
 * @param library - `{ categories, prompts }`.
 * @param categoryName - target category (`''` for uncategorized, `null` for all).
 * @returns updated `{ categories, prompts }`.
 */
export function sortPromptsByTitle(library, categoryName = null) {
  const canonical = canonicalizeLibrary(library.prompts, library.categories)
  const compare = (a, b) => promptLabel(a).localeCompare(promptLabel(b), 'zh-CN', { numeric: true, sensitivity: 'base' })
  const buckets = new Map(canonical.categories.map(name => [name, []]))
  const uncategorized = []
  for (const row of canonical.prompts) {
    const name = typeof row.category === 'string' ? row.category.trim() : ''
    if (name !== '' && buckets.has(name)) buckets.get(name).push(row)
    else uncategorized.push(row)
  }
  if (categoryName === null) {
    for (const list of buckets.values()) list.sort(compare)
    uncategorized.sort(compare)
  } else if (categoryName === '') {
    uncategorized.sort(compare)
  } else {
    buckets.get(categoryName)?.sort(compare)
  }
  const prompts = [
    ...canonical.categories.flatMap(name => buckets.get(name) ?? []),
    ...uncategorized,
  ]
  return { categories: canonical.categories, prompts }
}
