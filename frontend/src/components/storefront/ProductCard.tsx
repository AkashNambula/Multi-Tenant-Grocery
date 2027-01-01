import { useCatalogText, useTranslation } from '../common/Language'
import { Link, useLocation } from 'react-router-dom'
import { useState } from 'react'
import { Package, Plus } from 'lucide-react'
import { Badge } from '../common/ui'
import { StoredImage } from '../common/StoredImage'
import { useShopping } from '../../features/cart/useShopping'
import { WishlistButton } from './WishlistButton'
import { useTakingOrders, useTenant } from '../../hooks/useApp'
import { adjustStock, availableVariants, customerStock, packLabel, packStockStatus, percentage, productImages, stockStatusTone, stockUsed } from '../../services/commerce'
import type { Product, Variant } from '../../types/domain'
import { money } from '../../utils/format'

export function PackPrice({ variant }: { variant: Variant }) {
  return <span className="pack-price"><strong>{money(variant.price)}</strong>{variant.mrp > variant.price && <del>{money(variant.mrp)}</del>}</span>
}
export function ProductImage({ product, reference = productImages(product)[0] ?? '', className = '' }: { product: Product; reference?: string; className?: string }) {
  const { name } = useCatalogText()
  return <div className={'product-image ' + className}><StoredImage reference={reference} alt={name(product)} loading="lazy"
    fallback={<Package size={42} strokeWidth={1.2} aria-hidden="true"/>}/></div>
}
export function ProductCard({ product, variant: shownVariant, packs = availableVariants(product) }: { product: Product; variant?: Variant; packs?: Variant[] }) {
  const { pathname, search, hash } = useLocation()
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const takingOrders = useTakingOrders(tenant)
  const { base, cart, add } = useShopping()
  const [selected, setSelected] = useState('')
  const variant = packs.find(item => item.id === selected) ?? shownVariant ?? packs.find(item => customerStock(item) >= product.min) ?? packs[0]
  if (!variant) return null
  const discount = percentage(variant)
  const lines = cart.filter(line => line.productId === product.id && line.variantId === variant.id)
  const quantityInBag = lines.find(line => line.weightGrams === undefined)?.quantity ?? 0
  const used = lines.reduce((sum, line) => sum + stockUsed(line), 0)
  const remaining = Math.max(0, Math.floor(adjustStock(Math.min(customerStock(variant), product.max), -used)))
  const status = packStockStatus(variant, product.low, product.min)
  const inBag = quantityInBag > 0
  const addQuantity = inBag ? 1 : product.min
  const productName = name(product)
  const productLink = {
    to: base + '/product/' + product.id + '?pack=' + encodeURIComponent(variant.id),
    state: { productFrom: pathname + search + hash },
  }
  return <article className="product-card">
    <WishlistButton product={product} className="card-wishlist"/>
    <Link className="product-media" {...productLink} aria-label={t('View {name}', { name: name(product) })}><ProductImage product={product}/>
    {discount > 0 && <Badge>{t('{percent}% off', { percent: discount })}</Badge>}</Link>
    <div className="product-content"><p className="product-brand">{t(product.brand)}</p><Link className="product-name" {...productLink}>{name(product)}</Link>
    {packs.length > 1 && <select className="card-packs" aria-label={t('Pack for {name}', { name: name(product) })} value={variant.id} onChange={event => setSelected(event.target.value)}>
      {packs.map(pack => <option key={pack.id} value={pack.id}>{t(packLabel(pack))}</option>)}
    </select>}
    {packs.length === 1 && <p className="muted product-pack">{t(packLabel(variant))}</p>}
    <p className={'product-stock badge-' + stockStatusTone(status)}>{t(status)}</p>
    <div className="between product-bottom"><PackPrice variant={variant}/>
      <div className={'product-add-control' + (inBag ? ' stepper card-quantity' : '')}>
        {inBag && <span><strong>{quantityInBag}</strong><span className="sr-only"> {t('in your bag')}</span></span>}
        <button type="button" className={inBag ? undefined : 'btn add-btn'}
          aria-label={t(inBag ? 'Add one more {name} to cart' : 'Add {name} to cart', { name: productName })}
          disabled={remaining < addQuantity || !takingOrders} onClick={() => add(product.id, variant.id, addQuantity)}>
          <Plus size={16} aria-hidden="true"/>{!inBag && <span className="desktop-add-label">{t('Add')}</span>}
        </button>
      </div>
    </div></div>
  </article>
}
