import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { apply } from '../index.js'

async function mount(t, controller, snapshots = [], live = []) {
  const dir = await mkdtemp(join(tmpdir(), 'lineage-'))
  const old = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = dir
  const instance = startPlugin(controller, snapshots, live)
  t.after(async () => {
    await instance.dispose()
    if (old === undefined) delete process.env.DSH_PROFILE_DIR
    else process.env.DSH_PROFILE_DIR = old
    await rm(dir, { recursive: true, force: true })
  })
  return instance
}

function startPlugin(controller, snapshots = [], live = []) {
  const cleanup = []
  let handler
  const ctx = {
    get: key => ({
      sessionPersistence: { list: async () => snapshots },
      sessions: { list: () => live },
    })[key],
    sessionController: controller,
    inject: (_, install) => install(ctx),
    effect: setup => cleanup.push(setup()),
    on() {},
    webServer: { register(route) { handler = route.handler; return () => {} } },
  }
  apply(ctx)
  async function dispose() {
    while (cleanup.length) await cleanup.pop()()
  }
  async function read() {
    let payload
    await handler({ url: '/api/plugins/dsh-session-lineage/lineage' }, {
      writeHead(status) { assert.equal(status, 200) },
      end(body) { payload = JSON.parse(body) },
    })
    return payload
  }
  return { read, dispose }
}

test('legacy controller records exact zero, skips side conversations and restores prototype', async t => {
  const controller = Object.create({ async fork(req) { return { sessionId: req.origin || 'child' } } })
  const { read } = await mount(t, controller)
  t.after(() => assert.equal(Object.hasOwn(controller, 'fork'), false))
  await controller.fork({ sessionId: 'root', atSeq: 0 })
  await controller.fork({ sessionId: 'root', origin: 'side' })
  const { edges } = await read()
  assert.deepEqual(Object.keys(edges), ['child'])
  assert.equal(edges.child.forkAtSeq, 0)
})

test('0.4 public entry points preserve plans and isolate concurrent forks', async t => {
  const controller = {
    async fork() { return { sessionId: 'remote' } },
    async forkSession(id, plan) {
      const result = await plan(id)
      await result.beforePresetMount?.()
      return { sessionId: id + '-child' }
    },
  }
  const original = controller.forkSession
  const { read } = await mount(t, controller)
  t.after(() => assert.equal(controller.forkSession, original))
  let calls = 0
  await controller.fork({ sessionId: 'root' })
  await Promise.all(['side', 'subagent', 'rewind', 'ordinary'].map(id =>
    controller.forkSession(id, async source => {
      assert.equal(source, id)
      calls++
      return {
        cut: id === 'ordinary' ? { kind: 'exact', seq: 42 } : { kind: 'message-before', messageId: 'm' },
        meta: id === 'ordinary' ? undefined : { origin: id, parentSession: source },
      }
    })))
  assert.equal(calls, 4)
  await assert.rejects(controller.forkSession('failed', () => ({
    cut: { kind: 'latest-started' }, beforePresetMount() { throw Error('setup failed') },
  })), /setup failed/)
  const { edges } = await read()
  assert.deepEqual(Object.keys(edges).sort(), ['ordinary-child', 'remote', 'rewind-child'])
  assert.equal(edges.remote.parentId, 'root')
  assert.equal(edges['ordinary-child'].forkAtSeq, 42)
  assert.equal(edges['rewind-child'].parentId, 'rewind')
  assert.equal(edges['rewind-child'].forkAtSeq, null)
})

test('cold scan follows rewind headers and skips side and subagent sessions', async t => {
  const snapshots = [undefined, 'side', 'subagent', 'rewind'].map(origin => ({
    header: { id: origin || 'root', origin, isSeeded: !!origin, parentSession: origin && 'root' },
  }))
  const { read } = await mount(t, {}, snapshots)
  const { edges, seededIds } = await read()
  assert.deepEqual(seededIds, ['rewind'])
  assert.equal(edges.rewind.parentId, 'root')
})

for (const [scenario, timestamps] of [
  ['rapid', [1000, 1028, 1082]],
  ['same-millisecond', [1000, 1000, 1000]],
]) {
  test(`${scenario} nested forks recover in reverse listing order without a lineage cache`, async t => {
    const [a, b, c] = timestamps
    const root = [{ type: 'turn/start', time: 1, data: { turn: 1 } }]
    const marker = time => ({ type: 'session/end-seed', time, data: { inherited: true } })
    const child = [...root, marker(b), { type: 'turn/end', time: b, data: { turn: 1 } }]
    const grandchild = [...child, marker(c)]
    const session = (id, createdAt, events, inheritedEventCount) => ({
      id, header: { id, createdAt, isSeeded: inheritedEventCount > 0 },
      inheritedEventCount, snapshotEvents: () => events,
    })
    const { read } = await mount(t, {}, [], [
      session('C', c, grandchild, child.length),
      session('B', b, child, root.length),
      session('A', a, root, 0),
    ])
    const { edges } = await read()
    assert.equal(edges.B?.parentId, 'A')
    assert.equal(edges.C?.parentId, 'B')
  })
}

test('a fork finishing after reload cannot overwrite the replacement cache', async t => {
  const controller = {
    async fork({ sessionId }) { return { sessionId: sessionId + '-child' } },
    async forkSession(id, plan) {
      await plan(id)
      return { sessionId: 'late' }
    },
  }
  const old = await mount(t, controller)
  await controller.fork({ sessionId: 'before' })
  const gate = Promise.withResolvers()
  const pending = controller.forkSession('before', () => gate.promise)
  await old.dispose()

  const replacement = startPlugin(controller)
  try {
    await controller.fork({ sessionId: 'after' })
  } finally {
    // Flush immediately so only the old instance can write after this point.
    await replacement.dispose()
  }
  const path = join(process.env.DSH_PROFILE_DIR, '.plugin-data', 'dsh-session-lineage', 'lineage.json')
  const saved = await readFile(path, 'utf8')
  assert.deepEqual(Object.keys(JSON.parse(saved).explicit).sort(), ['after-child', 'before-child'])
  gate.resolve({ cut: { kind: 'exact', seq: 0 } })
  assert.deepEqual(await pending, { sessionId: 'late' })
  // Allow the 300 ms debounced write to run if disposal failed to prevent it.
  await new Promise(resolve => setTimeout(resolve, 450))
  assert.equal(await readFile(path, 'utf8'), saved)
})
