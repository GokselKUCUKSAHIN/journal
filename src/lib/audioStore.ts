const DB_NAME = 'sesli-gunluk'
const DB_VERSION = 1
const AUDIO_STORE = 'audio'
const SQLITE_STORE = 'sqlite'
const SQLITE_KEY = 'journal.sqlite'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE)
      }
      if (!db.objectStoreNames.contains(SQLITE_STORE)) {
        db.createObjectStore(SQLITE_STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB açılamadı'))
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB isteği başarısız'))
  })
}

export async function saveAudio(path: string, blob: Blob): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(AUDIO_STORE, 'readwrite')
  await requestToPromise(tx.objectStore(AUDIO_STORE).put(blob, path))
  db.close()
}

export async function loadAudio(path: string): Promise<Blob | undefined> {
  const db = await openDb()
  const tx = db.transaction(AUDIO_STORE, 'readonly')
  const blob = await requestToPromise(tx.objectStore(AUDIO_STORE).get(path))
  db.close()
  return blob as Blob | undefined
}

export async function saveSqliteFile(bytes: Uint8Array): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(SQLITE_STORE, 'readwrite')
  await requestToPromise(tx.objectStore(SQLITE_STORE).put(bytes, SQLITE_KEY))
  db.close()
}

export async function loadSqliteFile(): Promise<Uint8Array | undefined> {
  const db = await openDb()
  const tx = db.transaction(SQLITE_STORE, 'readonly')
  const bytes = await requestToPromise(tx.objectStore(SQLITE_STORE).get(SQLITE_KEY))
  db.close()
  return bytes as Uint8Array | undefined
}
