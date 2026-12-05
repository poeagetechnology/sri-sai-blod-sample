import { createApiApp } from './lib/index.js'

function createDevFirestore() {
  const store = new Map()
  let autoId = 1

  const ensureCol = (name) => {
    if (!store.has(name)) store.set(name, new Map())
    return store.get(name)
  }

  const makeDocRef = (colName, docId) => ({
    id: docId,
    async get() {
      const col = ensureCol(colName)
      const exists = col.has(docId)
      const val = exists ? structuredClone(col.get(docId)) : undefined
      return {
        id: docId,
        exists,
        ref: makeDocRef(colName, docId),
        data: () => val,
      }
    },
    async set(data, opts) {
      const col = ensureCol(colName)
      const prev = opts?.merge && col.has(docId) ? col.get(docId) : {}
      col.set(docId, structuredClone({ ...prev, ...data }))
    },
    async update(data) {
      const col = ensureCol(colName)
      if (!col.has(docId)) throw new Error(`Document ${colName}/${docId} does not exist`)
      col.set(docId, structuredClone({ ...col.get(docId), ...data }))
    },
  })

  return {
    collection(colName) {
      return {
        doc: (docId) => makeDocRef(colName, docId),
        async get() {
          const col = ensureCol(colName)
          const docs = Array.from(col.entries()).map(([id, data]) => ({
            id,
            exists: true,
            ref: makeDocRef(colName, id),
            data: () => structuredClone(data),
          }))
          return { empty: docs.length === 0, docs }
        },
        async add(data) {
          const col = ensureCol(colName)
          const id = `dev-${autoId++}`
          col.set(id, structuredClone(data))
          return { id }
        },
        where(field, op, value) {
          return {
            limit(n) {
              return {
                async get() {
                  const col = ensureCol(colName)
                  const matches = Array.from(col.entries())
                    .filter(([, data]) => (op === '==' ? data?.[field] === value : false))
                    .slice(0, n)
                    .map(([id, data]) => ({
                      id,
                      exists: true,
                      ref: makeDocRef(colName, id),
                      data: () => structuredClone(data),
                    }))
                  return { empty: matches.length === 0, docs: matches }
                },
              }
            },
          }
        },
      }
    },
    batch() {
      const ops = []
      return {
        set(docRef, data, opts) {
          ops.push(() => docRef.set(data, opts))
        },
        update(docRef, data) {
          ops.push(() => docRef.update(data))
        },
        async commit() {
          for (const op of ops) {
            await op()
          }
        },
      }
    },
  }
}

function createDevAdminAuth() {
  const usersByUid = new Map()
  let counter = 1

  return {
    async verifyIdToken(token) {
      const found = usersByUid.get(token)
      if (!found) throw new Error('Unauthorized dev token')
      return found
    },
    async createUser({ email, displayName }) {
      const uid = `dev-uid-${counter++}`
      const rec = { uid, email, displayName }
      usersByUid.set(`dev-tok-${uid}`, rec)
      return rec
    },
    async setCustomUserClaims(uid, claims) {
      const rec = usersByUid.get(`dev-tok-${uid}`) || { uid }
      usersByUid.set(`dev-tok-${uid}`, { ...rec, ...(claims || {}) })
    },
  }
}

export function createLocalDevApiMiddleware() {
  return createApiApp({
    adminAuth: createDevAdminAuth(),
    db: createDevFirestore(),
    localDevConsoleSink: true,
  })
}
