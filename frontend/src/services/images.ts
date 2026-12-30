import { api, imageUrl, type Scope } from './apiClient'
import { tenantScope } from './groceryApi'
import { storePath } from './workspace'

type Purpose = 'logo' | 'banner' | 'product' | 'category' | 'review'
export type UploadTarget = { tenantId: string; purpose: Purpose; platform?: boolean }
const previews = new Map<string, string>()

export async function saveImage(file: File, target: UploadTarget) {
  const scope: Scope = target.platform ? { role: 'super-admin' } :
    tenantScope(target.tenantId, target.purpose === 'review' ? 'customer' : 'shop-admin')
  const endpoint = target.platform ? '/platform/uploads/' + target.tenantId : storePath(scope.slug!) + '/uploads'
  const body = new FormData()
  body.set('file', file)
  const { reference } = await api<{ reference: string }>(endpoint + '/' + target.purpose, { method: 'POST', scope, body })
  previews.set(reference, URL.createObjectURL(file))
  return reference
}

export function storedImageUrl(reference: string) {
  return previews.get(reference) ?? imageUrl(reference)
}

export async function readLegacyImage(reference: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dailybasket.images', 1)
    request.onupgradeneeded = () => request.transaction?.abort()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const request = db.transaction('uploads').objectStore('uploads').get(reference.slice(4))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}
