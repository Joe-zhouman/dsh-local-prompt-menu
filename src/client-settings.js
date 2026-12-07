/**
 * Settings section for the prompt-menu bundle:
 * 1. Category management & drag-and-drop category ordering
 * 2. Live menu preview showing the exact sorted result, with drag-and-drop
 *    prompt reordering within and across categories
 * 3. Collapsible category-grouped prompt editor
 * 4. Sticky save bar + unsaved-changes leave guard
 * @module dsh-local-prompt-menu/src/client-settings
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  addCategory,
  buildMenuSections,
  canonicalizeLibrary,
  moveCategory,
  moveCategoryTo,
  movePromptInCategory,
  movePromptTo,
  movePromptToCategory,
  removeCategory,
  renameCategory,
  sortPromptsByTitle,
  UNCATEGORIZED_LABEL,
} from './pipeline.mjs'
import {
  CommitInput,
  Fold,
  IconArrowDown,
  IconArrowUp,
  PromptMenuPreview,
  useFolded,
} from './client-preview.js'

const h = React.createElement

let nextDraftUid = 1
function allocUid() {
  const id = `p-${String(nextDraftUid)}`
  nextDraftUid += 1
  return id
}

/**
 * Convert stored rows + categories into draft state carrying stable row ids.
 * @param snapshot - client store snapshot.
 * @returns `{ categories, prompts }`.
 */
function draftFromSnapshot(snapshot) {
  const prompts = (snapshot.rows ?? []).map(row => ({
    id: allocUid(),
    title: row.title ?? '',
    text: row.text ?? '',
    category: typeof row.category === 'string' ? row.category.trim() : '',
  }))
  return canonicalizeLibrary(prompts, snapshot.categories ?? [])
}

/**
 * Serialize a library into a comparable JSON fingerprint for dirty detection.
 * @param library - `{ categories, prompts }`.
 * @returns canonical string fingerprint.
 */
function serializeComparable(library) {
  const normalized = {
    categories: library.categories ?? [],
    prompts: (library.prompts ?? []).map(row => ({
      title: String(row.title ?? '').trim(),
      category: String(row.category ?? '').trim(),
      text: String(row.text ?? ''),
    })),
  }
  return JSON.stringify(normalized)
}

/**
 * Subscribe one component to the shared prompt store.
 * @param state - store returned by `createPromptState`.
 * @returns current snapshot.
 */
function usePromptSnapshot(state) {
  return React.useSyncExternalStore(
    React.useCallback(listener => state.subscribe(listener), [state]),
    React.useCallback(() => state.getSnapshot(), [state]),
  )
}

/**
 * Build the `settings.section` React component for managing prompt categories,
 * menu ordering, live preview, and prompt content.
 * @param state - shared prompt store.
 * @param copy - Chinese copy dictionary.
 * @returns React component.
 */
export function createSettings(state, copy) {
  return function PromptMenuSettingsPage() {
    const snapshot = usePromptSnapshot(state)
    const [draft, setDraft] = React.useState(() => (
      snapshot.status === 'ready' ? draftFromSnapshot(snapshot) : { categories: [], prompts: [] }
    ))
    const [dirty, setDirty] = React.useState(false)
    const [status, setStatus] = React.useState('idle') // 'idle' | 'saving' | 'saved' | 'failed'
    const [newCategoryName, setNewCategoryName] = React.useState('')
    const [categoryNotice, setCategoryNotice] = React.useState('')
    const [catDrag, setCatDrag] = React.useState(null) // { name, over, after }
    const catDragRef = React.useRef(null)
    const [editorQuery, setEditorQuery] = React.useState('')
    const [editorCategory, setEditorCategory] = React.useState('__all__')
    const [folded, toggleFold, ensureOpen] = useFolded()
    const [leave, setLeave] = React.useState(null) // { resume }
    const bypassRef = React.useRef(false)

    // Adopt the stored library whenever it updates, unless the user has unsaved draft edits.
    React.useEffect(() => {
      if (snapshot.status !== 'ready' || dirty) return
      setDraft(draftFromSnapshot(snapshot))
    }, [snapshot, dirty])

    const savedFingerprint = React.useMemo(
      () => serializeComparable({ categories: snapshot.categories, prompts: snapshot.rows }),
      [snapshot.categories, snapshot.rows],
    )

    const updateDraft = React.useCallback((updater) => {
      setCategoryNotice('')
      setStatus('idle')
      setDraft(prev => {
        const next = updater(prev)
        setDirty(serializeComparable(next) !== savedFingerprint)
        return next
      })
    }, [savedFingerprint])

    const discardDraft = React.useCallback(() => {
      setDraft(draftFromSnapshot(snapshot))
      setDirty(false)
      setStatus('idle')
      setCategoryNotice('')
    }, [snapshot])

    const save = React.useCallback(async () => {
      const cleanedPrompts = draft.prompts
        .map(row => ({
          title: row.title.trim(),
          category: row.category.trim(),
          text: row.text,
        }))
        .filter(row => row.text.trim() !== '')
      setStatus('saving')
      const accepted = await state.save({ prompts: cleanedPrompts, categories: draft.categories })
      setStatus(accepted ? 'saved' : 'failed')
      if (accepted) setDirty(false)
      return accepted
    }, [draft, state])

    // Warn before closing tab with unsaved changes.
    React.useEffect(() => {
      if (!dirty) return undefined
      const warn = event => { event.preventDefault(); event.returnValue = '' }
      window.addEventListener('beforeunload', warn)
      return () => { window.removeEventListener('beforeunload', warn) }
    }, [dirty])

    // Leave guard inside the DSH settings modal, matching dsh-model-picker-control.
    React.useEffect(() => {
      if (!dirty) return undefined
      const PANEL = '[data-shortcut-modal="settings"]'
      const leaving = target => {
        if (!(target instanceof Element) || target.closest(PANEL) === null || target.closest('.dsh-pm-settings, .dsh-pm-leave') !== null) return false
        const button = target.closest('button')
        if (target.closest('nav') !== null) return button !== null && button.getAttribute('aria-current') !== 'true'
        if (button !== null) return button === button.parentElement?.lastElementChild && button.parentElement?.parentElement?.parentElement?.matches(PANEL) === true
        return target.getAttribute('aria-hidden') === 'true' && target.parentElement?.getAttribute('role') === 'presentation'
      }
      const replay = fn => () => { bypassRef.current = true; try { fn() } finally { bypassRef.current = false } }
      const onClick = event => {
        if (bypassRef.current || !leaving(event.target)) return
        event.preventDefault()
        event.stopPropagation()
        const target = event.target.closest('button') ?? event.target
        setLeave({
          resume: replay(() => (
            typeof target.click === 'function'
              ? target.click()
              : target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
          )),
        })
      }
      const onKey = event => {
        if (bypassRef.current || event.key !== 'Escape' || !(event.target instanceof Element) || event.target.closest(PANEL) === null) return
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || document.querySelector('.dsh-pm-leave') !== null) return
        event.preventDefault()
        event.stopPropagation()
        const from = event.target
        setLeave({
          resume: replay(() => { from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) }),
        })
      }
      document.addEventListener('click', onClick, true)
      document.addEventListener('keydown', onKey, true)
      return () => {
        document.removeEventListener('click', onClick, true)
        document.removeEventListener('keydown', onKey, true)
      }
    }, [dirty])

    const leaveAnd = async (shouldSave) => {
      const go = leave?.resume
      if (shouldSave) {
        const ok = await save()
        if (!ok) { setLeave(null); return }
      } else {
        discardDraft()
      }
      setLeave(null)
      setTimeout(() => { go?.() }, 0)
    }

    const loading = snapshot.status === 'loading'
    const disabled = snapshot.status !== 'ready'
    const saving = status === 'saving'
    const emptyText = draft.prompts.some(row => row.text.trim() === '')

    // Category count lookup
    const countByCategory = React.useMemo(() => {
      const counts = new Map()
      for (const row of draft.prompts) {
        const key = row.category.trim()
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      return counts
    }, [draft.prompts])

    const setCatDragState = (next) => {
      catDragRef.current = next
      setCatDrag(next)
    }

    const handleAddCategory = () => {
      const trimmed = newCategoryName.trim()
      if (trimmed === '') return
      const result = addCategory(draft, trimmed)
      if (!result.added) {
        if (result.reason === 'duplicate') setCategoryNotice(`分类「${trimmed}」已存在`)
        return
      }
      updateDraft(() => result.library)
      setNewCategoryName('')
    }

    const handleRenameCategory = (oldName, nextName) => {
      const result = renameCategory(draft, oldName, nextName)
      if (!result.renamed) {
        if (result.reason === 'duplicate') setCategoryNotice(`分类「${nextName}」已存在`)
        return false
      }
      updateDraft(() => result.library)
      if (editorCategory === oldName) setEditorCategory(nextName)
      return true
    }

    const handleRemoveCategory = (name) => {
      updateDraft(prev => removeCategory(prev, name))
      if (editorCategory === name) setEditorCategory('__all__')
    }

    const addPrompt = (category = '') => {
      const nextId = allocUid()
      const cleanCategory = category === '__all__' ? '' : category
      updateDraft(prev => ({
        ...prev,
        prompts: [...prev.prompts, { id: nextId, title: '', text: '', category: cleanCategory }],
      }))
      ensureOpen('prompts')
      ensureOpen(`cat:${cleanCategory}`)
      setTimeout(() => {
        const el = document.getElementById(`dsh-pm-edit-${nextId}`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        const input = el?.querySelector('input')
        input?.focus()
      }, 0)
    }

    const editPrompt = (id, field, value) => {
      updateDraft(prev => ({
        ...prev,
        prompts: prev.prompts.map(row => (row.id === id ? { ...row, [field]: value } : row)),
      }))
      if (field === 'category') ensureOpen(`cat:${value}`)
    }

    const removePrompt = (id) => {
      updateDraft(prev => ({
        ...prev,
        prompts: prev.prompts.filter(row => row.id !== id),
      }))
    }

    const jumpToPrompt = (id, categoryId) => {
      ensureOpen('prompts')
      ensureOpen(`cat:${categoryId}`)
      setEditorQuery('')
      setEditorCategory('__all__')
      setTimeout(() => {
        const el = document.getElementById(`dsh-pm-edit-${id}`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        const input = el?.querySelector('input')
        input?.focus()
      }, 20)
    }

    const editorBuilt = React.useMemo(
      () => buildMenuSections(draft.prompts, draft.categories, {
        query: editorQuery,
        categoryFilter: editorCategory === '__all__' ? null : editorCategory,
        includeEmptyCategories: editorQuery.trim() === '' && editorCategory !== '',
        uncategorizedLabel: UNCATEGORIZED_LABEL,
      }),
      [draft.prompts, draft.categories, editorQuery, editorCategory],
    )

    const foldProps = { folded, onToggle: toggleFold }
    const catDropAfter = event => {
      const rect = event.currentTarget.getBoundingClientRect()
      return event.clientY > rect.top + rect.height / 2
    }

    const statusNode = snapshot.error !== null && status === 'failed'
      ? h('span', { className: 'dsh-pm-status', 'data-tone': 'error', role: 'alert' }, `${copy.failed}：${snapshot.error}`)
      : emptyText
        ? h('span', { className: 'dsh-pm-status', 'data-tone': 'warn' }, copy.emptyText)
        : saving
          ? h('span', { className: 'dsh-pm-status' }, copy.saving)
          : dirty
            ? h('span', { className: 'dsh-pm-status', 'data-tone': 'warn' }, copy.unsaved)
            : status === 'saved'
              ? h('span', { className: 'dsh-pm-status dsh-pm-hint' }, copy.saved)
              : h('span', { className: 'dsh-pm-status dsh-pm-hint' }, copy.synced)

    return h('section', { className: 'dsh-pm-settings' },
      h('div', { className: 'dsh-pm-topMeta' },
        h('p', { className: 'dsh-pm-hint' }, loading ? copy.loading : copy.intro),
        snapshot.file !== '' ? h('p', { className: 'dsh-pm-hint' }, `${copy.storage}：${snapshot.file}`) : null,
        snapshot.error !== null && status !== 'failed'
          ? h('p', { className: 'dsh-pm-warn' },
            `${copy.loadFailed}：${snapshot.error} `,
            h(Button, { variant: 'ghost', size: 'sm', onClick: () => { void state.refresh() } }, copy.retry))
          : null,
        snapshot.source === 'config' && snapshot.status === 'ready'
          ? h('p', { className: 'dsh-pm-note' }, copy.legacy)
          : null),

      // ---- 1. Categories & menu section order ----
      h('section', { className: 'dsh-pm-sec' },
        h(Fold, {
          id: 'categories',
          ...foldProps,
          title: h('h3', null, copy.categoriesTitle),
          summary: draft.categories.length === 0 ? '未分类' : `${String(draft.categories.length)} 个分类`,
        },
        h('div', { className: 'dsh-pm-hint' }, copy.categoriesHint),
        h('div', { className: 'dsh-pm-card' },
          draft.categories.length === 0
            ? h('div', { className: 'dsh-pm-hint' }, copy.categoriesEmpty)
            : draft.categories.map((catName, index) => {
              const dropState = catDrag !== null && catDrag.over === catName && catDrag.name !== catName
                ? (catDrag.after ? 'after' : 'before')
                : undefined
              const count = countByCategory.get(catName) ?? 0
              return h('div', {
                key: catName,
                className: 'dsh-pm-catRow',
                'data-drop': dropState,
                'data-dragging': catDrag !== null && catDrag.name === catName ? '' : undefined,
                onDragOver: event => {
                  const current = catDragRef.current
                  if (current === null || disabled) return
                  event.preventDefault()
                  const after = catDropAfter(event)
                  if (current.over !== catName || current.after !== after) {
                    setCatDragState({ ...current, over: catName, after })
                  }
                },
                onDrop: event => {
                  const current = catDragRef.current
                  if (current === null || disabled) return
                  event.preventDefault()
                  const after = catDropAfter(event)
                  setCatDragState(null)
                  if (current.name !== catName) {
                    updateDraft(prev => moveCategoryTo(prev, current.name, catName, after))
                  }
                },
              },
              h('button', {
                type: 'button',
                className: 'dsh-pm-handle',
                draggable: !disabled,
                disabled,
                'aria-label': `拖动调整分类顺序：${catName}`,
                title: '拖动调整顺序，或聚焦后按 ↑ ↓',
                onDragStart: event => {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', catName)
                  setCatDragState({ name: catName, over: catName, after: false })
                },
                onDragEnd: () => { setCatDragState(null) },
                onKeyDown: event => {
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault()
                    updateDraft(prev => moveCategory(prev, catName, event.key === 'ArrowUp' ? -1 : 1))
                  }
                },
              }, '⋮⋮'),
              h(CommitInput, {
                className: 'dsh-pm-catInput',
                value: catName,
                disabled,
                'aria-label': `分类名称：${catName}`,
                onCommit: nextName => handleRenameCategory(catName, nextName),
              }),
              h('span', { className: 'dsh-pm-catCount' }, `${String(count)} 条`),
              h('span', { className: 'dsh-pm-catArrows' },
                h('button', {
                  type: 'button',
                  className: 'dsh-pm-pvBtn',
                  disabled: disabled || index === 0,
                  title: '上移分类',
                  'aria-label': `上移分类：${catName}`,
                  onClick: () => { updateDraft(prev => moveCategory(prev, catName, -1)) },
                }, h(IconArrowUp)),
                h('button', {
                  type: 'button',
                  className: 'dsh-pm-pvBtn',
                  disabled: disabled || index === draft.categories.length - 1,
                  title: '下移分类',
                  'aria-label': `下移分类：${catName}`,
                  onClick: () => { updateDraft(prev => moveCategory(prev, catName, 1)) },
                }, h(IconArrowDown))),
              h('button', {
                type: 'button',
                className: 'dsh-pm-btn',
                disabled: disabled || count < 2,
                title: '将该分类下的提示词按标题排序',
                onClick: () => { updateDraft(prev => sortPromptsByTitle(prev, catName)) },
              }, '按标题排'),
              h('button', {
                type: 'button',
                className: 'dsh-pm-btn dsh-pm-danger',
                disabled,
                title: '删除分类（条目会移至未分类）',
                onClick: () => { handleRemoveCategory(catName) },
              }, copy.remove))
            }),
          h('div', { className: 'dsh-pm-row' },
            h('input', {
              type: 'text',
              className: 'dsh-pm-grow',
              value: newCategoryName,
              disabled,
              placeholder: copy.categoryPlaceholder,
              'aria-label': copy.categoryAdd,
              onChange: event => { setNewCategoryName(event.target.value); setCategoryNotice('') },
              onKeyDown: event => { if (event.key === 'Enter') handleAddCategory() },
            }),
            h('button', {
              type: 'button',
              className: 'dsh-pm-btn',
              disabled: disabled || newCategoryName.trim() === '',
              onClick: handleAddCategory,
            }, copy.categoryAdd)),
          categoryNotice !== ''
            ? h('div', { className: 'dsh-pm-status', 'data-tone': 'warn', role: 'status' }, categoryNotice)
            : null))),

      // ---- 2. Live menu preview & prompt drag-sorting ----
      h('section', { className: 'dsh-pm-sec' },
        h(Fold, {
          id: 'preview',
          ...foldProps,
          title: h('h3', null, copy.previewTitle),
          summary: `${String(draft.prompts.length)} 条提示词`,
        },
        h('div', { className: 'dsh-pm-hint' }, copy.previewHint),
        h('div', { className: 'dsh-pm-card' },
          h(PromptMenuPreview, {
            prompts: draft.prompts,
            categories: draft.categories,
            disabled,
            onMovePromptTo: (draggedId, targetId, after) => {
              updateDraft(prev => movePromptTo(prev, draggedId, targetId, after))
            },
            onMovePromptToCategory: (draggedId, targetCat) => {
              updateDraft(prev => movePromptToCategory(prev, draggedId, targetCat))
            },
            onMovePromptInCategory: (id, delta) => {
              updateDraft(prev => movePromptInCategory(prev, id, delta))
            },
            onSortAll: () => {
              updateDraft(prev => sortPromptsByTitle(prev, null))
            },
            onSortCategory: (catName) => {
              updateDraft(prev => sortPromptsByTitle(prev, catName))
            },
            onJumpToPrompt: jumpToPrompt,
          })))),

      // ---- 3. Grouped prompt editor ----
      h('section', { className: 'dsh-pm-sec' },
        h(Fold, {
          id: 'prompts',
          ...foldProps,
          title: h('h3', null, copy.editorTitle),
          summary: `${String(draft.prompts.length)} 条`,
        },
        h('div', { className: 'dsh-pm-hint' }, copy.editorHint),
        h('div', { className: 'dsh-pm-row' },
          h('input', {
            type: 'text',
            className: 'dsh-pm-grow',
            value: editorQuery,
            placeholder: '筛选标题或内容…',
            'aria-label': '筛选提示词',
            onChange: event => { setEditorQuery(event.target.value) },
          }),
          draft.categories.length > 0
            ? h('select', {
              value: editorCategory,
              'aria-label': '按分类筛选',
              onChange: event => { setEditorCategory(event.target.value) },
            },
            h('option', { value: '__all__' }, '全部分类'),
            draft.categories.map(catName => h('option', { key: catName, value: catName }, catName)),
            h('option', { value: '' }, UNCATEGORIZED_LABEL))
            : null,
          h('button', {
            type: 'button',
            className: 'dsh-pm-btn',
            disabled,
            onClick: () => { addPrompt(editorCategory) },
          }, copy.add)),

        h('div', { className: 'dsh-pm-cards' },
          editorBuilt.sections.length === 0
            ? h('div', { className: 'dsh-pm-card' },
              h('div', { className: 'dsh-pm-hint' },
                draft.prompts.length === 0 ? '还没有提示词，点击「新增一条」开始创建。' : '当前筛选条件下没有提示词。'))
            : editorBuilt.sections.map(section => {
              const groupId = `cat:${section.id}`
              const groupTitle = section.label || '全部提示词'
              return h('div', { key: groupId, className: 'dsh-pm-card' },
                h(Fold, {
                  id: groupId,
                  ...foldProps,
                  title: h('span', { className: 'dsh-pm-sub' }, groupTitle),
                  summary: `${String(section.items.length)} 条`,
                  actions: h('button', {
                    type: 'button',
                    className: 'dsh-pm-btn dsh-pm-addMini',
                    disabled,
                    title: `在「${groupTitle}」中新增一条提示词`,
                    onClick: () => { addPrompt(section.id) },
                  }, '+ 新增'),
                },
                section.items.length === 0
                  ? h('div', { className: 'dsh-pm-hint' }, '该分类下暂无提示词，可点右侧「+ 新增」或在上方预览里拖入。')
                  : section.items.map((item, pos) => {
                    const row = item.prompt
                    return h('div', { key: row.id, id: `dsh-pm-edit-${row.id}`, className: 'dsh-pm-edit' },
                      h('div', { className: 'dsh-pm-editBar' },
                        h('span', { className: 'dsh-pm-editNum' }, `#${String(pos + 1)}`),
                        h('input', {
                          type: 'text',
                          className: 'dsh-pm-title-input',
                          value: row.title,
                          placeholder: copy.titlePlaceholder,
                          'aria-label': copy.title,
                          disabled,
                          onChange: event => { editPrompt(row.id, 'title', event.target.value) },
                        }),
                        h('select', {
                          className: 'dsh-pm-catSelect',
                          value: row.category,
                          'aria-label': copy.category,
                          disabled,
                          onChange: event => { editPrompt(row.id, 'category', event.target.value) },
                        },
                        h('option', { value: '' }, UNCATEGORIZED_LABEL),
                        draft.categories.map(catName => h('option', { key: catName, value: catName }, catName))),
                        h('button', {
                          type: 'button',
                          className: 'dsh-pm-pvBtn',
                          disabled: disabled || pos === 0,
                          title: '上移',
                          'aria-label': '上移',
                          onClick: () => { updateDraft(prev => movePromptInCategory(prev, row.id, -1)) },
                        }, h(IconArrowUp)),
                        h('button', {
                          type: 'button',
                          className: 'dsh-pm-pvBtn',
                          disabled: disabled || pos === section.items.length - 1,
                          title: '下移',
                          'aria-label': '下移',
                          onClick: () => { updateDraft(prev => movePromptInCategory(prev, row.id, 1)) },
                        }, h(IconArrowDown)),
                        h('button', {
                          type: 'button',
                          className: 'dsh-pm-btn dsh-pm-danger',
                          disabled,
                          onClick: () => { removePrompt(row.id) },
                        }, copy.remove)),
                      h('textarea', {
                        className: 'dsh-pm-text-input',
                        value: row.text,
                        placeholder: copy.textPlaceholder,
                        'aria-label': copy.text,
                        rows: 3,
                        disabled,
                        onChange: event => { editPrompt(row.id, 'text', event.target.value) },
                      }))
                  })))
            })))),

      // ---- Leave confirmation modal ----
      leave !== null && typeof document !== 'undefined'
        ? createPortal(
          h('div', { className: 'dsh-pm-leave', role: 'presentation' },
            h('div', { className: 'dsh-pm-leaveCard', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': copy.leaveTitle },
              h('h4', null, copy.leaveTitle),
              h('div', null, copy.leaveBody),
              h('div', { className: 'dsh-pm-leaveBtns' },
                h('button', { type: 'button', autoFocus: true, onClick: () => { setLeave(null) } }, copy.leaveStay),
                h('button', { type: 'button', onClick: () => { void leaveAnd(false) } }, copy.leaveDiscard),
                h('button', {
                  type: 'button',
                  className: 'dsh-pm-primary',
                  disabled: emptyText || saving,
                  onClick: () => { void leaveAnd(true) },
                }, copy.leaveSave)))),
          document.body)
        : null,

      // ---- Sticky bottom save bar ----
      h('div', { className: 'dsh-pm-savebar' },
        statusNode,
        h('span', { className: 'dsh-pm-grow' }),
        h('button', {
          type: 'button',
          className: 'dsh-pm-btn',
          disabled: !dirty || saving,
          onClick: discardDraft,
        }, copy.discard),
        h('button', {
          type: 'button',
          className: 'dsh-pm-btn dsh-pm-primary',
          disabled: disabled || !dirty || saving || emptyText,
          onClick: () => { void save() },
        }, saving ? copy.saving : copy.save)))
  }
}
