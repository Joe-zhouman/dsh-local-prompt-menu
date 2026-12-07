/**
 * Everything the browser half can decide without a renderer: the decode step for
 * the Host's payload, and the fetch-backed store both the menu and the settings
 * section subscribe to.
 *
 * Kept free of React so the wire form and the store are assertable without a
 * browser.
 * @module dsh-local-prompt-menu/src/client-state
 */
import { PROMPTS_ROUTE } from './contract.mjs'
import { effectiveCategories } from './pipeline.mjs'

/**
 * One error's message.
 * @param error - the thrown value.
 * @returns the message text.
 */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Decode one prompt-library response.
 * @param payload - the parsed JSON, of unknown shape.
 * @returns the rows, ordered categories, file path, and source.
 */
export function decodePrompts(payload) {
  const source = payload !== null && typeof payload === 'object' ? payload : {}
  const rows = Array.isArray(source.prompts)
    ? source.prompts.flatMap(row => {
      if (row === null || typeof row !== 'object' || typeof row.text !== 'string') return []
      return [{
        title: typeof row.title === 'string' ? row.title : '',
        text: row.text,
        category: typeof row.category === 'string' ? row.category.trim() : '',
      }]
    })
    : []
  const categories = effectiveCategories(rows, Array.isArray(source.categories) ? source.categories : [])
  return {
    rows,
    categories,
    file: typeof source.file === 'string' ? source.file : '',
    source: source.source === 'config' ? 'config' : 'file',
  }
}

/**
 * Create the store the menu and the settings section share.
 *
 * The library has one source of truth on the Host, so this store is a cache
 * with a refresh: the menu refreshes when it opens, and a save replaces the
 * cached library with what the Host acknowledged.
 * @returns subscribe/getSnapshot for React, plus `refresh` and `save`.
 */
export function createPromptState() {
  const listeners = new Set()
  let snapshot = {
    status: 'loading',
    rows: [],
    categories: [],
    file: '',
    source: 'file',
    error: null,
    saving: false,
  }

  const notify = () => { for (const listener of listeners) listener() }
  const update = patch => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  async function refresh() {
    try {
      const response = await fetch(PROMPTS_ROUTE, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
      const decoded = decodePrompts(await response.json())
      update({
        status: 'ready',
        rows: decoded.rows,
        categories: decoded.categories,
        file: decoded.file,
        source: decoded.source,
        error: null,
      })
    } catch (error) {
      // Keeping the rows already on screen is the lesser evil: a transient fetch
      // failure must not empty the composer's menu.
      update({ status: snapshot.rows.length > 0 ? 'ready' : 'error', error: messageOf(error) })
    }
  }

  /**
   * Persist the whole library. Accepts `(rows, categories?)` or `({ prompts, categories? })`.
   * @param input - prompt rows or library object.
   * @param categories - optional category order when `input` is an array.
   * @returns true when accepted by the Host.
   */
  async function save(input, categories) {
    const body = !Array.isArray(input) && input !== null && typeof input === 'object'
      ? { prompts: input.prompts ?? [], categories: input.categories ?? [] }
      : { prompts: input, ...(categories === undefined ? {} : { categories }) }
    update({ saving: true })
    try {
      const response = await fetch(PROMPTS_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload !== null && typeof payload === 'object' && typeof payload.error === 'string'
          ? payload.error
          : `HTTP ${String(response.status)}`)
      }
      const decoded = decodePrompts(payload)
      update({
        status: 'ready',
        rows: decoded.rows,
        categories: decoded.categories,
        file: decoded.file,
        source: decoded.source,
        saving: false,
        error: null,
      })
      return true
    } catch (error) {
      update({ saving: false, error: messageOf(error) })
      return false
    }
  }

  return {
    /**
     * Subscribe one component to the store.
     * @param listener - called after every snapshot change.
     * @returns the disposer removing the listener.
     */
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /**
     * The current snapshot. Stable between changes, as `useSyncExternalStore` requires.
     * @returns the snapshot.
     */
    getSnapshot: () => snapshot,
    refresh,
    save,
  }
}
