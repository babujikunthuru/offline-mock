const DATABASE_NAME = 'talkready'
const DATABASE_VERSION = 1
const RECORDINGS_STORE = 'recordings'
const CACHE_STORE = 'cache'

let databasePromise

function openDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'))
  }
  if (databasePromise) return databasePromise

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(RECORDINGS_STORE)) {
        database.createObjectStore(RECORDINGS_STORE, { keyPath: 'id' })
      }
      if (!database.objectStoreNames.contains(CACHE_STORE)) {
        database.createObjectStore(CACHE_STORE, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        databasePromise = null
      }
      resolve(request.result)
    }
    request.onerror = () => {
      databasePromise = null
      reject(request.error || new Error('Could not open local storage.'))
    }
    request.onblocked = () => {
      databasePromise = null
      reject(new Error('Local storage is blocked by another open tab.'))
    }
  })

  return databasePromise
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error || new Error('Local storage operation failed.'))
    transaction.onabort = () => reject(transaction.error || new Error('Local storage operation was cancelled.'))
  })
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Local storage request failed.'))
  })
}

async function scopedCacheKey(key) {
  const token = localStorage.getItem('talkready-token')
  if (!token) return `anonymous:${key}`

  if (globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(token)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${fingerprint}:${key}`
  }

  let fingerprint = 2166136261
  for (let index = 0; index < token.length; index++) {
    fingerprint = Math.imul(fingerprint ^ token.charCodeAt(index), 16777619)
  }
  return `${(fingerprint >>> 0).toString(36)}:${key}`
}

export async function saveRecording({ sessionId, questionId, blob, createdAt = Date.now() }) {
  if (!sessionId || questionId === null || questionId === undefined || String(questionId) === '' || !(blob instanceof Blob) || blob.size === 0) {
    throw new Error('A session, question, and non-empty audio recording are required.')
  }

  const database = await openDatabase()
  const id = `${sessionId}:${questionId}`
  const transaction = database.transaction(RECORDINGS_STORE, 'readwrite')
  const store = transaction.objectStore(RECORDINGS_STORE)
  const completed = transactionDone(transaction)
  const request = store.get(id)
  const saved = new Promise((resolve, reject) => {
    request.onsuccess = () => {
      store.put({
        id,
        sessionId: String(sessionId),
        questionId: String(questionId),
        blob,
        mimeType: blob.type || 'audio/webm',
        createdAt,
        updatedAt: createdAt,
      })
      resolve()
    }
    request.onerror = () => reject(request.error || new Error('Could not save this recording.'))
  })
  await Promise.all([saved, completed])
}

export async function listRecordings() {
  const database = await openDatabase()
  const transaction = database.transaction(RECORDINGS_STORE, 'readonly')
  const completed = transactionDone(transaction)
  const [records] = await Promise.all([
    requestResult(transaction.objectStore(RECORDINGS_STORE).getAll()),
    completed,
  ])
  return records.sort((left, right) => right.createdAt - left.createdAt)
}

export async function deleteRecording(id) {
  const database = await openDatabase()
  const transaction = database.transaction(RECORDINGS_STORE, 'readwrite')
  const completed = transactionDone(transaction)
  transaction.objectStore(RECORDINGS_STORE).delete(id)
  await completed
}

export async function cacheData(key, data) {
  if (!key) throw new Error('A cache key is required.')
  const scopedKey = await scopedCacheKey(key)
  const database = await openDatabase()
  const transaction = database.transaction(CACHE_STORE, 'readwrite')
  const completed = transactionDone(transaction)
  transaction.objectStore(CACHE_STORE).put({ key: scopedKey, data, updatedAt: Date.now() })
  await completed
}

export async function getCachedData(key) {
  const scopedKey = await scopedCacheKey(key)
  const database = await openDatabase()
  const transaction = database.transaction(CACHE_STORE, 'readonly')
  const completed = transactionDone(transaction)
  const [record] = await Promise.all([
    requestResult(transaction.objectStore(CACHE_STORE).get(scopedKey)),
    completed,
  ])
  return record?.data
}

export async function clearUserData() {
  const database = await openDatabase()
  const transaction = database.transaction([RECORDINGS_STORE, CACHE_STORE], 'readwrite')
  const completed = transactionDone(transaction)
  transaction.objectStore(RECORDINGS_STORE).clear()
  transaction.objectStore(CACHE_STORE).clear()
  await completed
}
