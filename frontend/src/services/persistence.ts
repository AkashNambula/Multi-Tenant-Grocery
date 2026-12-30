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
