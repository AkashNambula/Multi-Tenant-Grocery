import { useEffect, useState, useSyncExternalStore } from 'react'
import { activeDeliveryZones, deliveryKey } from '../services/commerce'
import { loadDeliveryArea, subscribeDeliveryArea } from '../services/persistence'
import { takingOrders } from '../services/storeHours'
import { useSelector } from 'react-redux'
import { useOutletContext } from 'react-router-dom'
import { notify, store, type NoticeTone, type RootState } from '../store'
import type { Tenant } from '../types/domain'

export const useDb = () => useSelector((state: RootState) => state.db)
export const useSession = (key: string) => useSelector((state: RootState) => state.sessions[key])
export const useTenant = () => useOutletContext<Tenant>()
export function useTakingOrders(tenant?: Tenant) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  return !!tenant && takingOrders(tenant, now)
}
export function useDeliveryZone(tenant?: Tenant) {
  const selection = useSyncExternalStore(subscribeDeliveryArea, () => tenant ? loadDeliveryArea(tenant.id) : '')
  return tenant && activeDeliveryZones(tenant).find(zone => deliveryKey(zone) === selection)
}
export const toast = (message: string, tone?: NoticeTone) => store.dispatch(notify(message, tone))
