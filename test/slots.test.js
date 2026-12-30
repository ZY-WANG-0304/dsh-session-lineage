import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

test('mirrors native row actions and disposes removed registrations', () => {
  let plugin
  const loader = { load({ factory }) { plugin = factory(() => ({})) } }
  runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: loader },
  })
  const source = 'sidebar.workspaces.session.row.action'
  const entries = []
  const subscriptions = new Map()
  const injections = new Map()
  const mounts = new Set()
  const slots = {
    inject(name, fn) { injections.set(name, fn) },
    entriesOfSlot(name) { return name === source ? entries : [] },
    subscribe(name, fn) {
      subscriptions.set(name, fn)
      return () => subscriptions.delete(name)
    },
    register(options, component) {
      const mount = { options, component }
      mounts.add(mount)
      return () => mounts.delete(mount)
    },
  }
  plugin.apply({ slots, effect() {}, get() {} })
  const dispose = [...injections.get('shell.overlay')()]
  const entry = {
    options: { id: 'example', order: 110 },
    inject: {}, store: {}, locale: 'example', component() {},
  }
  entries.push(entry)
  subscriptions.get(source)()
  subscriptions.get(source)()
  const actions = () => [...mounts].filter(m => m.options.name === 'lineage.actions')
  assert.equal(actions().length, 1)
  const [action] = actions()
  assert.equal(action.component, entry.component)
  for (const key of ['inject', 'store', 'locale', 'order', 'id']) {
    assert.equal(action.options[key], entry.options[key] ?? entry[key])
  }
  entries.pop()
  subscriptions.get(source)()
  assert.equal(actions().length, 0)
  entries.push(entry)
  subscriptions.get(source)()
  assert.equal(actions().length, 1)
  for (const off of dispose.reverse()) off()
  assert.equal(mounts.size, 0)
  assert.equal(subscriptions.size, 0)
})
