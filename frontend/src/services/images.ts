import { makeId } from '../utils/format'

function openImages() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dailybasket.images', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('uploads')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveImage(file: File) {
  const id = makeId()
  const db = await openImages()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('uploads', 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      transaction.objectStore('uploads').put(file, id)
    })
    return 'idb:' + id
  } finally {
    db.close()
  }
}

export async function readImage(reference: string) {
  const db = await openImages()
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const request = db.transaction('uploads').objectStore('uploads').get(reference.slice(4))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
