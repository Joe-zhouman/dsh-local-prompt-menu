/**
 * Reusable settings building blocks for the prompt-menu bundle:
 * - `Fold` / `useFolded`: collapsible sections whose state persists in localStorage
 * - `CommitInput`: text input that commits on blur / Enter and reverts on Escape
 * - `PromptMenuPreview`: live preview of the final categorized & sorted menu bar,
 *   supporting drag-and-drop reordering within and across categories plus
 *   keyboard ↑/↓ and quick title sorting.
 * @module dsh-local-prompt-menu/src/client-preview
 */
import * as React from 'react'
import { buildMenuSections, UNCATEGORIZED_LABEL } from './pipeline.mjs'

const h = React.createElement

/** localStorage key for collapsed settings panels (pure view preference). */
const FOLD_KEY = 'dsh-local-prompt-menu/collapsed'

function readFolded() {
  try {
    if (typeof localStorage === 'undefined') return new Set()
    const parsed = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

/**
 * Persist collapsed block ids per browser without touching `prompts.yml`.
 * @returns `[foldedSet, toggleId, openId]`.
 */
export function useFolded() {
  const [folded, setFolded] = React.useState(readFolded)

  const persist = (next) => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(FOLD_KEY, JSON.stringify([...next]))
    } catch {
      // Private/restricted storage simply keeps collapse state in memory.
    }
  }

  const toggle = React.useCallback((id) => {
    setFolded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      persist(next)
      return next
    })
  }, [])

  const ensureOpen = React.useCallback((id) => {
    setFolded(prev => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      persist(next)
      return next
    })
  }, [])

  return [folded, toggle, ensureOpen]
}

/** Small chevron glyph used by collapsible headers. */
export function IconChevronDown({ className }) {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
    className, 'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: 'M4 6L7.29 9.29C7.68 9.68 8.32 9.68 8.71 9.29L12 6' }))
}

/** Small up-arrow icon for move-up actions. */
export function IconArrowUp() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: 'M8 12.5V3.5M4.5 7L8 3.5L11.5 7' }))
}

/** Small down-arrow icon for move-down actions. */
export function IconArrowDown() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: 'M8 3.5V12.5M4.5 9L8 12.5L11.5 9' }))
}

/** Small pencil icon for jumping from a preview row to its editor card. */
function IconEdit() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: 'M11.2 2.6L13.4 4.8L5.6 12.6L2.6 13.4L3.4 10.4L11.2 2.6Z' }))
}

/**
 * Collapsible settings block with chevron header, optional summary, and optional
 * right-aligned action slot.
 */
export function Fold({ id, folded, onToggle, title, summary, actions, children, className }) {
  const open = !folded.has(id)
  const bodyId = `dsh-pm-fold-${id.replace(/[^a-z0-9_\u4e00-\u9fa5-]/gi, '_')}`
  return h('div', { className: ['dsh-pm-foldWrap', className].filter(Boolean).join(' ') },
    h('div', { className: 'dsh-pm-foldHead' },
      h('button', {
        type: 'button', className: 'dsh-pm-fold', 'aria-expanded': open, 'aria-controls': bodyId,
        onClick: () => { onToggle(id) },
      },
      h(IconChevronDown, { className: 'dsh-pm-foldChevron' }),
      title,
      summary ? h('span', { className: 'dsh-pm-foldSummary' }, summary) : null),
      actions ? h('span', { className: 'dsh-pm-foldActions' }, actions) : null),
    h('div', { id: bodyId, className: 'dsh-pm-foldBody', hidden: !open }, children))
}

/**
 * Single-line text input that commits on blur or Enter and cancels on Escape,
 * matching `dsh-model-picker-control`'s CommitInput ergonomics.
 */
export function CommitInput({ value, onCommit, placeholder, disabled, className, ...rest }) {
  const [text, setText] = React.useState(value ?? '')
  React.useEffect(() => { setText(value ?? '') }, [value])

  const commit = () => {
    const trimmed = text.trim()
    if (trimmed === (value ?? '').trim()) {
      setText(value ?? '')
      return
    }
    const accepted = onCommit(trimmed)
    if (accepted === false) setText(value ?? '')
  }

  return h('input', {
    type: 'text',
    value: text,
    placeholder,
    disabled,
    className,
    ...rest,
    onChange: event => { setText(event.target.value) },
    onBlur: commit,
    onKeyDown: event => {
      if (event.key === 'Enter') {
        event.currentTarget.blur()
      } else if (event.key === 'Escape') {
        setText(value ?? '')
        event.currentTarget.blur()
      }
    },
  })
}

/**
 * Live preview of the exact sorted & categorized menu bar.
 *
 * Dragging a row's handle drops it before/after another row (moving across
 * categories automatically if dropped in another group), or onto a category
 * heading / empty drop zone to move it into that category.
 */
export function PromptMenuPreview({
  prompts,
  categories,
  disabled,
  onMovePromptTo,
  onMovePromptToCategory,
  onMovePromptInCategory,
  onSortAll,
  onSortCategory,
  onJumpToPrompt,
}) {
  const [query, setQuery] = React.useState('')
  const [drag, setDrag] = React.useState(null) // { id, overKind: 'row'|'cat', overId, after }
  const dragRef = React.useRef(null)

  const setDragState = (next) => {
    dragRef.current = next
    setDrag(next)
  }

  const built = React.useMemo(
    () => buildMenuSections(prompts, categories, {
      query,
      includeEmptyCategories: query.trim() === '',
      uncategorizedLabel: UNCATEGORIZED_LABEL,
    }),
    [prompts, categories, query],
  )

  const nonEmptyCategoryCount = built.sections.filter(s => !s.uncategorized && s.items.length > 0).length
  const totalPrompts = prompts.length
  const summaryText = built.grouped
    ? `${String(categories.length)} 个分类（${String(nonEmptyCategoryCount)} 个有内容）· 共 ${String(totalPrompts)} 条提示词`
    : `共 ${String(totalPrompts)} 条提示词（未设置分类）`

  const dropAfter = (event) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY > rect.top + rect.height / 2
  }

  const endDrag = () => { setDragState(null) }

  return h('div', { className: 'dsh-pm-pvWrap' },
    h('div', { className: 'dsh-pm-row' },
      h('span', { className: 'dsh-pm-hint dsh-pm-grow' }, summaryText),
      h('input', {
        type: 'text',
        className: 'dsh-pm-pvSearch',
        value: query,
        placeholder: '筛选预览…',
        'aria-label': '筛选预览',
        onChange: event => { setQuery(event.target.value) },
      }),
      h('button', {
        type: 'button',
        className: 'dsh-pm-btn',
        disabled: disabled || totalPrompts < 2,
        title: '在各自当前分类内按标题排序',
        onClick: onSortAll,
      }, '全部按标题排')),

    built.sections.length === 0
      ? h('div', { className: 'dsh-pm-pvEmpty' },
        totalPrompts === 0
          ? '还没有提示词。在下方新增条目后，这里会实时展示菜单栏排序结果。'
          : '没有匹配的预览条目')
      : h('div', { className: 'dsh-pm-pv', role: 'list', 'aria-label': '菜单栏预览' },
        built.sections.map(section => {
          const catOver = drag !== null && drag.overKind === 'cat' && drag.overId === section.id
          const showHeading = built.grouped && section.label !== ''
          return h('div', {
            key: section.id === '' ? '__uncategorized__' : `cat:${section.id}`,
            role: 'group',
            className: 'dsh-pm-pvGroup',
            'aria-label': section.label || '提示词列表',
          },
          showHeading
            ? h('div', {
              className: 'dsh-pm-pvHead',
              'data-drop': catOver ? 'into' : undefined,
              onDragOver: event => {
                if (dragRef.current === null || disabled) return
                event.preventDefault()
                if (dragRef.current.overKind !== 'cat' || dragRef.current.overId !== section.id) {
                  setDragState({ ...dragRef.current, overKind: 'cat', overId: section.id, after: false })
                }
              },
              onDrop: event => {
                const current = dragRef.current
                if (current === null || disabled) return
                event.preventDefault()
                setDragState(null)
                onMovePromptToCategory(current.id, section.id)
              },
            },
            h('span', { className: 'dsh-pm-pvHeadTitle' }, section.label),
            h('span', { className: 'dsh-pm-pvHeadMeta' },
              section.items.length === 0
                ? '空分类 · 菜单中暂不显示'
                : `${String(section.items.length)} 条`),
            section.items.length > 1
              ? h('button', {
                type: 'button',
                className: 'dsh-pm-pvMiniBtn',
                disabled,
                title: `将「${section.label}」内的提示词按标题排序`,
                onClick: () => { onSortCategory(section.id) },
              }, '按标题排')
              : null)
            : null,

          section.items.length === 0
            ? h('div', {
              className: 'dsh-pm-pvEmptyZone',
              'data-drop': catOver ? 'into' : undefined,
              onDragOver: event => {
                if (dragRef.current === null || disabled) return
                event.preventDefault()
                if (dragRef.current.overKind !== 'cat' || dragRef.current.overId !== section.id) {
                  setDragState({ ...dragRef.current, overKind: 'cat', overId: section.id, after: false })
                }
              },
              onDrop: event => {
                const current = dragRef.current
                if (current === null || disabled) return
                event.preventDefault()
                setDragState(null)
                onMovePromptToCategory(current.id, section.id)
              },
            }, '拖动提示词到这里即可归入该分类')
            : section.items.map((item, pos) => {
              const isDragging = drag !== null && drag.id === item.id
              const dropState = drag !== null && drag.overKind === 'row' && drag.overId === item.id && drag.id !== item.id
                ? (drag.after ? 'after' : 'before')
                : undefined
              const isBlank = String(item.prompt.text ?? '').trim() === ''
              const displayLabel = item.label || '（未命名提示词）'
              const showSnippet = item.snippet !== '' && item.snippet !== item.label
              return h('div', {
                key: item.id,
                role: 'listitem',
                className: 'dsh-pm-pvRow',
                'data-drop': dropState,
                'data-dragging': isDragging ? '' : undefined,
                'data-blank': isBlank ? '' : undefined,
                onDragOver: event => {
                  const current = dragRef.current
                  if (current === null || disabled) return
                  event.preventDefault()
                  const after = dropAfter(event)
                  if (current.overKind !== 'row' || current.overId !== item.id || current.after !== after) {
                    setDragState({ ...current, overKind: 'row', overId: item.id, after })
                  }
                },
                onDrop: event => {
                  const current = dragRef.current
                  if (current === null || disabled) return
                  event.preventDefault()
                  const after = dropAfter(event)
                  setDragState(null)
                  if (current.id !== item.id) onMovePromptTo(current.id, item.id, after)
                },
              },
              h('button', {
                type: 'button',
                className: 'dsh-pm-pvBtn dsh-pm-pvDrag',
                draggable: !disabled,
                disabled,
                'aria-label': `拖动调整顺序：${displayLabel}`,
                title: '拖动排序，或聚焦后按 ↑ ↓',
                onDragStart: event => {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', item.id)
                  setDragState({ id: item.id, overKind: 'row', overId: item.id, after: false })
                },
                onDragEnd: endDrag,
                onKeyDown: event => {
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault()
                    onMovePromptInCategory(item.id, event.key === 'ArrowUp' ? -1 : 1)
                  }
                },
              }, '⋮⋮'),
              h('span', { className: 'dsh-pm-pvIndex' }, String(pos + 1)),
              h('span', { className: 'dsh-pm-pvName', title: item.prompt.text || displayLabel },
                h('span', { className: 'dsh-pm-pvTitle' }, displayLabel),
                isBlank
                  ? h('span', { className: 'dsh-pm-pvTag' }, '待填内容')
                  : (showSnippet ? h('span', { className: 'dsh-pm-pvSnippet' }, item.snippet) : null)),
              h('span', { className: 'dsh-pm-pvRowBtns' },
                h('button', {
                  type: 'button',
                  className: 'dsh-pm-pvBtn',
                  disabled: disabled || pos === 0,
                  title: '上移',
                  'aria-label': `上移：${displayLabel}`,
                  onClick: () => { onMovePromptInCategory(item.id, -1) },
                }, h(IconArrowUp)),
                h('button', {
                  type: 'button',
                  className: 'dsh-pm-pvBtn',
                  disabled: disabled || pos === section.items.length - 1,
                  title: '下移',
                  'aria-label': `下移：${displayLabel}`,
                  onClick: () => { onMovePromptInCategory(item.id, 1) },
                }, h(IconArrowDown)),
                onJumpToPrompt
                  ? h('button', {
                    type: 'button',
                    className: 'dsh-pm-pvBtn',
                    title: '定位并编辑',
                    'aria-label': `编辑：${displayLabel}`,
                    onClick: () => { onJumpToPrompt(item.id, section.id) },
                  }, h(IconEdit))
                  : null))
            }))
        })))
}
