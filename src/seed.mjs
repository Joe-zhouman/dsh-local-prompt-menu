/**
 * The example prompt library a fresh installation starts with.
 *
 * The rows are generated from `examples/prompts.yml`, the file people read in the
 * repository, so the two cannot drift apart; `test/seed.test.mjs` fails when the
 * committed module is stale. Seeding runs only when the prompt file does not exist
 * and the pre-0.2 Config carries no prompts: the seeded rows are ordinary entries
 * the user can edit or delete afterwards, never a read-only overlay.
 * @module dsh-local-prompt-menu/src/seed
 */
import { SEED_CATEGORIES, SEED_PROMPTS } from './seed-data.mjs'
import { writeLibraryFile } from './store.mjs'

export { SEED_CATEGORIES, SEED_PROMPTS }

/**
 * Write the example library to a prompt file that does not exist yet.
 * @param file - absolute path of the prompt file.
 * @param log - the logger the seeding is reported to.
 * @returns the rows as written.
 * @throws {PromptListError} when the bundled examples are unusable.
 */
export function seedPromptsFile(file, log = () => {}) {
  const written = writeLibraryFile(file, { categories: SEED_CATEGORIES, prompts: SEED_PROMPTS })
  log(`prompt-menu: seeded ${String(written.prompts.length)} example prompts into ${file}`)
  return written.prompts
}
