/**
 * The one path both halves of the bundle agree on.
 *
 * The Host registers the route here and the browser half fetches it; keeping the
 * string in one module means a rename cannot leave the two halves disagreeing.
 * @module dsh-local-prompt-menu/contract
 */

/** Path of the plugin's prompt route: `GET` reads the list, `POST` replaces it. */
export const PROMPTS_ROUTE = '/plugins/prompt-menu/prompts'
