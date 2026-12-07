/**
 * Host half of the local prompt-menu bundle. It declares nothing but the
 * prompt table as this entry's Config: the settings service projects that
 * schema into a form keyed by the entry id, the browser half reads and writes
 * that form, and Loader owns persistence and live updates. There is no Host
 * behaviour to apply — the row exists so the browser half has a package to
 * load from.
 * @module dsh-local-prompt-menu
 */
import { PromptMenuSettings } from './src/settings.mjs'

/** Bundle id, as the profile's cordis patch row names it. */
export const name = 'dsh-local-prompt-menu'

/** The prompt table, projected into the settings form for this entry. */
export const Config = PromptMenuSettings

/**
 * No Host behaviour: the Config schema above is the whole Host surface.
 */
export function apply() {}
