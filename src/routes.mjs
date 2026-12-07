/**
 * The plugin's single same-origin route: read the prompt library, or replace it.
 *
 * One path carries both methods because `webServer` throws on a duplicate
 * (kind, path) registration and a throw there kills the host fiber. Every
 * handler runs the loopback guard first; the body ceiling is the only limit the
 * server does not enforce for us.
 * @module dsh-local-prompt-menu/src/routes
 */
import { PROMPTS_ROUTE } from './contract.mjs'
import { isTrustedLocalRequest } from './guard.mjs'
import { PromptListError } from './store.mjs'

/** Largest request body accepted, in bytes; the store enforces the real caps. */
const MAX_BODY_BYTES = 4 * 1024 * 1024

/**
 * Answer one request with JSON.
 * @param res - the response.
 * @param status - the HTTP status.
 * @param payload - the JSON payload.
 */
function send(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

/**
 * One error's message.
 * @param error - the thrown value.
 * @returns the message text.
 */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Read a bounded request body.
 * @param req - the request.
 * @returns the text, or null when the body exceeds the ceiling.
 */
async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Build the route table.
 * @param deps - the prompt store and a logger for storage failures.
 * @returns one route entry carrying an `id` for tests plus the webserver fields.
 */
export function createRoutes({ store, log }) {
  const guarded = handler => async (req, res) => {
    if (!isTrustedLocalRequest(req.headers)) {
      log('prompt-menu: refused a request whose Host is not loopback')
      send(res, 403, { error: 'this route is reachable from loopback only' })
      return
    }
    await handler(req, res)
  }

  return [
    {
      id: 'prompts',
      kind: 'exact',
      path: PROMPTS_ROUTE,
      handler: guarded(async (req, res) => {
        if (req.method === 'GET') {
          const categories = typeof store.categories === 'function' ? store.categories() : []
          send(res, 200, { prompts: store.rows(), categories, source: store.source(), file: store.file })
          return
        }
        if (req.method !== 'POST') {
          send(res, 405, { error: 'use GET to read or POST to replace' })
          return
        }
        const body = await readBody(req)
        if (body === null) {
          send(res, 413, { error: 'request body is too large' })
          return
        }
        let parsed
        try {
          parsed = JSON.parse(body === '' ? '{}' : body)
        } catch {
          send(res, 400, { error: 'body must be JSON' })
          return
        }
        // Valid JSON is not necessarily an object: `null`, a string, or an
        // array would otherwise be read for `.prompts` and throw.
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          send(res, 400, { error: 'body must be an object carrying prompts' })
          return
        }
        if (!Array.isArray(parsed.prompts)) {
          send(res, 400, { error: 'prompts must be an array' })
          return
        }
        try {
          const saved = store.save({ prompts: parsed.prompts, categories: parsed.categories })
          const prompts = Array.isArray(saved) ? saved : saved.prompts
          const categories = Array.isArray(saved)
            ? (typeof store.categories === 'function' ? store.categories() : [])
            : saved.categories
          send(res, 200, { prompts, categories, source: 'file', file: store.file })
        } catch (error) {
          // A rejected list is the caller's input; anything else is the
          // plugin's own storage failure and is logged with its cause.
          if (error instanceof PromptListError) {
            send(res, 400, { error: messageOf(error) })
            return
          }
          log(`prompt-menu: saving prompts failed: ${messageOf(error)}`)
          send(res, 500, { error: 'could not save the prompts' })
        }
      }),
    },
  ]
}
