/**
 * Host half of the local prompt-menu bundle.
 *
 * It owns two things: the prompt file as a cached snapshot, and the same-origin
 * route that reads that snapshot and replaces it. The browser half holds no
 * persistence logic — it fetches the list when it mounts and posts the whole
 * table back on save — so prompts stay out of the profile patch and a save never
 * rewrites a config file the harness re-parses at every start.
 *
 * The file's location is fixed rather than configurable: prompts are user data,
 * and one path keeps both the route and a hand edit looking at the same place.
 * @module dsh-local-prompt-menu
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createRoutes } from './src/routes.mjs'
import { seedPromptsFile } from './src/seed.mjs'
import { PromptMenuSettings } from './src/settings.mjs'
import { createPromptStore, PROMPTS_FILE, resolvePromptRoot } from './src/store.mjs'

/** Bundle id, as the profile's cordis patch row names it. */
export const name = 'dsh-local-prompt-menu'

/**
 * The pre-0.2 prompt list, kept as a migration fallback only; the prompt file is
 * the current source of truth.
 */
export const Config = PromptMenuSettings

/** Services this Host half needs before it applies. */
export const inject = ['webServer']

/**
 * Serve the prompt route over the prompt file.
 * @param ctx - the plugin context, with `webServer` live.
 * @param config - the resolved Config, carrying the legacy prompt list.
 */
export function apply(ctx, config) {
  const file = join(resolvePromptRoot(), PROMPTS_FILE)
  const log = message => { ctx.logger.warn(message) }
  // A fresh installation (no file, no pre-0.2 prompts) starts with the example
  // library instead of an empty menu. An existing file is never touched, and an
  // installation that still carries the legacy Config keeps its own prompts
  // rather than being overwritten by the examples.
  if (config.prompts.length === 0 && !existsSync(file)) {
    try {
      seedPromptsFile(file, log)
    } catch (error) {
      log(`prompt-menu: seeding examples failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const store = createPromptStore(file, { legacy: config.prompts, log })
  for (const route of createRoutes({ store, log })) {
    ctx.effect(
      () => ctx.webServer.register({ kind: route.kind, path: route.path, handler: route.handler }),
      `${name}: ${route.id}`,
    )
  }
}
