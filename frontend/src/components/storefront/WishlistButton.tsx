import { Heart } from 'lucide-react'
import { useSelector } from 'react-redux'
import { toast, useSession, useTenant } from '../../hooks/useApp'
import { cartKey } from '../../services/commerce'
import { groceryApi } from '../../services/groceryApi'
import type { RootState } from '../../store'
import type { Product } from '../../types/domain'
import { useCatalogText, useTranslation } from '../common/Language'

const empty: string[] = []

export function useWishlist() {
  const tenant = useTenant()
  const session = useSession('customer:' + tenant.id)
  const key = cartKey(tenant.id, session?.id)
  return useSelector((state: RootState) => state.db.wishlists?.[key] ?? empty)
}

export function WishlistButton({ product, className = '' }: { product: Product; className?: string }) {
  const saved = useWishlist().includes(product.id)
  const t = useTranslation()
  const { name } = useCatalogText()
  const label = t('Save {name} to wishlist', { name: name(product) })
  return <button type="button" className={'icon-btn wishlist-button ' + className} aria-label={label} aria-pressed={saved}
    title={saved ? t('Remove from wishlist') : t('Save to wishlist')} onClick={async () => {
      const error = await groceryApi.toggleWishlist(product.tenantId, product.id)
      if (error) toast(error, 'error')
      else if (saved) toast('Removed from wishlist', 'destructive')
      else toast('Added to wishlist')
    }}><Heart size={20} aria-hidden="true" fill={saved ? 'currentColor' : 'none'}/></button>
}
