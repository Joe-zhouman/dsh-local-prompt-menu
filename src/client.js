/**
 * Browser half of the local prompt-menu bundle: the composer tool-row button,
 * the categorized & searchable prompt popover, and the settings section for
 * categorizing, sorting, previewing, and editing prompts.
 *
 * The library lives in the Host's prompt file, so this half fetches it through
 * the plugin route and posts the whole library back on save; nothing here reads
 * or writes the profile patch. Picking a prompt inserts its text through the
 * session-scope `inputActions` face at the caret captured when the button was
 * pressed — a span carrying the draft revision, so an edit made while the popover
 * was open cannot be overwritten blindly.
 * @module dsh-local-prompt-menu/client
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { Input, MenuItemButton, MenuSurface } from '@deepseek-ai/dsh-client-ui-primitives'
import { createPromptState } from './client-state.mjs'
import { createSettings } from './client-settings.js'
import { buildMenuSections, UNCATEGORIZED_LABEL } from './pipeline.mjs'

/** Bundle id, as the loader handoff and the profile patch row name it. */
const ID = 'dsh-local-prompt-menu'

/** Locale namespace reserved for this bundle's copy. */
const NS = 'prompt-menu'

/** Popover width in CSS pixels, clamped to the viewport at open time. */
const POPOVER_WIDTH = 360

/** Gap kept between the popover and the viewport edge. */
const VIEWPORT_MARGIN = 8

/** Chinese copy. The deployment is Chinese-only, so the dictionary is used directly. */
const ZH = {
  trigger: '提示词',
  search: '搜索提示词或分类',
  allCategories: '全部',
  emptyList: '还没有提示词。到 设置 → 提示词菜单 里添加，或直接编辑 prompts.yml。',
  noMatch: '没有匹配的提示词',
  settingsNav: '提示词菜单',
  intro: '这里的提示词会按分类与顺序出现在输入框左侧的按钮里；点选后插入到按下按钮前的光标位置。',
  storage: '存储文件',
  legacy: '当前列表来自旧配置，保存后会写入 prompts.yml，从此以文件为准。',
  categoriesTitle: '分类与菜单顺序',
  categoriesHint: '拖动左侧手柄调整分类在菜单栏中的先后顺序（也可聚焦手柄后按 ↑ ↓）；改名会同步更新分类下的条目；删除分类不会删除提示词（移入「未分类」）。',
  categoriesEmpty: '还没有分类。新建分类后，即可为提示词分组并调整分类顺序。',
  categoryPlaceholder: '新建分类，例如「日常流程」「需求与澄清」「代码审查」',
  categoryAdd: '新建分类',
  category: '分类',
  previewTitle: '菜单栏预览与排序结果',
  previewHint: '这里实时展示菜单栏最终的分类与排序结果。拖动左侧手柄可在分类内排序，也可跨分类拖放到其他分组或分类标题上（也可聚焦手柄后按 ↑ ↓）。',
  editorTitle: '提示词内容编辑',
  editorHint: '按分类折叠管理每条提示词的标题、所属分类与正文内容。',
  add: '新增一条',
  remove: '删除',
  save: '保存',
  discard: '放弃修改',
  saving: '保存中…',
  saved: '已保存',
  synced: '与文件同步',
  unsaved: '有未保存的更改',
  failed: '保存失败，草稿已保留',
  loading: '正在读取提示词…',
  loadFailed: '读取提示词失败',
  retry: '重试',
  title: '标题',
  text: '内容',
  titlePlaceholder: '标题（菜单里显示的名字）',
  textPlaceholder: '要插入的内容',
  emptyText: '存在内容为空的行，请填写内容或删除空行后再保存',
  leaveTitle: '有未保存的更改',
  leaveBody: '离开前是否保存对提示词分类与排序的修改？',
  leaveStay: '继续编辑',
  leaveDiscard: '放弃更改',
  leaveSave: '保存并离开',
}

/** Stable empty lists so an unready store never looks changed to React. */
const EMPTY_PROMPTS = Object.freeze([])
const EMPTY_CATEGORIES = Object.freeze([])

/**
 * Subscribe one component to the shared prompt store.
 * @param state - the store `createPromptState` returned.
 * @returns the current snapshot.
 */
function usePromptSnapshot(state) {
  return React.useSyncExternalStore(
    React.useCallback(listener => state.subscribe(listener), [state]),
    React.useCallback(() => state.getSnapshot(), [state]),
  )
}

/** The trigger glyph: three text lines, drawn at the tool row's 14px icon size. */
function triggerIcon() {
  return React.createElement('svg', {
    viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true', focusable: 'false',
  }, React.createElement('path', {
    d: 'M3 4.5h10M3 8h10M3 11.5h6',
    fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
  }))
}

/**
 * Build the composer trigger and its categorized searchable popover.
 * @param ctx - the client root context, with `sessions` and `conversation` optional.
 * @param state - the shared prompt store.
 * @returns the slot component for `conversation.input.left`.
 */
function createTrigger(ctx, state) {
  return function PromptMenuTrigger(props) {
    const inputActions = props.inputActions
    const sessionId = props.sessionId
    const snapshot = usePromptSnapshot(state)
    const prompts = snapshot.status === 'error' ? EMPTY_PROMPTS : snapshot.rows
    const categories = snapshot.status === 'error' ? EMPTY_CATEGORIES : snapshot.categories
    const [open, setOpen] = React.useState(false)
    const [query, setQuery] = React.useState('')
    const [activeCategory, setActiveCategory] = React.useState(null) // null = all, '' = uncategorized, string = category
    const [anchor, setAnchor] = React.useState(null)
    const spanRef = React.useRef(null)
    const buttonRef = React.useRef(null)
    const surfaceRef = React.useRef(null)
    const inputRef = React.useRef(null)

    const close = React.useCallback(() => {
      setOpen(false)
      setQuery('')
      setActiveCategory(null)
    }, [])

    /** Hand the keyboard back to the composer after an insertion. */
    const focusComposer = React.useCallback(() => {
      if (sessionId === undefined) return
      try {
        const sessions = ctx.get('sessions')
        const conversation = ctx.get('conversation')
        const actx = sessions?.scope(sessionId)
        if (actx !== undefined && actx !== null) conversation?.input.for(actx).focus()
      } catch (_error) {
        // Focus restoration is best-effort: an unresolvable session scope keeps the current focus.
      }
    }, [sessionId])

    /** Insert one prompt at the captured caret, falling back to the live selection. */
    const insert = React.useCallback((prompt) => {
      if (inputActions === undefined) return
      const text = String(prompt.text ?? '')
      let applied = false
      if (spanRef.current !== null) applied = inputActions.insertText(text, spanRef.current)
      if (!applied) applied = inputActions.insertText(text, inputActions.captureInsertion())
      close()
      if (applied) focusComposer()
    }, [close, focusComposer, inputActions])

    /** Remember the caret, anchor the popover to the button, refresh the list, and open. */
    const openMenu = React.useCallback(() => {
      if (inputActions === undefined) return
      const button = buttonRef.current
      if (button === null) return
      spanRef.current = inputActions.captureInsertion()
      const box = button.getBoundingClientRect()
      setAnchor({ left: box.left, top: box.top })
      setQuery('')
      setActiveCategory(null)
      setOpen(true)
      // A prompt edited in an editor outside dsh shows up on the next open.
      void state.refresh()
    }, [inputActions, state])

    /** Re-measure the button so the popover follows it while the page moves. */
    const reposition = React.useCallback(() => {
      const button = buttonRef.current
      if (button === null) return
      const box = button.getBoundingClientRect()
      setAnchor(current => (
        current !== null && current.left === box.left && current.top === box.top
          ? current
          : { left: box.left, top: box.top }
      ))
    }, [])

    // Outside press, Escape, and a viewport resize close the popover. A scroll
    // re-anchors it instead: the popover's own list and the conversation under
    // it are both scroll surfaces, and neither moves the button it hangs on.
    React.useEffect(() => {
      if (!open) return undefined
      const onPointerDown = (event) => {
        const surface = surfaceRef.current
        const button = buttonRef.current
        const target = event.target
        if (surface !== null && surface.contains(target)) return
        if (button !== null && button.contains(target)) return
        close()
      }
      const onKeyDown = (event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        close()
      }
      const onResize = () => { close() }
      document.addEventListener('pointerdown', onPointerDown, true)
      document.addEventListener('keydown', onKeyDown, true)
      window.addEventListener('resize', onResize)
      window.addEventListener('scroll', reposition, true)
      return () => {
        document.removeEventListener('pointerdown', onPointerDown, true)
        document.removeEventListener('keydown', onKeyDown, true)
        window.removeEventListener('resize', onResize)
        window.removeEventListener('scroll', reposition, true)
      }
    }, [open, close, reposition])

    React.useEffect(() => {
      if (open) inputRef.current?.focus()
    }, [open])

    /** The row buttons currently rendered, in visual order. */
    const rowButtons = () => {
      const surface = surfaceRef.current
      if (surface === null) return []
      return Array.from(surface.querySelectorAll('button[role="menuitem"]'))
    }

    /** Enter settles the focused row (or the first match); arrows walk the rows. */
    const onPopoverKeyDown = (event) => {
      if (event.key === 'Enter' && document.activeElement === inputRef.current) {
        event.preventDefault()
        const rows = rowButtons()
        rows[0]?.click()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const rows = rowButtons()
      if (rows.length === 0) return
      const focused = document.activeElement
      if (focused !== inputRef.current && !rows.includes(focused)) return
      event.preventDefault()
      const at = rows.indexOf(focused)
      const next = event.key === 'ArrowDown'
        ? (at < 0 ? 0 : Math.min(at + 1, rows.length - 1))
        : (at < 0 ? rows.length - 1 : Math.max(at - 1, 0))
      rows[next]?.focus()
    }

    // All non-empty sections for building the category filter pills.
    const allBuilt = React.useMemo(
      () => buildMenuSections(prompts, categories, { uncategorizedLabel: UNCATEGORIZED_LABEL }),
      [prompts, categories],
    )

    // Visible sections after applying search query and active category filter.
    const visible = React.useMemo(
      () => buildMenuSections(prompts, categories, {
        query,
        categoryFilter: activeCategory,
        uncategorizedLabel: UNCATEGORIZED_LABEL,
      }),
      [prompts, categories, query, activeCategory],
    )

    if (inputActions === undefined) return null

    const showCategoryPills = allBuilt.grouped && allBuilt.sections.length > 1

    const popoverStyle = anchor === null ? undefined : (() => {
      const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
      const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN))
      const bottom = window.innerHeight - anchor.top + VIEWPORT_MARGIN
      return {
        position: 'fixed',
        left: `${left}px`,
        bottom: `${bottom}px`,
        width: `${width}px`,
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(440px, 64vh)',
        overflow: 'hidden',
      }
    })()

    const popover = open && popoverStyle !== undefined
      ? createPortal(React.createElement(MenuSurface, {
        ref: surfaceRef,
        className: 'dsh-pm-pop',
        style: popoverStyle,
        role: 'dialog',
        'aria-label': ZH.trigger,
        onKeyDown: onPopoverKeyDown,
      },
      React.createElement('div', { className: 'dsh-pm-search' },
        React.createElement(Input, {
          ref: inputRef,
          value: query,
          placeholder: ZH.search,
          'aria-label': ZH.search,
          onChange: event => { setQuery(event.target.value) },
        }),
      ),
      showCategoryPills
        ? React.createElement('div', { className: 'dsh-pm-pills', role: 'tablist', 'aria-label': ZH.category },
          React.createElement('button', {
            type: 'button',
            role: 'tab',
            className: 'dsh-pm-pill',
            'aria-selected': activeCategory === null,
            onClick: () => { setActiveCategory(null); inputRef.current?.focus() },
          }, ZH.allCategories),
          allBuilt.sections.map(section => React.createElement('button', {
            key: section.id === '' ? '__uncat__' : section.id,
            type: 'button',
            role: 'tab',
            className: 'dsh-pm-pill',
            'aria-selected': activeCategory === section.id,
            onClick: () => {
              setActiveCategory(current => (current === section.id ? null : section.id))
              inputRef.current?.focus()
            },
          }, section.label)))
        : null,
      React.createElement('div', { className: 'dsh-pm-list', role: 'menu' },
        visible.items.length === 0
          ? React.createElement('p', { className: 'dsh-pm-empty' },
            prompts.length === 0 ? ZH.emptyList : ZH.noMatch)
          : visible.sections.map(section => {
            const rows = section.items.map(item => React.createElement(MenuItemButton, {
              key: `${String(item.index)}-${item.label}`,
              title: item.prompt.text,
              onSelect: () => { insert(item.prompt) },
            }, React.createElement('span', { className: 'dsh-pm-title' }, item.label)))

            if (!visible.grouped || section.label === '') {
              return React.createElement(React.Fragment, { key: '__flat__' }, rows)
            }
            return React.createElement('section', {
              key: section.id === '' ? '__uncategorized__' : `sec:${section.id}`,
              role: 'group',
              className: 'dsh-pm-group',
              'aria-label': section.label,
            },
            React.createElement('div', { className: 'dsh-pm-group-head' }, section.label),
            rows)
          }),
      )), document.body)
      : null

    return React.createElement(React.Fragment, null,
      React.createElement('button', {
        ref: buttonRef,
        type: 'button',
        className: 'dsh-pm-trigger',
        'aria-label': ZH.trigger,
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        title: ZH.trigger,
        onMouseDown: event => { event.preventDefault() },
        onClick: openMenu,
      }, triggerIcon()),
      popover,
    )
  }
}

/** Style tag id, so activation never injects a second copy. */
const STYLE_ID = `${ID}/client-styles.css`

/**
 * The plugin's stylesheet: composer trigger, categorized popover, and settings
 * page (categories, live preview, collapsible grouped editor, sticky save bar).
 */
const CSS = `
.dsh-pm-trigger{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:var(--dsw-specific-selector);color:var(--dsw-alias-label-primary);cursor:pointer}
.dsh-pm-trigger:hover,.dsh-pm-trigger[aria-expanded="true"]{opacity:.86}
.dsh-pm-trigger:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-pm-pop{z-index:70}
.dsh-pm-search{padding:8px 8px 4px}
.dsh-pm-pills{display:flex;align-items:center;gap:4px;padding:2px 8px 6px;overflow-x:auto;scrollbar-width:none;flex:none}
.dsh-pm-pills::-webkit-scrollbar{display:none}
.dsh-pm-pill{flex:none;height:22px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:20px;cursor:pointer;white-space:nowrap}
.dsh-pm-pill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pill[aria-selected="true"]{background:var(--dsw-alias-state-business-primary,#4d6bfe);border-color:transparent;color:#fff;font-weight:500}
.dsh-pm-list{min-height:0;overflow-y:auto;padding:4px}
.dsh-pm-group{position:relative}
.dsh-pm-group+.dsh-pm-group{margin-top:4px}
.dsh-pm-group-head{--dsh-pm-hd:rgba(0,0,0,.06);position:sticky;top:0;z-index:1;margin:4px 2px 2px;padding:3px 10px;border-radius:var(--dsw-radius-md,8px);background:linear-gradient(90deg,var(--dsh-pm-hd),transparent 92%),var(--dsw-alias-menu-group-header-fill,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;font-weight:600;letter-spacing:.02em}
body[data-ds-dark-theme] .dsh-pm-group-head{--dsh-pm-hd:rgba(255,255,255,.10)}
.dsh-pm-empty{margin:0;padding:16px 12px;text-align:center;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.dsh-pm-settings{min-width:0;max-width:780px;box-sizing:border-box;display:flex;flex-direction:column;gap:20px;padding:2px 2px 28px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.dsh-pm-topMeta{display:flex;flex-direction:column;gap:4px}
.dsh-pm-sec{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-settings h3{margin:0;font-size:14px;line-height:20px;font-weight:600}
.dsh-pm-sub{font-weight:600;font-size:13px}
.dsh-pm-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));word-break:break-word}
.dsh-pm-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-warn{margin:0;font-size:12px;color:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-error,#d9534f))}
.dsh-pm-status{font-size:12px;line-height:18px}
.dsh-pm-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#d9534f)}
.dsh-pm-status[data-tone="warn"]{color:var(--dsw-alias-state-warning-primary,#d9a300)}

.dsh-pm-cards{display:flex;flex-direction:column;gap:10px;min-width:0}
.dsh-pm-card{container-type:inline-size;min-width:0;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,transparent);padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.dsh-pm-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:28px}
.dsh-pm-grow{flex:1;min-width:120px}
.dsh-pm-settings input[type="text"],.dsh-pm-settings select{height:28px;box-sizing:border-box;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit;font-size:13px}
.dsh-pm-settings input[type="text"]:focus,.dsh-pm-settings select:focus,.dsh-pm-text-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-btn{height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dsh-pm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsh-pm-btn:disabled{opacity:.4;cursor:default}
.dsh-pm-danger{color:var(--dsw-alias-state-error-primary,#d9534f)}
.dsh-pm-primary:not(:disabled){background:var(--dsw-alias-state-business-primary,#4d6bfe);border-color:transparent;color:#fff}
.dsh-pm-primary:hover:not(:disabled){opacity:.9}
.dsh-pm-addMini{height:24px;padding:0 8px;font-size:11px}

.dsh-pm-foldWrap{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-foldHead{display:flex;align-items:center;gap:6px;min-width:0}
.dsh-pm-fold{flex:1;min-width:0;display:flex;align-items:center;gap:6px;padding:2px 4px;margin:0 -4px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dsh-pm-fold:hover,.dsh-pm-fold:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));outline:none}
.dsh-pm-foldChevron{flex:none;color:var(--dsw-alias-label-tertiary);transition:transform .12s}
.dsh-pm-fold[aria-expanded="false"] .dsh-pm-foldChevron{transform:rotate(-90deg)}
.dsh-pm-foldSummary{color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dsh-pm-foldActions{flex:none;display:flex;align-items:center}
.dsh-pm-foldBody{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-foldBody[hidden]{display:none}

.dsh-pm-catRow{display:grid;grid-template-columns:22px minmax(120px,1fr) 44px 54px auto auto;align-items:center;column-gap:8px;padding:3px 4px;border-radius:var(--dsw-radius-md,8px);border-top:2px solid transparent;border-bottom:2px solid transparent}
@container (max-width:520px){.dsh-pm-catRow{grid-template-columns:22px minmax(90px,1fr) 38px auto auto;column-gap:6px}.dsh-pm-catArrows{display:none}}
.dsh-pm-catRow>*{min-width:0}
.dsh-pm-catRow[data-drop="before"]{border-top-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-catRow[data-drop="after"]{border-bottom-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-catRow[data-dragging]{opacity:.45}
.dsh-pm-catInput{width:100%}
.dsh-pm-catCount{color:var(--dsw-alias-label-tertiary);font-size:12px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsh-pm-catArrows{display:inline-flex;align-items:center;gap:2px}
.dsh-pm-handle{flex:none;width:22px;height:28px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:grab;font-size:15px;line-height:28px;padding:0;border-radius:var(--dsw-radius-md,8px)}
.dsh-pm-handle:hover:not(:disabled),.dsh-pm-handle:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);outline:none}
.dsh-pm-handle:active{cursor:grabbing}

.dsh-pm-pvWrap{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-pvSearch{width:168px;max-width:100%}
.dsh-pm-pv{max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:6px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.22));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-1,transparent))}
.dsh-pm-pvGroup{display:flex;flex-direction:column;gap:2px}
.dsh-pm-pvHead{--dsh-pm-hd:rgba(0,0,0,.06);display:flex;align-items:center;gap:8px;padding:4px 8px;margin:2px 0;border-radius:var(--dsw-radius-md,8px);background:linear-gradient(90deg,var(--dsh-pm-hd),transparent 94%);border:1.5px solid transparent}
body[data-ds-dark-theme] .dsh-pm-pvHead{--dsh-pm-hd:rgba(255,255,255,.10)}
.dsh-pm-pvHead[data-drop="into"]{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsh-pm-pvHeadTitle{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsh-pm-pvHeadMeta{font-size:11px;color:var(--dsw-alias-label-tertiary);flex:1;min-width:0}
.dsh-pm-pvMiniBtn{height:22px;padding:0 7px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}
.dsh-pm-pvMiniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pvEmpty{padding:18px 12px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-pvEmptyZone{padding:8px 10px;margin:2px 4px 4px;border:1px dashed var(--dsw-alias-border-l4,rgba(127,127,127,.35));border-radius:var(--dsw-radius-md,8px);font-size:12px;color:var(--dsw-alias-label-tertiary);text-align:center}
.dsh-pm-pvEmptyZone[data-drop="into"]{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pvRow{display:flex;align-items:center;gap:6px;min-height:32px;padding:2px 6px 2px 2px;border-radius:var(--dsw-radius-md,8px);border-top:2px solid transparent;border-bottom:2px solid transparent}
.dsh-pm-pvRow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10))}
.dsh-pm-pvRow[data-drop="before"]{border-top-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-pvRow[data-drop="after"]{border-bottom-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-pvRow[data-dragging]{opacity:.45}
.dsh-pm-pvRow[data-blank] .dsh-pm-pvTitle{opacity:.6;font-style:italic}
.dsh-pm-pvIndex{flex:none;width:20px;text-align:right;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsh-pm-pvName{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;overflow:hidden}
.dsh-pm-pvTitle{flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;color:var(--dsw-alias-label-primary)}
.dsh-pm-pvSnippet{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-pvTag{flex:none;padding:0 6px;border-radius:999px;font-size:10px;line-height:16px;background:rgba(217,163,0,.16);color:var(--dsw-alias-state-warning-primary,#b78103)}
.dsh-pm-pvRowBtns{flex:none;display:inline-flex;align-items:center;gap:2px}
.dsh-pm-pvBtn{flex:none;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:var(--dsw-radius-md,6px);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dsh-pm-pvBtn:hover:not(:disabled),.dsh-pm-pvBtn:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary);outline:none}
.dsh-pm-pvBtn:disabled{opacity:.3;cursor:default}
.dsh-pm-pvDrag{cursor:grab;font-size:15px;line-height:24px}
.dsh-pm-pvDrag:active{cursor:grabbing}

.dsh-pm-edit{display:flex;flex-direction:column;gap:8px;padding:10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.26));border-radius:10px;background:var(--dsw-alias-bg-layer-1,transparent)}
.dsh-pm-editBar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsh-pm-editNum{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;min-width:24px}
.dsh-pm-title-input{flex:1;min-width:140px}
.dsh-pm-catSelect{flex:none;width:132px;max-width:100%}
.dsh-pm-text-input{width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:transparent;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:8px;padding:6px 8px;resize:vertical;min-height:64px;line-height:1.55}

.dsh-pm-savebar{position:sticky;bottom:0;z-index:2;display:flex;align-items:center;gap:8px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 4px 16px rgba(0,0,0,.08)}
body[data-ds-dark-theme] .dsh-pm-savebar{background:var(--dsw-alias-bg-layer-1,#1e1e22);box-shadow:0 4px 16px rgba(0,0,0,.35)}

.dsh-pm-leave{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
.dsh-pm-leaveCard{box-sizing:border-box;width:min(360px,calc(100vw - 32px));padding:16px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:20px;box-shadow:0 12px 40px rgba(0,0,0,.4)}
.dsh-pm-leaveCard h4{margin:0;font-size:14px;font-weight:600}
.dsh-pm-leaveBtns{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:8px}
.dsh-pm-leaveCard button{height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;cursor:pointer}
.dsh-pm-leaveCard button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
`

/**
 * Inject the stylesheet once per page.
 * @returns the disposer removing the tag.
 */
function installStyles() {
  if (typeof document === 'undefined') return () => {}
  if (document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`) !== null) return () => {}
  const tag = document.createElement('style')
  tag.dataset.pluginCss = STYLE_ID
  tag.textContent = CSS
  document.head.appendChild(tag)
  return () => { tag.remove() }
}

/** Services this browser half needs before it applies. */
export const inject = ['slots', 'locale']

/**
 * Register the composer button and the settings section.
 * @param ctx - client root context, with `slots` and `locale` live.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh: ZH }), `${ID}: dictionary`)
  ctx.effect(() => installStyles(), `${ID}: styles`)
  const state = createPromptState()
  void state.refresh()
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left',
    id: 'prompt-menu',
    order: 30,
    inject: sessionId => ({ sessionId }),
  }, createTrigger(ctx, state)))
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'prompt-menu',
    order: 26,
    label: () => ZH.settingsNav,
  }, createSettings(state, ZH)))
}
