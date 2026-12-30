import { addDemoCatalogPhotos, createSeed } from '../mocks/seed'
import type { Database, Session } from '../types/domain'
import { customWeightFloor, isKiloPack } from './commerce'
import { migrateSeedSlugs } from './tenantResolver'

export const dataKey = 'dailybasket.database.v1'
const sessionKey = 'dailybasket.sessions.v1'
const rememberedKey = 'dailybasket.remembered.v1'
export type Sessions = Record<string, Session>
export function loadDatabase(): Database {
  return readDatabase() ?? createSeed()
}
export function readDatabase(): Database | undefined {
  try {
    const raw = localStorage.getItem(dataKey)
    if (raw) {
      const db = JSON.parse(raw) as Database
      migrateSeedSlugs(db.tenants)
      addDemoCatalogPhotos(db)
      for (const product of db.products) {
        if (product.customWeightMinGrams === undefined && /^(lakshmi|fresh|venkat)-(grains|flour)-\d+$/.test(product.id) &&
          product.variants.some(variant => !variant.archived && isKiloPack(variant))) product.customWeightMinGrams = customWeightFloor
      }
      return db
    }
  } catch { /* A fresh demo remains usable when browser storage is blocked. */ }
}
export function saveDatabase(db: Database) {
  localStorage.setItem(dataKey, JSON.stringify(db))
}
const deliveryAreaKey = (tenantId: string) => 'dailybasket.area.' + tenantId
const deliveryAreaEvent = 'dailybasket.delivery-area'
export function loadDeliveryArea(tenantId: string) {
  const key = deliveryAreaKey(tenantId)
  try { return localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? '' } catch { return '' }
}
export function saveDeliveryArea(tenantId: string, area: string) {
  try { localStorage.setItem(deliveryAreaKey(tenantId), area) } catch { return false }
  window.dispatchEvent(new Event(deliveryAreaEvent))
  return true
}
export function subscribeDeliveryArea(notify: () => void) {
  window.addEventListener(deliveryAreaEvent, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(deliveryAreaEvent, notify)
    window.removeEventListener('storage', notify)
  }
}
export function loadSessions(): Sessions {
  return { ...readSessions(() => localStorage.getItem(rememberedKey)), ...readSessions(() => sessionStorage.getItem(sessionKey)) }
}
function readSessions(read: () => string | null): Sessions {
  try { return JSON.parse(read() ?? '{}') as Sessions } catch { return {} }
}
export function saveSessions(sessions: Sessions, previous: Sessions) {
  try { sessionStorage.setItem(sessionKey, JSON.stringify(sessions)) } catch { /* Keep the session in memory. */ }
  try {
    const remembered = readSessions(() => localStorage.getItem(rememberedKey))
    for (const key of new Set([...Object.keys(previous), ...Object.keys(sessions)])) {
      if (previous[key] === sessions[key]) continue
      if (sessions[key]?.role === 'customer' && sessions[key].remember) remembered[key] = sessions[key]
      else delete remembered[key]
    }
    localStorage.setItem(rememberedKey, JSON.stringify(remembered))
  } catch { /* Keep the session in memory. */ }
}
