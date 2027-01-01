import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useId, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Bean, Check, ChevronDown, Coffee, Cookie, Droplet, Milk, Minus, Package, Plus, Search, ShoppingBasket, SlidersHorizontal, SprayCan, Wheat } from 'lucide-react'
import { BackButton } from '../../components/common/BackButton'
import { Badge, Empty, PageHead, Pager } from '../../components/common/ui'
import { StoredImage } from '../../components/common/StoredImage'
import { PackPrice, ProductCard, ProductImage } from '../../components/storefront/ProductCard'
import { StoreHero } from '../../components/storefront/StoreHero'
import { useWishlist, WishlistButton } from '../../components/storefront/WishlistButton'
import { ProductReviews, RatingStars } from '../../components/storefront/ProductReviews'
import { useShopping } from '../../features/cart/useShopping'
import { useTenantSite } from '../../context/TenantSite'
import { useDb, useTakingOrders, useTenant } from '../../hooks/useApp'
import { availableVariants, customerStock, customWeightFloor, packLabel, packStockStatus, percentage, productImages, sellable, stockStatusTone, stockUsed, weightLabel, weightPack, weightPrice } from '../../services/commerce'
import { money } from '../../utils/format'
import { customerReturnPath, joinRoute } from '../../services/tenantUrls'
import type { Category, Product } from '../../types/domain'
import { MobilePromotion, useMobileLayout } from '../../components/common/MobileApp'

const categoryIcons = [Wheat, Droplet, Milk, Cookie, Bean, Coffee, Package, SprayCan]
const tones = ['cement', 'cream', 'oat', 'peach']
function useCatalog() {
  const db = useDb()
  const tenant = useTenant()
  const { customerBase: base } = useTenantSite()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && item.active && !item.archived).sort((a, b) => a.sort - b.sort)
  const products = db.products.filter(item => item.tenantId === tenant.id && sellable(db, item))
  const sold = db.salesCounts ?? {}
  const bestSelling = products.filter(item => sold[item.id]).sort((a, b) => sold[b.id] - sold[a.id])
  const recentlyAdded = [...products].reverse().sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  return { tenant, categories, products, bestSelling, recentlyAdded, base }
}
function CategoryCards({ categories, base, showAll = false }: { categories: Category[]; base: string; showAll?: boolean }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  return <div className={'category-grid' + (showAll ? ' category-grid-with-all' : '')}>
  {showAll && <Link className="category-card" to={joinRoute(base)}>
    <span className="category-icon cement"><ShoppingBasket size={27} strokeWidth={1.6} aria-hidden="true"/></span>
    <strong>{t("All")}</strong>
  </Link>}
  {categories.map((item, index) => {
    const Icon = categoryIcons[index % categoryIcons.length]
    return <Link className="category-card" key={item.id} to={base + '/category/' + item.id}><span className={'category-icon ' + tones[index % tones.length]}><StoredImage reference={item.image ?? ''} alt="" fallback={<Icon size={27} strokeWidth={1.6}/>}/></span><strong>{name(item)}</strong></Link>
  })}</div>
}
function Shelf({ title, href, products }: { title: string; href: string; products: Product[] }) {
  const t = useTranslation()
  if (!products.length) return null
  return <section className="shelf"><div className="between"><h2>{t(title)}</h2><Link to={href} className="text-link">{t("View all")}</Link></div><div className="product-grid">{products.map(item => <ProductCard key={item.id} product={item}/>)}</div></section>
}

export function Home() {
  const t = useTranslation()
  const { tenant, categories, products, bestSelling, recentlyAdded, base } = useCatalog()
  const mobile = useMobileLayout()
  const featured = products.filter(item => item.featured)
  const offers = products.filter(item => availableVariants(item).some(variant => percentage(variant) > 0))
  if (mobile) {
    const popular = [...new Map([...bestSelling, ...featured, ...products].map(product => [product.id, product])).values()].slice(0, 6)
    const artwork = tenant.banner || (popular[0] && productImages(popular[0])[0]) || categories.find(category => category.image)?.image
    return <div className="mobile-store-home">
      <h1 className="sr-only">{t('Fresh groceries')}</h1>
      <MobilePromotion to={base + '/products'} title={t('Fresh groceries')} detail={t('Shop groceries')}
        art={<StoredImage reference={artwork ?? ''} alt="" fallback={<ShoppingBasket size={40}/>}/>}/>
      {categories.length > 0 && <section className="shelf mobile-category-shelf">
        <div className="between"><h2>{t('Categories')}</h2><Link className="text-link" to={base + '/categories'}>{t('View all')}</Link></div>
        <CategoryCards categories={categories} base={base}/>
      </section>}
      <Shelf title={t(bestSelling.length ? 'Popular products' : featured.length ? 'Featured products' : 'All groceries')}
        href={base + '/products' + (bestSelling.length ? '?collection=best' : '')} products={popular}/>
      {!products.length && <Empty title={t('This store is getting stocked')} detail={t('Check back for new grocery products.')}/>}
      {products.length > 0 && <div className="mobile-category-links">
        {!!offers.length && <Link className="btn secondary" to={base + '/offers'}>{t('Offers')}</Link>}
        {!!featured.length && <Link className="btn secondary" to={base + '/products?featured=1'}>{t('Featured products')}</Link>}
        <Link className="btn secondary" to={base + '/products?collection=recent'}>{t('Recently added')}</Link>
      </div>}
    </div>
  }
  return <><StoreHero key={tenant.id} tenant={tenant} base={base} offers={offers} bestSelling={bestSelling}/>
    <section className="shelf"><div className="between"><h2>{t("Shop by category")}</h2><Link className="text-link" to={base + '/categories'}>{t("All categories")}</Link></div>
    {categories.length ? <CategoryCards categories={categories} base={base}/> : <Empty title={t("No categories yet")}/>}</section>
    <Shelf title={t("Featured products")} href={base + '/products?featured=1'} products={featured.slice(0, 5)}/>
    <Shelf title={t("Best-selling products")} href={base + '/products?collection=best'} products={bestSelling.slice(0, 5)}/>
    <Shelf title={t("Daily essentials")} href={base + '/products'} products={products.filter(item => !item.featured).slice(0, 5)}/>
    <Shelf title={t("Special offers")} href={base + '/offers'} products={[...offers].sort((a, b) => percentage(b.variants[0]) - percentage(a.variants[0])).slice(0, 5)}/>
    <Shelf title={t("Recently added")} href={base + '/products?collection=recent'} products={recentlyAdded.slice(0, 5)}/>
    {!products.length && <Empty title={t("This store is getting stocked")} detail={t("Check back for new grocery products.")}/>}
  </>
}

export function CategoryListing() {
  const t = useTranslation()
  const { categories, base } = useCatalog()
  return <><PageHead title={t("Shop by category")}/>
    <div className="mobile-category-links">
      <Link className="btn secondary" to={base + '/products'}>{t('All groceries')}</Link>
      <Link className="btn secondary" to={base + '/offers'}>{t('Offers')}</Link>
    </div>
    <CategoryCards categories={categories} base={base} showAll/>
    {!categories.length && <Empty title={t("No categories yet")}/>}</>
}

function matchesCategory(product: Product, category: string) {
  return !category || product.categoryId === category
}

export function Listing({ offers = false }: { offers?: boolean }) {
  const { categoryId } = useParams()
  return <ProductListing key={categoryId ?? (offers ? 'offers' : 'all')} categoryId={categoryId} offers={offers}/>
}

function FilterMenu({ label, value, options, change }: {
  label: string; value: string; options: [string, string][]; change: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const selected = options.find(([key]) => key === value) ?? options[0]
  const close = () => { setOpen(false); trigger.current?.focus() }
  return <div className="catalog-filter-select" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); close() }
  }}>
    <button type="button" ref={trigger} className="catalog-filter-trigger" aria-label={label}
      aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={id + '-value'} onClick={() => setOpen(!open)}>
      <span id={id + '-value'}>{selected[1]}</span><ChevronDown size={16} aria-hidden="true"/>
    </button>
    {open && <div id={id} className="catalog-filter-options" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={key === selected[0]}
        onClick={() => { change(key); close() }}>
        <span>{text}</span>{key === selected[0] && <Check size={16} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>
}

function ProductListing({ categoryId, offers }: { categoryId?: string; offers: boolean }) {
  const t = useTranslation()
  const { name, description, subcategory } = useCatalogText()
  const { products, categories, bestSelling, recentlyAdded, base } = useCatalog()
  const [params, setParams] = useSearchParams()
  const mobile = useMobileLayout()
  const [filtersOpen, setFiltersOpen] = useState(!categoryId && !mobile)
  const filtersId = useId()
  const brand = params.get('brand') ?? ''
  const stock = params.get('stock') ?? ''
  const sort = params.get('sort') ?? ''
  const minimum = params.get('min') ?? ''
  const maximum = params.get('max') ?? ''
  const discount = params.get('discount') ?? ''
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const query = params.get('q') ?? ''
  const category = categoryId ?? params.get('category') ?? ''
  const selected = categories.find(item => item.id === category)
  const featured = params.get('featured') === '1'
  const collection = params.get('collection')
  const catalog = collection === 'best' ? bestSelling : collection === 'recent' ? recentlyAdded : products
  const brands = [...new Set(catalog.filter(item => matchesCategory(item, category)).map(item => item.brand))].sort()
  const filterKeys = ['q', ...(categoryId ? [] : ['category']), 'brand', 'stock', 'sort', 'min', 'max', 'discount']
  const hasFilters = filterKeys.some(key => Boolean(params.get(key)))
  const invalidRange = minimum !== '' && maximum !== '' && Number(minimum) > Number(maximum)
  const onParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (key !== 'page') next.delete('page')
    if (key === 'category') next.delete('brand')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const clearFilters = () => {
    const next = new URLSearchParams(params)
    for (const key of [...filterKeys, 'page']) next.delete(key)
    setParams(next, { replace: true })
  }
  const scoped = catalog.filter(item => matchesCategory(item, category) && (!brand || item.brand === brand) &&
    (!featured || item.featured) && [item.name, name(item), item.brand, t(item.brand), item.description, description(item), item.subcategory, subcategory(categories.find(entry => entry.id === item.categoryId), item.subcategory)].join(' ').toLowerCase().includes(query.toLowerCase()))
  const rows = scoped.flatMap(item => {
    const qualifying = availableVariants(item).filter(variant => (!offers || percentage(variant) > 0) && (!discount || percentage(variant) >= Number(discount)) &&
      (!stock || (customerStock(variant) >= item.min) === (stock === 'stock')) &&
      (!minimum || variant.price >= Number(minimum)) && (!maximum || variant.price <= Number(maximum)))
    const variant = sort === 'high' ? [...qualifying].sort((a, b) => b.price - a.price)[0] :
      sort === 'low' ? [...qualifying].sort((a, b) => a.price - b.price)[0] : qualifying.find(pack => customerStock(pack) >= item.min) ?? qualifying[0]
    return variant ? [{ item, variant, qualifying }] : []
  })
  if (sort === 'low') rows.sort((a, b) => a.variant.price - b.variant.price)
  if (sort === 'high') rows.sort((a, b) => b.variant.price - a.variant.price)
  if (sort === 'name') rows.sort((a, b) => a.item.name.localeCompare(b.item.name))
  const size = 15
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)))
  if (categoryId && !selected) return <Empty title={t("Category unavailable")}><Link className="btn primary" to={base + '/categories'}>{t("Browse categories")}</Link></Empty>
  return <><PageHead title={offers ? t("Special offers") : (selected && name(selected)) ?? (query ? 'Search results' : featured ? 'Featured products' : collection === 'best' ? 'Best-selling products' : collection === 'recent' ? 'Recently added' : 'All groceries')} detail={t(rows.length === 1 ? '{count} product' : '{count} products', { count: rows.length })}/>
    <section className="panel listing-filters" aria-label={t("Product filters")}>
      <div className="between listing-filter-heading"><h2><SlidersHorizontal size={18} aria-hidden="true"/>{t("Product filters")}</h2>
        <div className="row">
          {hasFilters && <button type="button" className="link-btn" onClick={clearFilters}>{t("Clear filters")}</button>}
          <button type="button" className="btn secondary listing-filter-toggle" aria-label={t(filtersOpen ? "Hide filters" : "Show filters")}
            aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen(!filtersOpen)}>
            <ChevronDown size={18} aria-hidden="true"/>
          </button>
        </div>
      </div>
      <div id={filtersId} className="listing-filter-body" hidden={!filtersOpen}>
      <div className="listing-search-sort">
        <div className="listing-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label={t("Search products")} placeholder={t('Search products…')} value={query} onChange={event => onParam('q', event.target.value)}/></div>
        <div className="listing-sort"><span>{t("Sort by")}</span><FilterMenu label={t("Sort products")} value={sort} change={value => onParam('sort', value)}
          options={[[ '', t("Recommended") ], [ 'low', t("Price low to high") ], [ 'high', t("Price high to low") ], [ 'name', t("Name A–Z") ]]}/></div>
      </div>
      <div className="listing-filter-grid">
        {!categoryId && <div className="field"><span>{t("Category")}</span><FilterMenu label={t("Category")} value={category}
          change={value => onParam('category', value)} options={[[ '', t("All categories") ], ...categories.map((item): [string, string] => [item.id, name(item)])]}/></div>}
        <div className="field"><span>{t("Brand")}</span><FilterMenu label={t("Brand")} value={brand}
          change={value => onParam('brand', value)} options={[[ '', t("All brands") ], ...brands.map((item): [string, string] => [item, t(item)])]}/></div>
        <div className="field"><span>{t("Availability")}</span><FilterMenu label={t("Availability")} value={stock}
          change={value => onParam('stock', value)} options={[[ '', t("Any availability") ], [ 'stock', t("In stock") ], [ 'out', t("Out of stock") ]]}/></div>
        <fieldset className="listing-filter-group"><legend>{t("Price range")}</legend>
          <div className="listing-price-range">
            <input aria-label={t("Minimum price")} aria-invalid={invalidRange} type="number" min="0" placeholder={t('Min ₹')} value={minimum} onChange={event => onParam('min', event.target.value)}/>
            <input aria-label={t("Maximum price")} aria-invalid={invalidRange} type="number" min="0" placeholder={t('Max ₹')} value={maximum} onChange={event => onParam('max', event.target.value)}/>
          </div>
          {invalidRange && <p className="field-error" role="status">{t("Maximum price must be at least the minimum price.")}</p>}
        </fieldset>
      </div>
      <fieldset className="listing-filter-group listing-discounts"><legend>{t("Minimum discount")}</legend><div className="row">
        {['', '10', '20', '30'].map(value => <button key={value} type="button" aria-pressed={discount === value}
          onClick={() => onParam('discount', value)}>{t(value ? '{percent}% or more' : 'Any discount', { percent: value })}</button>)}
      </div></fieldset>
      </div>
    </section>
    {rows.length ? <div className="product-grid">{rows.slice((current - 1) * size, current * size).map(({ item, variant, qualifying }) => <ProductCard key={item.id + ':' + variant.id} product={item} variant={variant} packs={qualifying}/>)}</div> : <Empty title={t("No products found")} detail={t("Try another search or change your filters.")}/>}
    <Pager page={current} size={size} count={rows.length} setPage={next => onParam('page', next === 1 ? '' : String(next))}/>
  </>
}

export function Wishlist() {
  const t = useTranslation()
  const { products, base } = useCatalog()
  const saved = useWishlist()
  const items = products.filter(product => saved.includes(product.id) && availableVariants(product).length)
  return <><PageHead title={t('Wishlist')}/>
    {items.length ? <div className="product-grid">{items.map(product => <ProductCard key={product.id} product={product}/>)}</div> :
      <Empty title={t('Your wishlist is empty')}><Link className="btn primary" to={base + '/products'}>{t('Browse groceries')}</Link></Empty>}
  </>
}

export function ProductDetails() {
  const t = useTranslation()
  const { products, base } = useCatalog()
  const { productId } = useParams()
  const [params] = useSearchParams()
  const product = products.find(item => item.id === productId)
  if (!product) return <><BackButton to={base + '/products'}/><Empty title={t("Product unavailable")}><Link className="btn primary" to={base + '/products'}>{t("Browse groceries")}</Link></Empty></>
  return <ProductPanel key={product.id + (params.get('pack') ?? '')} product={product} pack={params.get('pack')} related={products.filter(item => item.id !== product.id && item.categoryId === product.categoryId).slice(0, 5)}/>
}
function ProductPanel({ product, related, pack }: { product: Product; related: Product[]; pack: string | null }) {
  const site = useTenantSite()
  const { state } = useLocation()
  const t = useTranslation()
  const { name, description } = useCatalogText()
  const tenant = useTenant()
  const takingOrders = useTakingOrders(tenant)
  const db = useDb()
  const reviews = db.reviews?.filter(item => item.tenantId === tenant.id && item.productId === product.id) ?? []
  const average = reviews.length ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length : 0
  const { base, cart, add } = useShopping()
  const variants = availableVariants(product)
  const images = productImages(product)
  const [image, setImage] = useState(0)
  const [id, setId] = useState(variants.find(item => item.id === pack)?.id ?? variants[0].id)
  const [quantity, setQuantity] = useState(product.min)
  const [grams, setGrams] = useState('')
  const loose = weightPack(product)
  const minimum = product.customWeightMinGrams ?? customWeightFloor
  const custom = loose && id === 'custom'
  const twoKilos = loose && id === 'two-kilos'
  const offerTwoKilos = loose && product.min <= 2 && product.max >= 2 &&
    !variants.some(item => (item.unit === 'Kg' && Number(item.size) === 2) || (item.unit === 'Gram' && Number(item.size) === 2000))
  const variant = (custom || twoKilos ? loose : variants.find(item => item.id === id)) ?? variants[0]
  const weight = custom ? Number(grams) : undefined
  const packQuantity = twoKilos ? 2 : quantity
  const maxWeight = Math.min(product.max * 1000, Math.round(customerStock(variant) * 1000))
  const max = Math.min(product.max, Math.floor(customerStock(variant)))
  const available = weight === undefined ? max >= (twoKilos ? 2 : product.min) : maxWeight >= minimum
  const status = available ? packStockStatus(variant, product.low, weight === undefined ? product.min : minimum / 1000) : 'Out of stock'
  const valid = weight === undefined ? Number.isInteger(packQuantity) && packQuantity >= product.min && packQuantity <= max :
    Number.isInteger(weight) && weight >= minimum && weight <= maxWeight
  const pricedWeight = twoKilos ? 2000 : weight
  const shownPrice = pricedWeight === undefined ? variant : { ...variant, price: weightPrice(variant.price, pricedWeight), mrp: weightPrice(variant.mrp, pricedWeight) }
  const cartLine = cart.find(line => line.productId === product.id && line.variantId === variant.id &&
    (line.weightGrams !== undefined) === !!custom)
  const buy = (destination: 'shop' | 'checkout') => add(product.id, variant.id, weight === undefined ? packQuantity : 1, destination, weight)
  const from = customerReturnPath(site, state?.productFrom)
  return <><Link className="btn secondary breadcrumb" to={from ?? base + '/products'} replace>
    <ArrowLeft size={16} aria-hidden="true"/>{t(from ? "Back" : "Back to all groceries")}
  </Link><section className="product-detail panel">
    <div><ProductImage product={product} reference={images[image] ?? images[0]} className="detail-media"/>
      {images.length > 1 && <div className="row gallery">{images.map((reference, index) => <button type="button" key={reference} aria-label={t('Show product image {number}', { number: index + 1 })} aria-pressed={image === index} className="btn secondary" onClick={() => setImage(index)}><StoredImage reference={reference} alt=""/></button>)}</div>}
    </div><div><p className="muted">{t(product.brand)}</p><div className="between"><h1>{name(product)}</h1><WishlistButton product={product}/></div>
      {reviews.length > 0 && <a className="text-link product-rating-link" href="#product-reviews">
        <RatingStars rating={Number(average.toFixed(1))}/>
        <span>{average.toFixed(1)} · {t(reviews.length === 1 ? '1 review' : '{count} reviews', { count: reviews.length })}</span>
      </a>}
      <p>{description(product)}</p>
      {!custom && <div className="row"><PackPrice variant={shownPrice}/>{percentage(shownPrice) > 0 && <Badge>{t('{percent}% off', { percent: percentage(shownPrice) })}</Badge>}</div>}
      {variants.length > 1 || loose ? <label className="field"><span>{t("Pack size")}</span><select value={id} onChange={event => { setId(event.target.value); setQuantity(product.min) }}>{variants.map(item => <option key={item.id} value={item.id}>{t(packLabel(item))}</option>)}
        {offerTwoKilos && <option value="two-kilos">{t("2 Kg")}</option>}{loose && <option value="custom">{t("Custom weight")}</option>}</select></label>
        : <p className="muted">{t(packLabel(variant))}</p>}
      {custom ? <><label className="field"><span>{t("Weight in grams")}</span><input type="number" min={minimum} max={maxWeight} step={1} value={grams} placeholder={String(minimum)}
        onChange={event => setGrams(event.target.value)} aria-invalid={grams !== '' && !valid} aria-describedby="weight-details"/></label>
        <p className="muted" id="weight-details">{t('Minimum {grams} g · {price} per Kg', { grams: minimum, price: money(variant.price) })}</p>
        <div className="row" aria-live="polite">{valid ? <><span>{t("Price for this weight")}</span><PackPrice variant={shownPrice}/></> : grams && available && t('Enter a whole weight from {min} to {max} g.', { min: minimum, max: maxWeight })}</div>
      </> : available && !twoKilos && <p className="muted">{t('{count} available', { count: Math.floor(customerStock(variant)) })}</p>}
      <p><Badge tone={stockStatusTone(status)}>{t(status)}</Badge></p>
      {available && !twoKilos && weight === undefined && <div className="detail-quantity">
        <button type="button" className="btn secondary detail-quantity-button" aria-label={t('Decrease quantity')} disabled={quantity <= product.min}
          onClick={() => setQuantity(Math.min(max, Math.max(product.min, Math.ceil(quantity) - 1)))}><Minus size={17} aria-hidden="true"/></button>
        <label className="field quantity-field"><span>{t("Quantity")}</span><input type="number" inputMode="numeric" min={product.min} max={max} value={quantity} onChange={event => setQuantity(event.target.valueAsNumber || product.min)}/></label>
        <button type="button" className="btn secondary detail-quantity-button" aria-label={t('Increase quantity')} disabled={quantity >= max}
          onClick={() => setQuantity(Math.max(product.min, Math.min(max, Math.floor(quantity) + 1)))}><Plus size={17} aria-hidden="true"/></button>
      </div>}
      <div className="row detail-actions"><button className="btn secondary" disabled={!takingOrders || !valid} onClick={() => buy('shop')}>{t("Add to cart")}</button>
      <button className="btn primary" disabled={!takingOrders || !valid} onClick={() => buy('checkout')}>{t("Buy now")}</button></div>
      {cartLine && <p className="muted" role="status">{cartLine.weightGrams === undefined
        ? t('{count} in your bag', { count: cartLine.quantity })
        : t('{weight} in your bag', { weight: t(weightLabel(cartLine.weightGrams)) })}</p>}
    </div></section><ProductReviews reviews={reviews} sample={db.sampleReviews?.[product.id]}/><Shelf title={t("Related products")} href={base + '/category/' + product.categoryId} products={related}/></>
}
