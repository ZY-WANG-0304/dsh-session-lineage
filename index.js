import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const name = 'dsh-session-lineage'
export const inject = ['webServer']

const STORE_VERSION = 2
const ROUTE_PREFIX = '/api/plugins/dsh-session-lineage'
const MAX_READ_CONCURRENCY = 8
const FINGERPRINT_EVENTS_CAP = 5000
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const ALLOWED_LINK_SOURCES = new Set(['manual', 'runtime-fork'])

// Rewind children remain visible, including their archived ancestors.
function isHiddenOrigin(origin) {
  return origin === 'side' || origin === 'subagent'
}

function isSafeKey(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !FORBIDDEN_KEYS.has(value)
}

function sanitizeRecordMap(obj) {
  const out = Object.create(null)
  if (!obj || typeof obj !== 'object') return out
  for (const [k, v] of Object.entries(obj)) {
    if (!isSafeKey(k)) continue
    out[k] = v
  }
  return out
}

/**
 * Resolve where the durable session-lineage cache lives for the active profile.
 */
function resolveStorePath(pkgName = 'dsh-session-lineage') {
  const profileDir = process.env.DSH_PROFILE_DIR
  if (profileDir) {
    return join(profileDir, '.plugin-data', pkgName, 'lineage.json')
  }
  const home = process.env.DSH_HOME || join(process.env.HOME || '.', '.dsh')
  return join(home, 'plugin-data', pkgName, 'lineage.json')
}

function emptyStore() {
  return {
    version: STORE_VERSION,
    /** Explicit parent records keyed by child sessionId (recorded at fork time or manual edit). */
    explicit: Object.create(null),
    /** Cached inferred parent records keyed by child sessionId. */
    inferred: Object.create(null),
    /** Per-session lightweight prefix fingerprint cache keyed by sessionId. */
    fingerprints: Object.create(null),
  }
}

async function readStoreFile(storePath, legacyPath) {
  for (const candidate of [storePath, legacyPath].filter(Boolean)) {
    try {
      const raw = await readFile(candidate, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && parsed.version === STORE_VERSION) {
        return {
          version: STORE_VERSION,
          explicit: sanitizeRecordMap(parsed.explicit),
          inferred: sanitizeRecordMap(parsed.inferred),
          fingerprints: sanitizeRecordMap(parsed.fingerprints),
          migratedFromLegacy: candidate === legacyPath,
        }
      }
      if (parsed && typeof parsed === 'object' && parsed.explicit && typeof parsed.explicit === 'object') {
        // Carry forward explicit/manual links even across store version upgrades.
        return {
          version: STORE_VERSION,
          explicit: sanitizeRecordMap(parsed.explicit),
          inferred: Object.create(null),
          fingerprints: Object.create(null),
          migratedFromLegacy: candidate === legacyPath,
        }
      }
    } catch {
      // Try next candidate.
    }
  }
  return emptyStore()
}

async function writeStoreFile(storePath, data) {
  await mkdir(dirname(storePath), { recursive: true })
  const tmpPath = `${storePath}.${process.pid}.${randomUUID()}.tmp`
  try {
    await writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8')
    await rename(tmpPath, storePath)
  } catch (err) {
    await unlink(tmpPath).catch(() => {})
    throw err
  }
}

/**
 * Compute a fast, stable fingerprint for a single SessionEvent WITHOUT hashing full JSON payloads.
 * Uses event type + exact millisecond timestamp + small deterministic marker (id/turn/step/callId/text length).
 * Because buildForkSeed copies source events verbatim, type + time + marker is virtually collision-free
 * and ~100x faster than JSON.stringify + SHA-256 on megabyte tool outputs.
 */
function fingerprintEvent(ev) {
  if (!ev || typeof ev !== 'object') return ''
  const type = typeof ev.type === 'string' ? ev.type : ''
  const timePart = typeof ev.time === 'number' ? String(ev.time) : ''
  const data = ev.data
  let marker = ''
  if (data && typeof data === 'object') {
    if (typeof data.id === 'string') marker = data.id
    else if (typeof data.callId === 'string') marker = data.callId
    else if (typeof data.turn === 'number') marker = `${data.turn}:${data.step ?? ''}`
    else if (data.message && typeof data.message.id === 'string') marker = data.message.id
    else if (typeof data.title === 'string') marker = data.title.slice(0, 32)
    else if (data.inherited === true) marker = 'inherited'
  }
  return `${type}|${timePart}|${marker}`
}

/**
 * Extract compact prefix fingerprints from a session's event list.
 * Only records hashes at:
 *  - seq 0 (firstEventHash, for fast candidate bucketing)
 *  - the session's own inheritedBoundary (if seeded)
 *  - any requested target boundaries (for parent candidates)
 */
function buildSessionFingerprint(sessionId, header, revision, inheritedEventCount, events, targetBoundaries, totalEventCount) {
  const cap = Math.min(events.length, FINGERPRINT_EVENTS_CAP)
  const prefixHashes = {}
  let running = createHash('sha256')
  let boundarySeq = -1
  let effectiveInherited = typeof inheritedEventCount === 'number' && inheritedEventCount > 0 ? inheritedEventCount : 0

  // Determine the furthest seq we actually need to hash.
  let maxTarget = 0
  if (targetBoundaries && targetBoundaries.size > 0) {
    for (const b of targetBoundaries) {
      if (b > maxTarget) maxTarget = b
    }
  }
  const needInheritedScan = Boolean(header.isSeeded) && effectiveInherited === 0
  const ownInheritedEdge = effectiveInherited > 0 ? effectiveInherited - 1 : -1
  const maxSeqNeeded = needInheritedScan
    ? cap - 1
    : Math.min(cap - 1, Math.max(0, ownInheritedEdge, maxTarget))

  for (let i = 0; i <= maxSeqNeeded && i < cap; i++) {
    const ev = events[i]
    if (!ev) break
    if (ev.type === 'session/end-seed' && ev.data && ev.data.inherited === true) {
      // In multi-level forks (A -> B -> C), C may inherit B's earlier end-seed marker before C's own end-seed.
      // Only treat this marker as C's own inherited boundary when effectiveInherited wasn't supplied by storage,
      // or when it sits at the exact effectiveInherited offset.
      if (effectiveInherited === 0) {
        boundarySeq = i - 1
        if (boundarySeq >= 0 && !prefixHashes[String(boundarySeq)]) {
          prefixHashes[String(boundarySeq)] = running.copy().digest('hex').slice(0, 16)
        }
      } else if (i === effectiveInherited) {
        boundarySeq = i - 1
        if (boundarySeq >= 0 && !prefixHashes[String(boundarySeq)]) {
          prefixHashes[String(boundarySeq)] = running.copy().digest('hex').slice(0, 16)
        }
        if (maxTarget <= boundarySeq) break
      }
    }
    const fp = fingerprintEvent(ev)
    running.update(fp)
    running.update('\n')

    const isZero = i === 0
    const isInheritedEdge = effectiveInherited > 0 && i === effectiveInherited - 1
    const isTarget = targetBoundaries ? targetBoundaries.has(i) : false
    if (isZero || isInheritedEdge || isTarget) {
      prefixHashes[String(i)] = running.copy().digest('hex').slice(0, 16)
    }
  }

  // If effectiveInherited wasn't supplied by handle metadata, the LAST inherited end-seed marker we saw is our own cut.
  if (effectiveInherited === 0 && boundarySeq >= 0) {
    effectiveInherited = boundarySeq + 1
  }

  const inheritedBoundary = effectiveInherited > 0 ? effectiveInherited - 1 : boundarySeq
  const inheritedHash = inheritedBoundary >= 0 ? (prefixHashes[String(inheritedBoundary)] || null) : null
  const firstEventHash = prefixHashes['0'] || null
  const realEventCount = Math.max(events.length, typeof totalEventCount === 'number' && Number.isFinite(totalEventCount) ? totalEventCount : 0)

  return {
    sessionId,
    revision: String(revision ?? ''),
    createdAt: typeof header.createdAt === 'number' ? header.createdAt : 0,
    cwd: typeof header.cwd === 'string' ? header.cwd : '',
    isSeeded: Boolean(header.isSeeded),
    origin: header.origin === 'subagent' ? 'subagent' : 'ordinary',
    headerParentSession: typeof header.parentSession === 'string' ? header.parentSession : null,
    inheritedEventCount: effectiveInherited,
    inheritedBoundary,
    inheritedHash,
    firstEventHash,
    eventCount: realEventCount,
    prefixHashes,
  }
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0
  async function runner() {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await worker(items[idx], idx)
    }
  }
  const runners = []
  const count = Math.min(limit, items.length)
  for (let i = 0; i < count; i++) runners.push(runner())
  await Promise.all(runners)
  return results
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    let settled = false
    req.on('data', (chunk) => {
      if (settled) return
      total += chunk.length
      if (total > 1024 * 1024) {
        settled = true
        req.destroy()
        reject(new HttpError(413, 'Request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'Request body must be a JSON object'))
          return
        }
        resolve(parsed)
      } catch {
        reject(new HttpError(400, 'Invalid JSON body'))
      }
    })
    req.on('error', (err) => {
      if (settled) return
      settled = true
      reject(err)
    })
  })
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

/**
 * Given all session fingerprints, infer fork parent for every seeded ordinary session
 * that does not have an explicit parent record.
 */
function inferHistoricalLineage(fingerprintsMap, explicitMap) {
  const inferred = {}
  const all = Object.values(fingerprintsMap).filter((fp) => fp && fp.origin !== 'subagent')

  // Index by firstEventHash for fast candidate narrowing.
  const byFirstEvent = new Map()
  for (const fp of all) {
    if (!fp.firstEventHash) continue
    let bucket = byFirstEvent.get(fp.firstEventHash)
    if (!bucket) {
      bucket = []
      byFirstEvent.set(fp.firstEventHash, bucket)
    }
    bucket.push(fp)
  }

  for (const child of all) {
    if (!child.isSeeded) continue
    if (explicitMap[child.sessionId]) continue

    // 1. Historical ordinary forks might still carry header.parentSession pointing to an existing ordinary session.
    if (child.headerParentSession && fingerprintsMap[child.headerParentSession]) {
      const parentFp = fingerprintsMap[child.headerParentSession]
      if (parentFp.origin !== 'subagent' && parentFp.sessionId !== child.sessionId) {
        inferred[child.sessionId] = {
          parentId: parentFp.sessionId,
          source: 'header',
          forkAtSeq: child.inheritedBoundary >= 0 ? child.inheritedBoundary : null,
          confidence: 1,
        }
        continue
      }
    }

    // 2. Match exact inherited prefix hash against earlier sessions with the same first event.
    if (child.inheritedBoundary < 0 || !child.inheritedHash || !child.firstEventHash) {
      continue
    }

    const candidates = byFirstEvent.get(child.firstEventHash) || []
    let bestParent = null
    let bestScore = -1

    for (const cand of candidates) {
      if (cand.sessionId === child.sessionId) continue
      // Descendants share the same prefix. Never let a later fork win by list order.
      if (cand.createdAt > child.createdAt) continue
      // With equal timestamps, require evidence that the child inherited the
      // candidate's own seed marker before treating a seeded session as its parent.
      if (cand.createdAt === child.createdAt && cand.isSeeded &&
          (cand.inheritedBoundary < 0 || cand.inheritedBoundary >= child.inheritedBoundary)) continue
      // Candidate must have at least as many events as the inherited boundary.
      const candHashAtBoundary = cand.prefixHashes ? cand.prefixHashes[String(child.inheritedBoundary)] : undefined
      if (candHashAtBoundary !== child.inheritedHash) continue

      // Scoring among multiple valid ancestors (e.g., A -> B -> C where C matches both A and B at boundary):
      // Prefer the closest ancestor:
      // - If candidate itself is seeded with an inheritedBoundary < child.inheritedBoundary,
      //   candidate is a closer (deeper) branch along the same lineage!
      // - Prefer candidate created closest to (but before) child.createdAt.
      // - Prefer same cwd.
      const sameCwdBonus = child.cwd && cand.cwd === child.cwd ? 100000 : 0
      const depthBonus = cand.isSeeded && cand.inheritedBoundary >= 0 && cand.inheritedBoundary < child.inheritedBoundary
        ? (cand.inheritedBoundary + 1) * 10
        : 0
      const recencyBonus = Math.max(0, 10000 - Math.min(10000, Math.floor(Math.max(0, child.createdAt - cand.createdAt) / 1000)))
      const score = sameCwdBonus + depthBonus + recencyBonus

      if (score > bestScore) {
        bestScore = score
        bestParent = cand
      }
    }

    if (bestParent) {
      inferred[child.sessionId] = {
        parentId: bestParent.sessionId,
        source: 'prefix-match',
        forkAtSeq: child.inheritedBoundary,
        confidence: 0.95,
      }
    }
  }

  // Prevent any accidental cycle in inferred edges.
  for (const childId of Object.keys(inferred)) {
    const visited = new Set([childId])
    let curr = inferred[childId]?.parentId
    while (curr) {
      if (visited.has(curr)) {
        delete inferred[childId]
        break
      }
      visited.add(curr)
      curr = explicitMap[curr]?.parentId || inferred[curr]?.parentId || null
    }
  }

  return inferred
}

/**
 * Check if setting childId -> parentId would introduce a cycle.
 */
function wouldCreateCycle(childId, parentId, mergedEdges) {
  if (!parentId || childId === parentId) return true
  const visited = new Set([childId])
  let curr = parentId
  while (curr) {
    if (visited.has(curr)) return true
    visited.add(curr)
    curr = mergedEdges[curr]?.parentId || null
  }
  return false
}

export function apply(ctx) {
  const storePath = resolveStorePath('dsh-session-lineage')
  const legacyStorePath = resolveStorePath('dsh-workspace-fork-tree')
  let store = emptyStore()
  let initialized = false
  let initPromise = null
  let scanPromise = null
  let nextForcePromise = null
  let disposed = false
  let saveTimer = null
  let writeChain = Promise.resolve()
  let lastScanAt = 0
  const sseClients = new Map() // Map<res, heartbeatTimer>

  function flushSave() {
    const snapshot = {
      version: store.version,
      explicit: { ...store.explicit },
      inferred: { ...store.inferred },
      fingerprints: { ...store.fingerprints },
    }
    writeChain = writeChain
      .then(() => writeStoreFile(storePath, snapshot))
      .catch((err) => {
        console.warn('[dsh-session-lineage] failed to persist lineage store:', err)
      })
    return writeChain
  }

  function scheduleSave() {
    if (disposed || saveTimer) return
    saveTimer = setTimeout(() => {
      saveTimer = null
      void flushSave()
    }, 300)
  }

  function buildMergedEdges() {
    const edges = Object.create(null)
    for (const [childId, rec] of Object.entries(store.inferred)) {
      if (rec && rec.parentId && isSafeKey(childId)) {
        edges[childId] = { ...rec }
      }
    }
    for (const [childId, rec] of Object.entries(store.explicit)) {
      if (!rec || !isSafeKey(childId)) continue
      if (rec.parentId === null) {
        // Explicit unlink overrides inferred edge.
        delete edges[childId]
      } else if (rec.parentId) {
        edges[childId] = { ...rec }
      }
    }
    return edges
  }

  function buildPayload() {
    const edges = buildMergedEdges()
    const seededIds = []
    for (const fp of Object.values(store.fingerprints)) {
      if (fp && fp.isSeeded && fp.origin !== 'subagent') {
        seededIds.push(fp.sessionId)
      }
    }
    return {
      version: STORE_VERSION,
      updatedAt: Date.now(),
      lastScanAt,
      scanning: scanPromise !== null,
      edges,
      seededIds,
    }
  }

  function closeSseClient(res) {
    const timer = sseClients.get(res)
    if (timer !== undefined) {
      clearInterval(timer)
      sseClients.delete(res)
    }
    try {
      if (!res.writableEnded) res.end()
    } catch {
      // Ignore.
    }
  }

  function broadcastUpdate() {
    if (sseClients.size === 0) return
    const data = `event: lineage\ndata: ${JSON.stringify(buildPayload())}\n\n`
    for (const res of Array.from(sseClients.keys())) {
      try {
        if (res.writableEnded || res.destroyed) {
          closeSseClient(res)
        } else {
          res.write(data)
        }
      } catch {
        closeSseClient(res)
      }
    }
  }

  async function ensureInitialized() {
    if (initialized) return
    if (!initPromise) {
      initPromise = (async () => {
        const loaded = await readStoreFile(storePath, legacyStorePath)
        const migrated = Boolean(loaded.migratedFromLegacy)
        delete loaded.migratedFromLegacy
        store = loaded
        initialized = true
        if (migrated) scheduleSave()
      })()
    }
    await initPromise
  }

  async function scanAllSessions({ force = false } = {}) {
    await ensureInitialized()
    if (scanPromise) {
      if (!force) return scanPromise
      if (!nextForcePromise) {
        const prev = scanPromise
        nextForcePromise = prev.catch(() => {}).then(() => {
          nextForcePromise = null
          return scanAllSessions({ force: true })
        })
      }
      return nextForcePromise
    }

    const persistence = ctx.get('sessionPersistence')
    const sessionStore = ctx.get('sessions')
    if (!persistence && !sessionStore) {
      lastScanAt = Date.now()
      return buildPayload()
    }

    scanPromise = (async () => {
      try {
        const snapshots = persistence ? await persistence.list() : []
        const seenIds = new Set()
        const allValidSnapshots = []
        const liveById = new Map()

        // Collect live in-memory sessions first so disk reads never overwrite fresher in-memory state.
        if (sessionStore && typeof sessionStore.list === 'function') {
          for (const liveSession of sessionStore.list()) {
            if (!liveSession || !liveSession.header || isHiddenOrigin(liveSession.header.origin)) continue
            if (!isSafeKey(liveSession.id)) continue
            seenIds.add(liveSession.id)
            liveById.set(liveSession.id, liveSession)
          }
        }

        const seededToRead = []
        for (const snap of snapshots) {
          if (!snap || !snap.header || !isSafeKey(snap.header.id)) continue
          const id = snap.header.id
          if (isHiddenOrigin(snap.header.origin)) continue
          seenIds.add(id)

          if (liveById.has(id)) continue

          const rev = String(snap.revision ?? '')
          if (snap.formatStatus === 'migration-required') {
            store.fingerprints[id] = {
              sessionId: id,
              revision: rev,
              createdAt: snap.header.createdAt || 0,
              cwd: snap.header.cwd || '',
              isSeeded: Boolean(snap.header.isSeeded),
              origin: 'ordinary',
              headerParentSession: snap.header.parentSession || null,
              inheritedEventCount: 0,
              inheritedBoundary: -1,
              inheritedHash: null,
              firstEventHash: null,
              eventCount: snap.eventCount || 0,
              prefixHashes: {},
            }
            continue
          }

          allValidSnapshots.push({ id, snap })

          // Pass 1 queue: seeded sessions needing prefix inference whose revision changed or aren't fingerprinted yet.
          const existing = store.fingerprints[id]
          const needsSeededRead = Boolean(snap.header.isSeeded)
            && !store.explicit[id]
            && !snap.header.parentSession
            && (force || !existing || existing.revision !== rev || existing.inheritedBoundary < 0 || !existing.inheritedHash)
          if (needsSeededRead) {
            seededToRead.push({ id, snap })
          }
        }

        // Fingerprint live seeded sessions immediately so their boundaries enter neededBoundaries.
        for (const [id, liveSession] of liveById.entries()) {
          const events = typeof liveSession.snapshotEvents === 'function' ? liveSession.snapshotEvents() : []
          const rev = `live:${events.length}`
          const existing = store.fingerprints[id]
          if (force || !existing || existing.revision !== rev) {
            store.fingerprints[id] = buildSessionFingerprint(
              id,
              liveSession.header,
              rev,
              liveSession.inheritedEventCount || 0,
              events,
              null,
              events.length,
            )
          }
        }

        const readOneSession = async (id, snap, targetBoundaries) => {
          let handle = null
          try {
            handle = await persistence.open(id, 'read')
            const inherited = handle.inheritedEventCount || 0
            let readLimit = FINGERPRINT_EVENTS_CAP
            if (targetBoundaries && targetBoundaries.size > 0) {
              let maxB = inherited > 0 ? inherited - 1 : 0
              for (const b of targetBoundaries) if (b > maxB) maxB = b
              readLimit = Math.min(FINGERPRINT_EVENTS_CAP, maxB + 2)
            } else if (snap.header.isSeeded && inherited > 0) {
              readLimit = Math.min(FINGERPRINT_EVENTS_CAP, inherited + 2)
            }
            const readResult = await handle.read(0, readLimit)
            const events = readResult && Array.isArray(readResult.events) ? readResult.events : []
            const totalEventCount = typeof snap.eventCount === 'number' && snap.eventCount > events.length
              ? snap.eventCount
              : events.length
            store.fingerprints[id] = buildSessionFingerprint(
              id,
              handle.header || snap.header,
              snap.revision,
              inherited,
              events,
              targetBoundaries,
              totalEventCount,
            )
          } catch {
            // Ignore corrupt or transiently unavailable sessions.
          } finally {
            if (handle) {
              try {
                await handle.close()
              } catch {
                // Ignore close errors.
              }
            }
          }
        }

        // Pass 1: read seeded sessions needing prefix inference.
        if (persistence && seededToRead.length > 0) {
          await mapWithConcurrency(seededToRead, MAX_READ_CONCURRENCY, ({ id, snap }) =>
            readOneSession(id, snap, null),
          )
        }

        // Collect all needed fork boundaries from all seeded sessions needing prefix matching.
        const neededBoundaries = new Set()
        let latestSeededCreatedAt = 0
        for (const fp of Object.values(store.fingerprints)) {
          if (!fp || fp.origin === 'subagent' || !fp.isSeeded) continue
          if (store.explicit[fp.sessionId]) continue
          if (fp.headerParentSession && seenIds.has(fp.headerParentSession)) continue
          if (fp.inheritedBoundary >= 0) {
            neededBoundaries.add(fp.inheritedBoundary)
            if (fp.createdAt > latestSeededCreatedAt) latestSeededCreatedAt = fp.createdAt
          }
        }

        // Pass 2: check ALL valid snapshots (including previously cached ones!) and live sessions
        // for any missing boundary hashes needed to match seeded children.
        if (neededBoundaries.size > 0) {
          // Live sessions: recompute in memory with neededBoundaries if any boundary is missing.
          for (const [id, liveSession] of liveById.entries()) {
            const fp = store.fingerprints[id]
            const events = typeof liveSession.snapshotEvents === 'function' ? liveSession.snapshotEvents() : []
            let missing = !fp || !fp.firstEventHash
            if (!missing) {
              for (const b of neededBoundaries) {
                if (b < events.length && fp.prefixHashes[String(b)] === undefined) {
                  missing = true
                  break
                }
              }
            }
            if (missing) {
              store.fingerprints[id] = buildSessionFingerprint(
                id,
                liveSession.header,
                `live:${events.length}`,
                liveSession.inheritedEventCount || 0,
                events,
                neededBoundaries,
                events.length,
              )
            }
          }

          if (persistence) {
            const candidatesToRead = allValidSnapshots.filter(({ id, snap }) => {
              if ((snap.header.createdAt || 0) > latestSeededCreatedAt) return false
              const rev = String(snap.revision ?? '')
              const existing = store.fingerprints[id]
              const knownCount = Math.max(existing?.eventCount || 0, snap.eventCount || 0)
              if (force || !existing || existing.revision !== rev) {
                return true
              }
              if (knownCount === 0) return false
              if (!existing.firstEventHash) return true
              for (const b of neededBoundaries) {
                if (b < knownCount && existing.prefixHashes[String(b)] === undefined) {
                  return true
                }
              }
              return false
            })

            if (candidatesToRead.length > 0) {
              await mapWithConcurrency(candidatesToRead, MAX_READ_CONCURRENCY, ({ id, snap }) =>
                readOneSession(id, snap, neededBoundaries),
              )
            }
          }
        }

        // Ensure header-only metadata is present for any remaining non-candidate sessions (without reading their logs).
        for (const { id, snap } of allValidSnapshots) {
          if (!store.fingerprints[id]) {
            store.fingerprints[id] = {
              sessionId: id,
              revision: String(snap.revision ?? ''),
              createdAt: snap.header.createdAt || 0,
              cwd: snap.header.cwd || '',
              isSeeded: Boolean(snap.header.isSeeded),
              origin: 'ordinary',
              headerParentSession: snap.header.parentSession || null,
              inheritedEventCount: 0,
              inheritedBoundary: -1,
              inheritedHash: null,
              firstEventHash: null,
              eventCount: snap.eventCount || 0,
              prefixHashes: {},
            }
          }
        }

        // Prune deleted sessions from fingerprint cache.
        for (const cachedId of Object.keys(store.fingerprints)) {
          if (!seenIds.has(cachedId)) {
            delete store.fingerprints[cachedId]
          }
        }

        store.inferred = sanitizeRecordMap(inferHistoricalLineage(store.fingerprints, store.explicit))
        lastScanAt = Date.now()
        scheduleSave()
        broadcastUpdate()
        return buildPayload()
      } finally {
        scanPromise = null
      }
    })()

    return scanPromise
  }

  async function recordFork(parentId, result, atSeq, origin) {
    if (disposed || isHiddenOrigin(origin) || !isSafeKey(parentId) || !isSafeKey(result?.sessionId)) return
    try {
      await ensureInitialized()
      // Keep manual overrides and avoid duplicate notifications if the host delegates.
      if (disposed || store.explicit[result.sessionId]) return
      store.explicit[result.sessionId] = {
        parentId,
        source: 'runtime-fork',
        forkAtSeq: Number.isSafeInteger(atSeq) ? atSeq : null,
        recordedAt: Date.now(),
        confidence: 1,
      }
      scheduleSave()
      broadcastUpdate()
    } catch (err) {
      console.warn('[dsh-session-lineage] failed to record runtime fork:', err)
    }
  }

  // In 0.4 the remote and local entry points independently delegate to commands.
  ctx.inject(['sessionController'], (scopedCtx) => {
    const controller = scopedCtx.sessionController
    function intercept(key, wrap) {
      const original = controller?.[key]
      if (typeof original !== 'function') return
      const hadOwn = Object.prototype.hasOwnProperty.call(controller, key)
      const wrapped = wrap(original.bind(controller))
      controller[key] = wrapped
      scopedCtx.effect(() => () => {
        if (controller[key] !== wrapped) return
        if (hadOwn) controller[key] = original
        else delete controller[key]
      })
    }

    intercept('fork', (fork) => async (request) => {
      const result = await fork(request)
      await recordFork(request.sessionId, result, request.atSeq, request.origin)
      return result
    })
    intercept('forkSession', (forkSession) => async (sessionId, plan) => {
      // Let the host observe the source and invoke the planner exactly once.
      let chosen
      const result = await forkSession(sessionId, async (source) => {
        chosen = await plan(source)
        return chosen
      })
      const cut = chosen?.cut
      await recordFork(sessionId, result, cut?.kind === 'exact' ? cut.seq : null, chosen?.meta?.origin)
      return result
    })
  })

  // 2. Listen to session/created so newly created / forked sessions trigger incremental inference.
  let incrementalTimer = null
  ctx.on('session/created', (session) => {
    if (!session || !session.header || isHiddenOrigin(session.header.origin)) return
    if (session.header.isSeeded) {
      if (incrementalTimer) clearTimeout(incrementalTimer)
      incrementalTimer = setTimeout(() => {
        incrementalTimer = null
        scanAllSessions().catch(() => {})
      }, 400)
    }
  })

  // 3. Register HTTP endpoints under /api/plugins/dsh-session-lineage/*
  const disposeRoute = ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const subPath = url.pathname.slice(ROUTE_PREFIX.length) || '/'
        const method = (req.method || 'GET').toUpperCase()

        await ensureInitialized()

        if (method === 'GET' && (subPath === '/' || subPath === '/lineage')) {
          if (lastScanAt === 0 && !scanPromise) {
            await scanAllSessions()
          }
          sendJson(res, 200, buildPayload())
          return
        }

        if (method === 'POST' && subPath === '/rescan') {
          const force = url.searchParams.get('force') === '1'
          const payload = await scanAllSessions({ force })
          sendJson(res, 200, payload)
          return
        }

        if (method === 'POST' && subPath === '/link') {
          const body = await readJsonBody(req)
          const childId = typeof body.childId === 'string' ? body.childId.trim() : ''
          const parentId = body.parentId === null ? null : (typeof body.parentId === 'string' ? body.parentId.trim() : '')
          const rawSource = typeof body.source === 'string' ? body.source : 'manual'
          const source = ALLOWED_LINK_SOURCES.has(rawSource) ? rawSource : 'manual'
          if (!isSafeKey(childId)) {
            sendJson(res, 400, { error: 'childId must be a valid session id' })
            return
          }
          if (parentId !== null) {
            if (!isSafeKey(parentId)) {
              sendJson(res, 400, { error: 'parentId must be a valid session id or null' })
              return
            }
            const merged = buildMergedEdges()
            if (wouldCreateCycle(childId, parentId, merged)) {
              sendJson(res, 400, { error: 'Cannot set parent: this would create a cycle in the fork tree' })
              return
            }
          }
          const existingExplicit = store.explicit[childId]
          const preservedForkAtSeq = typeof body.forkAtSeq === 'number'
            ? body.forkAtSeq
            : (existingExplicit && existingExplicit.parentId === parentId && typeof existingExplicit.forkAtSeq === 'number'
                ? existingExplicit.forkAtSeq
                : null)
          store.explicit[childId] = {
            parentId,
            source,
            forkAtSeq: preservedForkAtSeq,
            recordedAt: Date.now(),
            confidence: 1,
          }
          scheduleSave()
          broadcastUpdate()
          sendJson(res, 200, buildPayload())
          return
        }

        if (method === 'GET' && subPath === '/events') {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
          })
          res.write(`event: lineage\ndata: ${JSON.stringify(buildPayload())}\n\n`)
          const heartbeat = setInterval(() => {
            try {
              if (res.writableEnded || res.destroyed) {
                closeSseClient(res)
              } else {
                res.write(': ping\n\n')
              }
            } catch {
              closeSseClient(res)
            }
          }, 25000)
          sseClients.set(res, heartbeat)
          req.on('close', () => { closeSseClient(res) })
          res.on('error', () => { closeSseClient(res) })
          return
        }

        sendJson(res, 404, { error: 'Not found' })
      } catch (err) {
        if (!res.headersSent) {
          const status = err instanceof HttpError ? err.statusCode : 500
          sendJson(res, status, { error: err instanceof Error ? err.message : String(err) })
        } else {
          closeSseClient(res)
        }
      }
    },
  })

  // Kick off initial background scan shortly after startup.
  const startupTimer = setTimeout(() => {
    scanAllSessions().catch((err) => {
      console.warn('[dsh-session-lineage] initial scan failed:', err)
    })
  }, 500)

  ctx.effect(() => () => {
    // Flush already queued changes, but reject new writes from in-flight callbacks.
    disposed = true
    clearTimeout(startupTimer)
    if (incrementalTimer) clearTimeout(incrementalTimer)
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
      void flushSave()
    }
    for (const res of Array.from(sseClients.keys())) {
      closeSseClient(res)
    }
    sseClients.clear()
    disposeRoute()
    return writeChain
  })
}
