/**
 * The prompt library on disk: one YAML file holding the ordered categories and
 * prompt list.
 *
 * The file, not this entry's Config, is the source of truth. Prompts are long,
 * unbounded, and are the user's own content; keeping them here means a save
 * rewrites one small file and never the profile patch every restart re-parses.
 * The Config keeps the pre-0.2 `prompts` array only as a one-time fallback for
 * an installation that predates this file.
 *
 * Both document layouts are accepted when reading:
 * - Legacy / simple flat YAML list: `[ { title?, category?, text }, ... ]`
 * - Structured library mapping: `{ categories?: string[], prompts: [...] }`
 *
 * Writing keeps flat files as a flat YAML list when there are no categories,
 * and writes the structured `{ categories, prompts }` layout whenever
 * categories are in use.
 * @module dsh-local-prompt-menu/src/store
 */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import yaml from 'js-yaml'
import { canonicalizeLibrary } from './pipeline.mjs'

/** File the prompt library lives in, inside the plugin's data directory. */
export const PROMPTS_FILE = 'prompts.yml'

/** Ceiling on the number of prompts one file may hold. */
export const MAX_PROMPTS = 500

/** Ceiling on the number of categories one file may hold. */
export const MAX_CATEGORIES = 100

/** Ceiling on one title, in characters. */
export const MAX_TITLE_CHARS = 200

/** Ceiling on one category name, in characters. */
export const MAX_CATEGORY_CHARS = 100

/** Ceiling on one prompt's text, in UTF-8 bytes. */
export const MAX_TEXT_BYTES = 64 * 1024

/** Ceiling on the serialized file, in UTF-8 bytes. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024

/** Header written for flat uncategorized files. */
const FLAT_HEADER = '# 提示词菜单：列表顺序就是菜单顺序，一条一项；title 可留空，text 必填。\n'

/** Header written for categorized library files. */
const GROUPED_HEADER = '# 提示词菜单：categories 决定分类顺序，prompts 顺序决定同分类下的菜单顺序；title / category 可留空，text 必填。\n'

/**
 * A rejected prompt library. The route maps it to a 400: it is the caller's
 * input, not a storage failure.
 */
export class PromptListError extends Error {}

/**
 * Resolve the plugin's data directory.
 * @param env - the process environment.
 * @param home - the user's home directory.
 * @returns the absolute directory holding the prompt file.
 */
export function resolvePromptRoot(env = process.env, home = homedir()) {
  const dshHome = env.DSH_HOME !== undefined && env.DSH_HOME !== '' ? env.DSH_HOME : join(home, '.dsh')
  return join(dshHome, 'prompt-menu')
}

/**
 * Read one row as `{title, text, category}`.
 * @param row - one list entry of unknown shape.
 * @param at - the row's index, for the error message.
 * @returns the normalized row.
 * @throws {PromptListError} when the row is not `{title?, category?, text}` with text.
 */
function normalizeRow(row, at) {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) {
    throw new PromptListError(`prompt ${String(at + 1)} must be an object with a text field`)
  }
  const title = row.title ?? ''
  const categoryRaw = row.category ?? ''
  const text = row.text
  if (typeof title !== 'string') throw new PromptListError(`prompt ${String(at + 1)} title must be a string`)
  if (typeof categoryRaw !== 'string') throw new PromptListError(`prompt ${String(at + 1)} category must be a string`)
  const category = categoryRaw.trim()
  if (typeof text !== 'string' || text.trim() === '') {
    throw new PromptListError(`prompt ${String(at + 1)} text must be a non-empty string`)
  }
  if (title.length > MAX_TITLE_CHARS) {
    throw new PromptListError(`prompt ${String(at + 1)} title exceeds ${String(MAX_TITLE_CHARS)} characters`)
  }
  if (category.length > MAX_CATEGORY_CHARS) {
    throw new PromptListError(`prompt ${String(at + 1)} category exceeds ${String(MAX_CATEGORY_CHARS)} characters`)
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    throw new PromptListError(`prompt ${String(at + 1)} text exceeds ${String(MAX_TEXT_BYTES)} bytes`)
  }
  return { title, text, category }
}

/**
 * Validate and normalize an explicit category list.
 * @param categories - candidate category array (or undefined).
 * @returns deduplicated trimmed category list.
 * @throws {PromptListError} when `categories` is invalid.
 */
export function normalizeCategories(categories) {
  if (categories === undefined) return []
  if (!Array.isArray(categories)) throw new PromptListError('categories must be an array')
  const seen = new Set()
  const out = []
  for (let at = 0; at < categories.length; at += 1) {
    const entry = categories[at]
    if (typeof entry !== 'string') throw new PromptListError(`category ${String(at + 1)} must be a string`)
    const name = entry.trim()
    if (name === '') continue
    if (name.length > MAX_CATEGORY_CHARS) {
      throw new PromptListError(`category ${String(at + 1)} exceeds ${String(MAX_CATEGORY_CHARS)} characters`)
    }
    if (seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  if (out.length > MAX_CATEGORIES) {
    throw new PromptListError(`categories exceeds ${String(MAX_CATEGORIES)} entries`)
  }
  return out
}

/**
 * Validate and normalize a whole prompt list.
 * @param rows - the candidate list.
 * @returns the normalized list.
 * @throws {PromptListError} when the list or one of its rows is unusable.
 */
export function normalizePrompts(rows) {
  if (!Array.isArray(rows)) throw new PromptListError('prompts must be an array')
  if (rows.length > MAX_PROMPTS) throw new PromptListError(`prompts exceeds ${String(MAX_PROMPTS)} entries`)
  const normalized = rows.map((row, at) => normalizeRow(row, at))
  if (Buffer.byteLength(JSON.stringify(normalized), 'utf8') > MAX_FILE_BYTES) {
    throw new PromptListError(`prompts exceed ${String(MAX_FILE_BYTES)} bytes in total`)
  }
  return normalized
}

/**
 * Validate and normalize a full library `{ categories, prompts }`.
 * Any non-empty `category` present on a prompt row is merged into `categories`
 * after the explicit entries, and prompts are canonicalized into display order
 * when categories are in use.
 * @param input - either a prompt array or `{ prompts, categories? }`.
 * @returns normalized `{ categories, prompts }`.
 * @throws {PromptListError} when the input is invalid.
 */
export function normalizeLibrary(input) {
  let rawPrompts
  let rawCategories
  if (Array.isArray(input)) {
    rawPrompts = input
    rawCategories = []
  } else if (input !== null && typeof input === 'object') {
    if (!Object.hasOwn(input, 'prompts') && !Object.hasOwn(input, 'categories')) {
      throw new PromptListError('prompts file must be a list or an object carrying prompts')
    }
    rawPrompts = Object.hasOwn(input, 'prompts') && input.prompts !== undefined ? input.prompts : []
    rawCategories = input.categories
  } else {
    throw new PromptListError('prompts must be an array or library object')
  }

  const prompts = normalizePrompts(rawPrompts)
  const explicitCategories = normalizeCategories(rawCategories)
  const canonical = canonicalizeLibrary(prompts, explicitCategories)
  if (canonical.categories.length > MAX_CATEGORIES) {
    throw new PromptListError(`categories exceeds ${String(MAX_CATEGORIES)} entries`)
  }
  if (Buffer.byteLength(JSON.stringify(canonical), 'utf8') > MAX_FILE_BYTES) {
    throw new PromptListError(`prompts exceed ${String(MAX_FILE_BYTES)} bytes in total`)
  }
  return canonical
}

/**
 * Normalize the pre-0.2 Config list: lenient, because a stale row is a legacy
 * value this version did not write and must not fail the plugin over.
 * @param rows - the Config `prompts` array.
 * @returns the usable rows.
 */
function legacyRows(rows) {
  if (!Array.isArray(rows)) return []
  const usable = []
  for (const row of rows) {
    if (row === null || typeof row !== 'object') continue
    const title = typeof row.title === 'string' ? row.title : ''
    const category = typeof row.category === 'string' ? row.category.trim() : ''
    const text = typeof row.text === 'string' ? row.text : ''
    if (text.trim() === '') continue
    usable.push({ title, text, category })
  }
  return usable
}

/**
 * Parse the prompt file's text into `{ categories, prompts }`.
 * @param source - the file's text.
 * @returns the normalized library.
 * @throws {PromptListError} when the document or one of its rows is unusable.
 */
export function parseLibrary(source) {
  let document
  try {
    document = yaml.load(source)
  } catch (error) {
    throw new PromptListError(`prompts file is not valid YAML: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (document === null || document === undefined) return { categories: [], prompts: [] }
  return normalizeLibrary(document)
}

/**
 * Parse the prompt file's text into its prompt rows.
 * @param source - the file's text.
 * @returns the normalized prompt list.
 * @throws {PromptListError} when the document or one of its rows is unusable.
 */
export function parsePrompts(source) {
  return parseLibrary(source).prompts
}

/**
 * Strip empty `category` before dumping to YAML so hand-editing stays clean.
 * @param row - one normalized prompt row.
 * @returns YAML-friendly row object.
 */
function serializableRow(row) {
  const category = typeof row.category === 'string' ? row.category.trim() : ''
  if (category === '') return { title: row.title ?? '', text: row.text }
  return { title: row.title ?? '', category, text: row.text }
}

/**
 * Serialize a library (`{ categories, prompts }` or a prompt list) into YAML.
 * Flat uncategorized libraries remain a top-level YAML list; categorized
 * libraries write `{ categories, prompts }`.
 * @param input - `{ categories, prompts }` or a prompt array.
 * @returns the file's text.
 */
export function serializeLibrary(input) {
  const { categories, prompts } = normalizeLibrary(input)
  if (categories.length === 0) {
    if (prompts.length === 0) return `${FLAT_HEADER}[]\n`
    return FLAT_HEADER + yaml.dump(prompts.map(serializableRow), { lineWidth: -1, noRefs: true })
  }
  return GROUPED_HEADER + yaml.dump(
    { categories, prompts: prompts.map(serializableRow) },
    { lineWidth: -1, noRefs: true },
  )
}

/**
 * Serialize a prompt list (or library object) into YAML.
 * @param rows - prompt list or `{ categories, prompts }`.
 * @returns the file's text.
 */
export function serializePrompts(rows) {
  return serializeLibrary(rows)
}

/**
 * Replace a file's contents through a sibling temp file, so a crash mid-write
 * leaves the previous file intact instead of a truncated one.
 * @param path - the destination file.
 * @param text - the complete new contents.
 */
function writeFileAtomic(path, text) {
  const tmp = `${path}.${String(process.pid)}.${String(Date.now())}.tmp`
  writeFileSync(tmp, text, 'utf8')
  try {
    renameSync(tmp, path)
  } catch (error) {
    rmSync(tmp, { force: true })
    throw error
  }
}

/**
 * Validate a library and replace a file with it atomically.
 * @param file - the destination file.
 * @param input - prompt list or `{ categories, prompts }`.
 * @returns normalized `{ categories, prompts }` as written.
 * @throws {PromptListError} when the library is unusable.
 */
export function writeLibraryFile(file, input) {
  const normalized = normalizeLibrary(input)
  mkdirSync(dirname(file), { recursive: true })
  writeFileAtomic(file, serializeLibrary(normalized))
  return normalized
}

/**
 * Validate a prompt list (or library object) and replace a file with it atomically.
 * @param file - the destination file.
 * @param rows - candidate prompt list or `{ categories, prompts }`.
 * @returns the normalized prompt list as written.
 * @throws {PromptListError} when the list is unusable.
 */
export function writePromptsFile(file, rows) {
  return writeLibraryFile(file, rows).prompts
}

/**
 * Create the store every reader and the route share: the library as a cached
 * snapshot, rebuilt whenever the file's mtime or size moves so an edit made in
 * an editor outside dsh is picked up by the next read.
 * @param file - absolute path of the prompt file.
 * @param options - the legacy Config rows and a logger for unreadable files.
 * @returns readers over the current library plus the writer the save route uses.
 */
export function createPromptStore(file, { legacy = [], log = () => {} } = {}) {
  let cache = { signature: null, rows: [], categories: [], source: 'file' }

  /**
   * The file's change signature; empty means it is not there yet.
   * @returns mtime and size, or `''`.
   */
  function signature() {
    try {
      const stat = statSync(file)
      return `${String(stat.mtimeMs)}:${String(stat.size)}`
    } catch {
      return ''
    }
  }

  function load() {
    const current = signature()
    if (current === cache.signature) return cache
    if (current === '') {
      // No file yet: an installation that predates 0.2 still has its prompts in
      // the entry Config. They are shown, never written back; the first save
      // creates the file and from then on the file wins.
      const rows = legacyRows(legacy)
      cache = { signature: '', rows, categories: [], source: rows.length > 0 ? 'config' : 'file' }
      return cache
    }
    let library
    try {
      library = parseLibrary(readFileSync(file, 'utf8'))
    } catch (error) {
      // An unreadable file is reported and degrades to an empty menu rather
      // than failing the plugin: the file is the user's to fix by hand.
      log(`prompt-menu: ${file} is unusable: ${error instanceof Error ? error.message : String(error)}`)
      library = { categories: [], prompts: [] }
    }
    cache = { signature: current, rows: library.prompts, categories: library.categories, source: 'file' }
    return cache
  }

  return {
    /** Absolute path of the prompt file, for the settings hint. */
    file,
    /**
     * The current prompt list.
     * @returns the rows.
     */
    rows: () => load().rows,
    /**
     * The current ordered category list.
     * @returns the category names.
     */
    categories: () => load().categories,
    /**
     * The full current library snapshot.
     * @returns `{ categories, prompts }`.
     */
    library: () => {
      const snap = load()
      return { categories: snap.categories, prompts: snap.rows }
    },
    /**
     * Where the current list came from: the file, or the legacy Config fallback.
     * @returns `'file'` or `'config'`.
     */
    source: () => load().source,
    /**
     * Replace the whole library and persist it.
     * Accepts either `(prompts, categories?)` or `({ prompts, categories? })`.
     * @param input - prompt list or `{ prompts, categories }`.
     * @param categories - optional category list when `input` is an array.
     * @returns the normalized prompt list when called with an array, or `{ categories, prompts }` when called with an object.
     * @throws {PromptListError} when the library is unusable.
     */
    save(input, categories) {
      const asObject = !Array.isArray(input) && input !== null && typeof input === 'object'
      const normalized = writeLibraryFile(file, asObject ? input : (Array.isArray(input) ? { prompts: input, categories } : input))
      cache = { signature: signature(), rows: normalized.prompts, categories: normalized.categories, source: 'file' }
      return asObject ? normalized : normalized.prompts
    },
  }
}
