/**
 * The prompt-menu configuration.
 *
 * Since 0.2 the prompt list lives in `$DSH_HOME/prompt-menu/prompts.yml`, not
 * in this entry's Config: the settings section reads and writes the file
 * through the plugin's own routes, and a save never rewrites the profile patch.
 * The `prompts` field survives only as the fallback an installation upgraded
 * from 0.1 still carries: it is shown while the file does not exist yet, and the
 * first save creates the file, after which the file wins. New prompts are never
 * written back here.
 * @module dsh-local-prompt-menu/src/settings
 */
import z from '@deepseek-ai/schemastery'

/** One legacy prompt row: the menu label and the text it inserts. */
const LegacyPrompt = z.object({
  title: z.string().default(''),
  text: z.string().required(),
})

/**
 * The pre-0.2 prompt list, read once as a migration fallback. Everything the
 * current version writes goes to the prompt file instead.
 */
export const PromptMenuSettings = z.object({
  prompts: z.array(LegacyPrompt).default([]),
})
