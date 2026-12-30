import { readLegacyImage } from './images'

const legacyKey = 'dailybasket.database.v1'
export function hasLegacyData() {
  try { return localStorage.getItem(legacyKey) !== null } catch { return false }
}

function asDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function downloadLegacyData() {
  const raw = localStorage.getItem(legacyKey)
  if (!raw) throw new Error('This browser has no previous grocery records.')
  const references = new Set<string>()
  const database = JSON.parse(raw, (key, value: unknown) => {
    if (['credential', 'adminCredential', 'intents'].includes(key)) return undefined
    if (typeof value === 'string' && value.startsWith('idb:')) references.add(value)
    return value
  })
  const images: Record<string, string> = {}
  for (const reference of references) {
    const image = await readLegacyImage(reference)
    if (!image) throw new Error('An image is missing. Export from the browser profile that originally saved it.')
    images[reference] = await asDataUrl(image)
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify({
    format: 'onevisit-browser-export-v1', database, images,
  })], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'onevisit-private-legacy-export.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000)
}
