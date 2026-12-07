/**
 * The prompt-menu configuration: one ordered list of prompts, each a title and
 * the text inserted at the composer caret.
 *
 * The list is this plugin entry's Config rather than a settings namespace, so
 * the settings service projects it, the active profile's patch persists every
 * edit, and Loader commits a new value without remounting the plugin. The
 * browser half reads and writes the same entry through `ctx.configForms` under
 * {@link PROMPT_MENU_ENTRY}.
 *
 * `prompts` is one volatile field rather than a volatile node per prompt: the
 * editor writes the list as a whole, and a prompt must be addable without the
 * schema having declared its index.
 * @module dsh-local-prompt-menu/src/settings
 */
import z from '@deepseek-ai/schemastery'

/** Profile entry id the settings form and the browser half address. */
export const PROMPT_MENU_ENTRY = 'local-prompt-menu'

/** One prompt row: the menu label and the text it inserts. */
const Prompt = z.object({
  title: z.string().default(''),
  text: z.string().required(),
})

/**
 * The plugin Config the settings form projects. An empty list is the whole
 * starting point: the menu shows its "add prompts in settings" line until the
 * user writes one.
 */
export const PromptMenuSettings = z.object({
  prompts: z.array(Prompt).default([]).volatile(),
})
