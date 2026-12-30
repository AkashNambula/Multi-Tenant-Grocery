import { useLocation, useNavigate } from 'react-router-dom'
import { useTenantSite } from '../../context/TenantSite'
import { useSelector } from 'react-redux'
import { useCatalogText, useTranslation } from '../../components/common/Language'
import { toast, useSession, useTenant } from '../../hooks/useApp'
import { cartKey, packLabel, resolveLine, sameLine, weightLabel } from '../../services/commerce'
import { groceryApi } from '../../services/groceryApi'
import { makeId } from '../../utils/format'
import { store, type RootState } from '../../store'
import type { CartItem, Intent } from '../../types/domain'

const emptyCart: CartItem[] = []

export function useShopping() {
  const tenant = useTenant()
  const session = useSession('customer:' + tenant.id)
  const t = useTranslation()
  const { name } = useCatalogText()
  const key = cartKey(tenant.id, session?.id)
  const cart = useSelector((state: RootState) => state.db.carts[key] ?? emptyCart)
  const navigate = useNavigate()
  const location = useLocation()
  const { customerBase: base } = useTenantSite()
  return {
    base, cart,
    async add(productId: string, variantId: string, quantity: number, destination: Intent['destination'] = 'shop', weightGrams?: number) {
      const intent = { tenantId: tenant.id, productId, variantId, quantity, weightGrams, destination }
      if (!session) {
        const returnTo = location.pathname + location.search + location.hash
        navigate(base + '/login', { state: { returnTo, intent: { ...intent, actionId: makeId() } } })
        return
      }
      const error = await groceryApi.addToCart(intent)
      if (error) { toast(error, 'error'); return error }
      if (destination === 'checkout') navigate(base + '/checkout')
      else {
        const db = store.getState().db
        const line = db.carts[key]?.find(item => sameLine(item, intent))
        const item = resolveLine(db, tenant.id, intent)
        const count = line?.quantity ?? quantity
        const weight = line?.weightGrams
        const message = weight === undefined ? t(count === quantity ? '{count} added to your bag' : '{count} in your bag', { count })
          : t('{weight} in your bag', { weight: t(weightLabel(weight)) })
        const itemLabel = item ? name(item.product) + (weight === undefined ? ' (' + t(packLabel(item.variant)) + ')' : '') : ''
        toast(itemLabel ? message + ' · ' + itemLabel : message, 'cart-success')
      }
    },
  }
}
