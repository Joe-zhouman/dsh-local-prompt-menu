/**
 * The prompt library on disk: one YAML file holding the ordered list.
 *
 * The file, not this entry's Config, is the source of truth. Prompts are long,
 * unbounded, and are the user's own content; keeping them here means a save
 * rewrites one small file and never the profile patch every restart re-parses.
 * The Config keeps the pre-0.2 `prompts` array only as a one-time fallback for
 * an installation that predates this file.
 * @module dsh-local-prompt-menu/src/store
 */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import yaml from 'js-yaml'

/** File the prompt list lives in, inside the plugin's data directory. */
export const PROMPTS_FILE = 'prompts.yml'

/** Ceiling on the number of prompts one file may hold. */
export const MAX_PROMPTS = 500

/** Ceiling on one title, in characters. */
export const MAX_TITLE_CHARS = 200

/** Ceiling on one prompt's text, in UTF-8 bytes. */
export const MAX_TEXT_BYTES = 64 * 1024

/** Ceiling on the serialized file, in UTF-8 bytes. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024

/** The first line of every written file: the format is for the user to edit. */
const HEADER = '# 提示词菜单：列表顺序就是菜单顺序，一条一项；title 可留空，text 必填。\n'

/**
 * A rejected prompt list. The route maps it to a 400: it is the caller's input,
 * not a storage failure.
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
 * Read one row as `{title, text}`.
 * @param row - one list entry of unknown shape.
 * @param at - the row's index, for the error message.
 * @returns the normalized row.
 * @throws {PromptListError} when the row is not `{title?, text}` with text.
 */
function normalizeRow(row, at) {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) {
    throw new PromptListError(`prompt ${String(at + 1)} must be an object with a text field`)
  }
  const title = row.title ?? ''
  const text = row.text
  if (typeof title !== 'string') throw new PromptListError(`prompt ${String(at + 1)} title must be a string`)
  if (typeof text !== 'string' || text.trim() === '') {
    throw new PromptListError(`prompt ${String(at + 1)} text must be a non-empty string`)
  }
  if (title.length > MAX_TITLE_CHARS) {
    throw new PromptListError(`prompt ${String(at + 1)} title exceeds ${String(MAX_TITLE_CHARS)} characters`)
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    throw new PromptListError(`prompt ${String(at + 1)} text exceeds ${String(MAX_TEXT_BYTES)} bytes`)
  }
  return { title, text }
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
    const text = typeof row.text === 'string' ? row.text : ''
    if (text.trim() === '') continue
    usable.push({ title, text })
  }
  return usable
}

/**
 * Parse the prompt file's text.
 * @param source - the file's text.
 * @returns the normalized list.
 * @throws {PromptListError} when the document or one of its rows is unusable.
 */
export function parsePrompts(source) {
  let document
  try {
    document = yaml.load(source)
  } catch (error) {
    throw new PromptListError(`prompts file is not valid YAML: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (document === null || document === undefined) return []
  return normalizePrompts(document)
}

/**
 * Serialize a prompt list into the file's text.
 * @param rows - the normalized list.
 * @returns the file's text.
 */
export function serializePrompts(rows) {
  if (rows.length === 0) return `${HEADER}[]\n`
  return HEADER + yaml.dump(rows, { lineWidth: -1, noRefs: true })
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
 * Validate a prompt list and replace a file with it atomically.
 * @param file - the destination file.
 * @param rows - the candidate list.
 * @returns the normalized list as written.
 * @throws {PromptListError} when the list is unusable.
 */
export function writePromptsFile(file, rows) {
  const normalized = normalizePrompts(rows)
  mkdirSync(dirname(file), { recursive: true })
  writeFileAtomic(file, serializePrompts(normalized))
  return normalized
}

/**
 * Create the store every reader and the route share: the list as a cached
 * snapshot, rebuilt whenever the file's mtime or size moves so an edit made in
 * an editor outside dsh is picked up by the next read.
 * @param file - absolute path of the prompt file.
 * @param options - the legacy Config rows and a logger for unreadable files.
 * @returns readers over the current list plus the writer the save route uses.
 */
export function createPromptStore(file, { legacy = [], log = () => {} } = {}) {
  let cache = { signature: null, rows: [], source: 'file' }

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
      cache = { signature: '', rows, source: rows.length > 0 ? 'config' : 'file' }
      return cache
    }
    let rows
    try {
      rows = parsePrompts(readFileSync(file, 'utf8'))
    } catch (error) {
      // An unreadable file is reported and degrades to an empty menu rather
      // than failing the plugin: the file is the user's to fix by hand.
      log(`prompt-menu: ${file} is unusable: ${error instanceof Error ? error.message : String(error)}`)
      rows = []
    }
    cache = { signature: current, rows, source: 'file' }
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
     * Where the current list came from: the file, or the legacy Config fallback.
     * @returns `'file'` or `'config'`.
     */
    source: () => load().source,
    /**
     * Replace the whole list and persist it.
     * @param rows - the caller's candidate list.
     * @returns the normalized list as written.
     * @throws {PromptListError} when the list is unusable.
     */
    save(rows) {
      const normalized = writePromptsFile(file, rows)
      cache = { signature: signature(), rows: normalized, source: 'file' }
      return normalized
    },
  }
}
