/**
 * Artifact smoke test: judge what the deployment actually loads — the built
 * host entry and the browser factory — instead of the sources.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

const host = await import(pathToFileURL(join(root, 'lib/index.js')).href)
assert.equal(host.name, 'dsh-local-prompt-menu')
assert.equal(typeof host.apply, 'function')
assert.deepEqual(host.inject, ['webServer'])
// The Config survives only as the pre-0.2 migration fallback: the prompt file
// is the source of truth and the settings half no longer projects this schema.
assert.deepEqual(host.Config({}).prompts, [])
assert.deepEqual(host.Config({ prompts: [{ title: 'x', text: 'y' }] }).prompts, [{ title: 'x', text: 'y' }])

const code = readFileSync(join(root, 'lib/client.js'), 'utf8')
assert.ok(code.startsWith('window.__ModuleLoader__.load('), 'client artifact must be a loader factory')

const window = { __ModuleLoader__: { load(registration) { this.registration = registration } } }
new Function('window', code)(window)
const registration = window.__ModuleLoader__.registration
assert.equal(registration.id, 'dsh-local-prompt-menu')

const react = {
  Fragment: 'fragment',
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  useCallback: callback => callback,
  useMemo: factory => factory(),
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: initial => ({ current: initial ?? null }),
}
const primitives = { Button: 'button', Input: 'input', MenuItemButton: 'row', MenuSurface: 'surface' }
const requested = []
const exported = registration.factory((specifier) => {
  requested.push(specifier)
  if (specifier === 'react') return react
  if (specifier === 'react-dom') return { createPortal: node => node }
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  assert.fail(`unexpected module: ${specifier}`)
})
assert.deepEqual(exported.inject, ['slots', 'locale'])

// The browser half now fetches the categorized library instead of reading a config form.
const originalFetch = globalThis.fetch
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({
    categories: ['审查'],
    prompts: [{ title: '审查', category: '审查', text: '请审查这段代码' }],
    file: 'prompts.yml',
    source: 'file',
  }),
})
const registrations = []
exported.apply({
  effect: factory => { factory() },
  locale: { register: () => {} },
  get: () => undefined,
  slots: {
    inject: (_name, factory) => { factory() },
    register: (options, component) => { registrations.push({ options, component }); return () => {} },
  },
})
globalThis.fetch = originalFetch
assert.deepEqual(registrations.map(entry => entry.options.name), ['conversation.input.left', 'settings.section'])

const trigger = registrations[0].component
const element = trigger({ inputActions: { captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }), insertText: () => true }, sessionId: 's1' })
assert.ok(element !== null, 'the trigger renders with input actions')
const section = registrations[1].component({ t: key => key })
assert.ok(section !== null, 'the settings section renders')

console.log('smoke ok')
