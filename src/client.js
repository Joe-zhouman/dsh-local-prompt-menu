/**
 * Browser half of the local prompt-menu bundle: the composer tool-row button,
 * the searchable prompt popover, and the settings section that edits the list.
 *
 * The list lives in the Host's prompt file, so this half fetches it through the
 * plugin route and posts the whole table back on save; nothing here reads or
 * writes the profile patch. Picking a prompt inserts its text through the
 * session-scope `inputActions` face at the caret captured when the button was
 * pressed — a span carrying the draft revision, so an edit made while the popover
 * was open cannot be overwritten blindly.
 * @module dsh-local-prompt-menu/client
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { Button, Input, MenuItemButton, MenuSurface } from '@deepseek-ai/dsh-client-ui-primitives'
import { createPromptState } from './client-state.mjs'

/** Bundle id, as the loader handoff and the profile patch row name it. */
const ID = 'dsh-local-prompt-menu'

/** Locale namespace reserved for this bundle's copy. */
const NS = 'prompt-menu'

/** Popover width in CSS pixels, clamped to the viewport at open time. */
const POPOVER_WIDTH = 340

/** Gap kept between the popover and the viewport edge. */
const VIEWPORT_MARGIN = 8

/** Chinese copy. The deployment is Chinese-only, so the dictionary is used directly. */
const ZH = {
  trigger: '提示词',
  search: '搜索提示词',
  emptyList: '还没有提示词。到 设置 → 提示词菜单 里添加，或直接编辑 prompts.yml。',
  noMatch: '没有匹配的提示词',
  settingsNav: '提示词菜单',
  intro: '这里的提示词会出现在输入框左侧的按钮里；点选后插入到按下按钮前的光标位置。',
  storage: '存储文件',
  legacy: '当前列表来自旧配置，保存后会写入 prompts.yml，从此以文件为准。',
  add: '新增一条',
  remove: '删除',
  save: '保存',
  saving: '保存中…',
  saved: '已保存',
  failed: '保存失败，草稿已保留',
  loading: '正在读取提示词…',
  loadFailed: '读取提示词失败',
  retry: '重试',
  title: '标题',
  text: '内容',
  titlePlaceholder: '标题（菜单里显示的名字）',
  textPlaceholder: '要插入的内容',
  emptyText: '内容为空的行不会保存',
}

/** Stable empty list so an unready store never looks changed to React. */
const EMPTY_PROMPTS = Object.freeze([])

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
 * The row label: the title, or the text's first line when the title is blank.
 * @param prompt - one prompt row.
 * @returns the visible menu label.
 */
function promptLabel(prompt) {
  const title = (prompt.title ?? '').trim()
  if (title !== '') return title
  return String(prompt.text ?? '').split('\n')[0].slice(0, 48)
}

/**
 * Build the composer trigger and its popover.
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
    const [open, setOpen] = React.useState(false)
    const [query, setQuery] = React.useState('')
    const [anchor, setAnchor] = React.useState(null)
    const spanRef = React.useRef(null)
    const buttonRef = React.useRef(null)
    const surfaceRef = React.useRef(null)
    const inputRef = React.useRef(null)

    const close = React.useCallback(() => {
      setOpen(false)
      setQuery('')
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
    const onSearchKeyDown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        const rows = rowButtons()
        const focused = document.activeElement
        const target = focused !== null && rows.includes(focused) ? focused : rows[0]
        target?.click()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const rows = rowButtons()
      if (rows.length === 0) return
      const at = rows.indexOf(document.activeElement)
      const next = event.key === 'ArrowDown'
        ? (at < 0 ? 0 : Math.min(at + 1, rows.length - 1))
        : (at < 0 ? rows.length - 1 : Math.max(at - 1, 0))
      rows[next]?.focus()
    }

    if (inputActions === undefined) return null

    const needle = query.trim().toLowerCase()
    const items = needle === ''
      ? prompts
      : prompts.filter(prompt => `${prompt.title ?? ''}\n${prompt.text ?? ''}`.toLowerCase().includes(needle))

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
        maxHeight: 'min(420px, 60vh)',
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
      },
      React.createElement('div', { className: 'dsh-pm-search' },
        React.createElement(Input, {
          ref: inputRef,
          value: query,
          placeholder: ZH.search,
          'aria-label': ZH.search,
          onChange: event => { setQuery(event.target.value) },
          onKeyDown: onSearchKeyDown,
        }),
      ),
      React.createElement('div', { className: 'dsh-pm-list', role: 'menu' },
        items.length === 0
          ? React.createElement('p', { className: 'dsh-pm-empty' },
            prompts.length === 0 ? ZH.emptyList : ZH.noMatch)
          : items.map((prompt, index) => React.createElement(MenuItemButton, {
            key: `${index}-${prompt.title ?? ''}`,
            onSelect: () => { insert(prompt) },
          }, React.createElement('span', { className: 'dsh-pm-title' }, promptLabel(prompt)))),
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

/**
 * Normalize one stored row into the editor's draft row.
 * @param row - one prompt row.
 * @returns the draft row.
 */
function draftOf(row) {
  return { title: row.title ?? '', text: row.text ?? '' }
}

/**
 * Build the settings section editing the prompt list.
 * @param state - the shared prompt store.
 * @returns the slot component for `settings.section`.
 */
function createSettings(state) {
  return function PromptMenuSettingsPage() {
    const snapshot = usePromptSnapshot(state)
    const [rows, setRows] = React.useState([])
    const [dirty, setDirty] = React.useState(false)
    const [status, setStatus] = React.useState('idle')

    // Adopt the stored list until the user edits it; a dirty draft is never
    // replaced by a snapshot that moved underneath it.
    React.useEffect(() => {
      if (snapshot.status !== 'ready' || dirty) return
      setRows(snapshot.rows.map(draftOf))
    }, [snapshot, dirty])

    const touch = () => {
      setDirty(true)
      setStatus('idle')
    }
    const edit = (index, field, value) => {
      touch()
      setRows(current => current.map((row, at) => (at === index ? { ...row, [field]: value } : row)))
    }
    const add = () => {
      touch()
      setRows(current => [...current, { title: '', text: '' }])
    }
    const remove = (index) => {
      touch()
      setRows(current => current.filter((_row, at) => at !== index))
    }

    const save = async () => {
      const value = rows
        .map(row => ({ title: row.title.trim(), text: row.text }))
        .filter(row => row.text.trim() !== '')
      setStatus('saving')
      const accepted = await state.save(value)
      setStatus(accepted ? 'saved' : 'failed')
      if (accepted) setDirty(false)
    }

    const loading = snapshot.status === 'loading'
    const disabled = snapshot.status !== 'ready'
    const emptyText = rows.some(row => row.text.trim() === '')
    const saving = status === 'saving'

    return React.createElement('section', { className: 'dsh-pm-settings' },
      React.createElement('p', { className: 'dsh-pm-hint' }, loading ? ZH.loading : ZH.intro),
      snapshot.file !== '' ? React.createElement('p', { className: 'dsh-pm-hint' }, `${ZH.storage}：${snapshot.file}`) : null,
      snapshot.error !== null
        ? React.createElement('p', { className: 'dsh-pm-warn' },
          `${ZH.loadFailed}：${snapshot.error}`,
          React.createElement(Button, { variant: 'ghost', size: 'sm', onClick: () => { void state.refresh() } }, ZH.retry))
        : null,
      snapshot.source === 'config' && snapshot.status === 'ready'
        ? React.createElement('p', { className: 'dsh-pm-note' }, ZH.legacy)
        : null,
      rows.map((row, index) => React.createElement('div', { key: index, className: 'dsh-pm-edit' },
        React.createElement('input', {
          className: 'dsh-pm-title-input',
          value: row.title,
          placeholder: ZH.titlePlaceholder,
          'aria-label': ZH.title,
          disabled,
          onChange: event => { edit(index, 'title', event.target.value) },
        }),
        React.createElement('textarea', {
          className: 'dsh-pm-text-input',
          value: row.text,
          placeholder: ZH.textPlaceholder,
          'aria-label': ZH.text,
          rows: 4,
          disabled,
          onChange: event => { edit(index, 'text', event.target.value) },
        }),
        React.createElement('div', { className: 'dsh-pm-row-actions' },
          React.createElement(Button, {
            variant: 'ghost', size: 'sm', disabled, onClick: () => { remove(index) },
          }, ZH.remove),
        ),
      )),
      React.createElement('div', { className: 'dsh-pm-actions' },
        React.createElement(Button, {
          variant: 'outline', disabled, onClick: add,
        }, ZH.add),
        React.createElement(Button, {
          variant: 'primary',
          disabled: disabled || !dirty || saving || emptyText,
          onClick: () => { void save() },
        }, saving ? ZH.saving : ZH.save),
      ),
      emptyText ? React.createElement('p', { className: 'dsh-pm-warn' }, ZH.emptyText) : null,
      status === 'saved' ? React.createElement('p', { className: 'dsh-pm-note' }, ZH.saved) : null,
      status === 'failed' ? React.createElement('p', { className: 'dsh-pm-warn' }, ZH.failed) : null,
    )
  }
}

/** Style tag id, so activation never injects a second copy. */
const STYLE_ID = `${ID}/client-styles.css`

/** The plugin's stylesheet: the round trigger, the popover shell, and the editor rows. */
const CSS = `
.dsh-pm-trigger{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:var(--dsw-specific-selector);color:var(--dsw-alias-label-primary);cursor:pointer}
.dsh-pm-trigger:hover,.dsh-pm-trigger[aria-expanded="true"]{opacity:.86}
.dsh-pm-trigger:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-pm-pop{z-index:70}
.dsh-pm-search{padding:8px 8px 4px}
.dsh-pm-list{min-height:0;overflow-y:auto;padding:4px}
.dsh-pm-empty{margin:0;padding:16px 12px;text-align:center;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-pm-settings{display:flex;flex-direction:column;gap:12px;max-width:760px}
.dsh-pm-hint{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary);word-break:break-all}
.dsh-pm-edit{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.28));border-radius:12px}
.dsh-pm-title-input,.dsh-pm-text-input{width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.28));border-radius:8px;padding:6px 8px}
.dsh-pm-text-input{resize:vertical;min-height:72px;line-height:1.55}
.dsh-pm-title-input:focus-visible,.dsh-pm-text-input:focus-visible{outline:2px solid currentColor;outline-offset:1px}
.dsh-pm-row-actions{display:flex;justify-content:flex-end}
.dsh-pm-actions{display:flex;gap:8px}
.dsh-pm-warn{margin:0;font-size:13px;color:var(--dsw-alias-label-error,inherit)}
.dsh-pm-note{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}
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
  }, createSettings(state)))
}
