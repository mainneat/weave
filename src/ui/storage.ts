import type { Strategy } from '../core/engine'
const DB = 'hypearliquid-pairs'
const VERSION = 3
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('strategies')) db.createObjectStore('strategies', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('operations')) db.createObjectStore('operations', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('plans')) db.createObjectStore('plans', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('strategyVersions')) db.createObjectStore('strategyVersions', { keyPath: 'key' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function getStrategies(): Promise<Strategy[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('strategies', 'readonly')
    const req = tx.objectStore('strategies').getAll()
    req.onsuccess = () => resolve(req.result as Strategy[])
    req.onerror = () => reject(req.error)
    tx.oncomplete = () => db.close()
  })
}
export async function saveStrategy(strategy: Strategy): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['strategies', 'strategyVersions'], 'readwrite')
    const latest = tx.objectStore('strategies')
    const request = latest.get(strategy.id)
    request.onsuccess = () => {
      const current = request.result as Strategy | undefined
      if (current && strategy.version <= current.version) { tx.abort(); return }
      latest.put(strategy)
      tx.objectStore('strategyVersions').put({ key: `${strategy.id}:${strategy.version}`, strategy })
    }
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
    tx.onabort = () => { db.close(); reject(new Error('Strategy changed in another tab. Reload the library before saving.')) }
  })
}
/** Removes a strategy from the library. Its saved versions stay for recovery exports and signed plans. */
export async function deleteStrategy(id: string): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('strategies', 'readwrite')
    tx.objectStore('strategies').delete(id)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
}
export async function getStrategyVersions(): Promise<Strategy[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('strategyVersions', 'readonly')
    const req = tx.objectStore('strategyVersions').getAll()
    req.onsuccess = () => resolve((req.result as {strategy:Strategy}[]).map(row => row.strategy))
    req.onerror = () => reject(req.error)
    tx.oncomplete = () => db.close()
  })
}

export async function getRecord<T>(store: 'strategies' | 'operations' | 'plans', id: string): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly')
    const req = tx.objectStore(store).get(id)
    req.onsuccess = () => resolve(req.result as T | undefined)
    req.onerror = () => reject(req.error)
    tx.oncomplete = () => db.close()
  })
}
export async function getAllRecords<T>(store: 'operations' | 'plans'): Promise<T[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly')
    const req = tx.objectStore(store).getAll()
    req.onsuccess = () => resolve(req.result as T[])
    req.onerror = () => reject(req.error)
    tx.oncomplete = () => db.close()
  })
}
export async function putRecord(store: 'operations' | 'plans', value: { id: string }): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.objectStore(store).put(value)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
}
