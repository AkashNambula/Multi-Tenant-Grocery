import { useCatalogText, useTranslation } from '../common/Language'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, ShoppingBasket } from 'lucide-react'
import { availableVariants, packLabel, percentage } from '../../services/commerce'
import type { Product, Tenant, Variant } from '../../types/domain'
import { StoredImage } from '../common/StoredImage'
import { PackPrice, ProductImage } from './ProductCard'

type Promotion = { product: Product; variant: Variant; kind: 'offer' | 'best' }

function getPromotions(offers: Product[], bestSelling: Product[]) {
  const deals = offers.flatMap(product => {
    const variant = availableVariants(product)
      .filter(pack => pack.stock >= product.min && percentage(pack) > 0)
      .sort((a, b) => percentage(b) - percentage(a))[0]
    return variant ? [{ product, variant, kind: 'offer' as const }] : []
  }).sort((a, b) => percentage(b.variant) - percentage(a.variant))

  const popular = bestSelling.flatMap(product => {
    const variant = availableVariants(product).find(pack => pack.stock >= product.min)
    return variant ? [{ product, variant, kind: 'best' as const }] : []
  })

  const promotions: Promotion[] = []
  const topDeal = deals[0]
  const topSeller = popular.find(item => item.product.id !== topDeal?.product.id)
  for (const candidate of [topDeal, topSeller, ...deals.slice(1), ...popular]) {
    if (!candidate || promotions.some(item => item.product.id === candidate.product.id)) continue
    promotions.push(candidate)
    if (promotions.length === 3) break
  }
  return promotions
}

export function StoreHero({ tenant, base, offers, bestSelling }: {
  tenant: Tenant; base: string; offers: Product[]; bestSelling: Product[]
}) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const promotions = getPromotions(offers, bestSelling)
  const labels = [t('Shop groceries'), ...promotions.map(({ product }) => name(product))]
  const count = labels.length
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const current = index < count ? index : 0
  const rotating = count > 1 && !paused && !hovered && !focused
  const move = (step: number) => setIndex((current + step + count) % count)

  useEffect(() => {
    if (!rotating) return
    const timer = window.setTimeout(() => setIndex((current + 1) % count), 4500)
    return () => window.clearTimeout(timer)
  }, [count, current, rotating])

  return <section className="hero-carousel" aria-label={t("Store highlights")} aria-roledescription={count > 1 ? 'carousel' : undefined}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <div className="hero-slides" aria-live={rotating ? 'off' : 'polite'}
      onFocus={() => setFocused(true)} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}>
      <div className="hero hero-slide" inert={current !== 0}>
        <div className="hero-copy">
          <p className="hero-label">{t("Your neighbourhood grocery")}</p>
          <h1>{t("Everyday groceries,")}<br/>{t("close to home.")}</h1>
          <p>{t('Stock up on kitchen staples, snacks and daily essentials from {store}.', { store: name(tenant) })}</p>
          <Link className="btn primary" to={base + '/products'}>{t("Shop groceries")}</Link>
        </div>
        <div className={'hero-media' + (tenant.banner ? ' hero-media-banner' : '') + (tenant.logo ? ' hero-media-branded' : '')}>
          {tenant.banner && <StoredImage reference={tenant.banner} className="hero-banner" alt={t('{store} banner', { store: name(tenant) })}/>}
          <StoredImage reference={tenant.logo} className="hero-logo" alt={t('{store} logo', { store: name(tenant) })}
            fallback={!tenant.banner && <span className="hero-basket" aria-hidden="true"><ShoppingBasket strokeWidth={1.1}/></span>}/>
        </div>
      </div>
      {promotions.map(({ product, variant, kind }, position) => {
        const discount = percentage(variant)
        return <Link key={product.id} className={'hero hero-slide hero-promotion hero-' + kind}
          inert={current !== position + 1}
          to={base + '/product/' + product.id + '?pack=' + encodeURIComponent(variant.id)}>
          <div className="hero-copy">
            <p className="hero-label">{kind === 'offer' ? t("Special offer") : t("Best seller")}</p>
            <h1>{name(product)}</h1>
            <div className="row hero-pricing">
              <span>{t(packLabel(variant))}</span>
              <PackPrice variant={variant}/>
              {discount > 0 && <span className="badge hero-discount">{t('{percent}% off', { percent: discount })}</span>}
            </div>
            <span className="btn primary">{t("View product")} <ArrowRight size={17} aria-hidden="true"/></span>
          </div>
          <div className="hero-product-art" aria-hidden="true"><ProductImage product={product}/></div>
        </Link>
      })}
    </div>
    {count > 1 && <div className="hero-controls">
      <button type="button" className="icon-btn" aria-label={t("Previous highlight")} onClick={() => move(-1)}><ChevronLeft size={19}/></button>
      {labels.map((label, position) => <button type="button" className="hero-dot" key={position}
        aria-label={t('Show highlight {number}: {name}', { number: position + 1, name: label })} aria-current={current === position ? 'true' : undefined}
        onClick={() => setIndex(position)}/>)}
      <button type="button" className="icon-btn" aria-label={t("Next highlight")} onClick={() => move(1)}><ChevronRight size={19}/></button>
      <button type="button" className="icon-btn hero-pause" aria-label={paused ? t("Play highlights") : t("Pause highlights")}
        onClick={() => setPaused(value => !value)}>{paused ? <Play size={16}/> : <Pause size={16}/>}</button>
    </div>}
  </section>
}
