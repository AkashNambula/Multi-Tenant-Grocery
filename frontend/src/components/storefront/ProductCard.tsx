import { useCatalogText, useTranslation } from '../common/Language'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Package, Plus } from 'lucide-react'
import { Badge, Dialog, Problem } from '../common/ui'
import { StoredImage } from '../common/StoredImage'
import { useShopping } from '../../features/cart/useShopping'
import { WishlistButton } from './WishlistButton'
import { useTenant } from '../../hooks/useApp'
import { adjustStock, availableVariants, packLabel, percentage, productImages, stockUsed } from '../../services/commerce'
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
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const { base, cart, add } = useShopping()
  const [selected, setSelected] = useState('')
  const [choosingQuantity, setChoosingQuantity] = useState(false)
  const variant = packs.find(item => item.id === selected) ?? shownVariant ?? packs.find(item => item.stock >= product.min) ?? packs[0]
  if (!variant) return null
  const discount = percentage(variant)
  const lines = cart.filter(line => line.productId === product.id && line.variantId === variant.id)
  const quantityInBag = lines.find(line => line.weightGrams === undefined)?.quantity ?? 0
  const used = lines.reduce((sum, line) => sum + stockUsed(line), 0)
  const remaining = Math.max(0, Math.floor(adjustStock(Math.min(variant.stock, product.max), -used)))
  const productName = name(product)
  return <article className="product-card">
    <WishlistButton product={product} className="card-wishlist"/>
    <Link className="product-media" to={base + '/product/' + product.id + '?pack=' + encodeURIComponent(variant.id)} aria-label={t('View {name}', { name: name(product) })}><ProductImage product={product}/>
    {discount > 0 && <Badge>{t('{percent}% off', { percent: discount })}</Badge>}</Link>
    <div className="product-content"><p className="product-brand">{t(product.brand)}</p><Link className="product-name" to={base + '/product/' + product.id + '?pack=' + encodeURIComponent(variant.id)}>{name(product)}</Link>
    {packs.length > 1 && <select className="card-packs" aria-label={t('Pack for {name}', { name: name(product) })} value={variant.id} onChange={event => setSelected(event.target.value)}>
      {packs.map(pack => <option key={pack.id} value={pack.id}>{t(packLabel(pack))}</option>)}
    </select>}
    <p className="muted product-pack">{packs.length === 1 && t(packLabel(variant)) + ' · '}{variant.stock >= product.min ? t("In stock") : t("Out of stock")}</p>
    <div className="between product-bottom"><PackPrice variant={variant}/>
      {quantityInBag > 0 ? <div className="stepper card-quantity">
        <span><strong>{quantityInBag}</strong><span className="sr-only"> {t('in your bag')}</span></span>
        <button type="button" aria-label={t('Add one more {name} to cart', { name: productName })} disabled={remaining < 1 || !tenant.available}
          onClick={() => add(product.id, variant.id, 1)}><Plus size={16} aria-hidden="true"/></button>
      </div> : <button type="button" className="btn add-btn" aria-haspopup="dialog" aria-label={t('Add {name} to cart', { name: productName })}
        disabled={remaining < product.min || !tenant.available} onClick={() => setChoosingQuantity(true)}><Plus size={15}/> {t("Add")}</button>}
    </div></div>
    {choosingQuantity && <QuantityPicker productName={productName} variant={variant} minimum={product.min} remaining={remaining} available={tenant.available}
      close={() => setChoosingQuantity(false)} add={quantity => add(product.id, variant.id, quantity)}/>}
  </article>
}

function QuantityPicker({ productName, variant, minimum, remaining, available, close, add }: {
  productName: string; variant: Variant; minimum: number; remaining: number; available: boolean
  close: () => void; add: (quantity: number) => string | undefined
}) {
  const t = useTranslation()
  const [quantity, setQuantity] = useState(String(minimum))
  const [error, setError] = useState('')
  return <Dialog title={t('Add {name} to your bag', { name: productName })} close={close}>
    <p className="muted">{t(packLabel(variant))} · {money(variant.price)}</p>
    <p>{t('{count} in stock', { count: Math.floor(variant.stock) })}</p>
    {remaining < Math.floor(variant.stock) && <p className="muted">{t('You can add up to {count} more.', { count: remaining })}</p>}
    <form className="quantity-picker" onSubmit={event => {
      event.preventDefault()
      const problem = add(Number(quantity))
      if (problem) setError(problem)
      else close()
    }}>
      <label className="field"><span>{t('Quantity')}</span><input type="number" min={minimum} max={remaining} step={1} required
        value={quantity} onChange={event => { setQuantity(event.target.value); setError('') }}/></label>
      <button type="submit" className="btn primary" disabled={!available || remaining < minimum}>{t('Add to cart')}</button>
      <Problem>{error}</Problem>
    </form>
  </Dialog>
}
