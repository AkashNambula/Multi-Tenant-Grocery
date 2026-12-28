import { useSelector } from 'react-redux'
import { useOutletContext } from 'react-router-dom'
import { notify, store, type NoticeTone, type RootState } from '../store'
import type { Tenant } from '../types/domain'

export const useDb = () => useSelector((state: RootState) => state.db)
export const useSession = (key: string) => useSelector((state: RootState) => state.sessions[key])
export const useTenant = () => useOutletContext<Tenant>()
export const toast = (message: string, tone?: NoticeTone) => store.dispatch(notify(message, tone))
