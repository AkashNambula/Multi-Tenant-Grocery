import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Bean, Coffee, Cookie, Droplet, Milk, Package, SprayCan, Wheat } from 'lucide-react'
import { Badge, Empty, PageHead, Pager } from '../../components/common/ui'
import { StoredImage } from '../../components/common/StoredImage'
import { PackPrice, ProductCard, ProductImage } from '../../components/storefront/ProductCard'
import { StoreHero } from '../../components/storefront/StoreHero'
import { useWishlist, WishlistButton } from '../../components/storefront/WishlistButton'
import { ProductReviews, RatingStars } from '../../components/storefront/ProductReviews'
import { useShopping } from '../../features/cart/useShopping'
import { useTenantSite } from '../../context/TenantSite'
import { useDb, useTenant } from '../../hooks/useApp'
import { getDemoReview } from '../../mocks/seed'
import { availableVariants, customerStock, customWeightFloor, packLabel, packStockStatus, percentage, productImages, sellable, stockStatusTone, stockUsed, weightPack, weightPrice } from '../../services/commerce'
import { money } from '../../utils/format'
import type { Category, Product } from '../../types/domain'

const categoryIcons = [Wheat, Droplet, Milk, Cookie, Bean, Coffee, Package, SprayCan]
const tones = ['cement', 'cream', 'oat', 'peach']
function useCatalog() {
  const db = useDb()
  const tenant = useTenant()
  const { customerBase: base } = useTenantSite()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && item.active && !item.archived).sort((a, b) => a.sort - b.sort)
  const products = db.products.filter(item => item.tenantId === tenant.id && sellable(db, item))
  const sold = new Map<string, number>()
  for (const order of db.orders) {
    if (order.tenantId !== tenant.id || order.status !== 'Delivered') continue
    for (const item of order.items) sold.set(item.productId, (sold.get(item.productId) ?? 0) + stockUsed(item))
  }
  const bestSelling = products.filter(item => sold.has(item.id)).sort((a, b) => sold.get(b.id)! - sold.get(a.id)!)
  const recentlyAdded = [...products].reverse().sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  return { tenant, categories, products, bestSelling, recentlyAdded, base }
}
function CategoryCards({ categories, base }: { categories: Category[]; base: string }) {
  const { name } = useCatalogText()
  return <div className="category-grid">{categories.map((item, index) => {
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
  const offers = products.filter(item => availableVariants(item).some(variant => percentage(variant) > 0))
  return <><StoreHero key={tenant.id} tenant={tenant} base={base} offers={offers} bestSelling={bestSelling}/>
    <section className="shelf"><div className="between"><h2>{t("Shop by category")}</h2><Link className="text-link" to={base + '/categories'}>{t("All categories")}</Link></div>
    {categories.length ? <CategoryCards categories={categories} base={base}/> : <Empty title={t("No categories yet")}/>}</section>
    <Shelf title={t("Featured products")} href={base + '/products?featured=1'} products={products.filter(item => item.featured).slice(0, 5)}/>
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
  return <><PageHead title={t("Shop by category")}/>{categories.length ? <CategoryCards categories={categories} base={base}/> : <Empty title={t("No categories yet")}/>}</>
}

function matchesCategory(product: Product, category: string) {
  return !category || product.categoryId === category
}

export function Listing({ offers = false }: { offers?: boolean }) {
  const { categoryId } = useParams()
  return <ProductListing key={categoryId ?? (offers ? 'offers' : 'all')} categoryId={categoryId} offers={offers}/>
}

function ProductListing({ categoryId, offers }: { categoryId?: string; offers: boolean }) {
  const t = useTranslation()
  const { name, description, subcategory } = useCatalogText()
  const { products, categories, bestSelling, recentlyAdded, base } = useCatalog()
  const [params, setParams] = useSearchParams()
  const [brand, setBrand] = useState('')
  const [stock, setStock] = useState('')
  const [sort, setSort] = useState('')
  const [minimum, setMinimum] = useState('')
  const [maximum, setMaximum] = useState('')
  const [discount, setDiscount] = useState('')
  const [page, setPage] = useState(1)
  const query = params.get('q') ?? ''
  const category = categoryId ?? params.get('category') ?? ''
  const selected = categories.find(item => item.id === category)
  const featured = params.get('featured') === '1'
  const collection = params.get('collection')
  const catalog = collection === 'best' ? bestSelling : collection === 'recent' ? recentlyAdded : products
  const brands = [...new Set(catalog.filter(item => matchesCategory(item, category)).map(item => item.brand))].sort()
  const onParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true }); setPage(1)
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
    <section className="panel listing-filters" aria-label={t("Product filters")}><div className="toolbar">
      <input aria-label={t("Search products")} placeholder={t('Search products…')} value={query} onChange={event => onParam('q', event.target.value)}/>
      {!categoryId && <select aria-label={t("Category")} value={category} onChange={event => { setBrand(''); onParam('category', event.target.value) }}><option value="">{t("All categories")}</option>{categories.map(item => <option value={item.id} key={item.id}>{name(item)}</option>)}</select>}
      <select aria-label={t("Brand")} value={brand} onChange={event => { setBrand(event.target.value); setPage(1) }}><option value="">{t("All brands")}</option>{brands.map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
      <select aria-label={t("Availability")} value={stock} onChange={event => { setStock(event.target.value); setPage(1) }}><option value="">{t("Any availability")}</option><option value="stock">{t("In stock")}</option><option value="out">{t("Out of stock")}</option></select>
      <select aria-label={t("Minimum discount")} value={discount} onChange={event => { setDiscount(event.target.value); setPage(1) }}><option value="">{t("Any discount")}</option><option value="10">{t("10% or more")}</option><option value="20">{t("20% or more")}</option><option value="30">{t("30% or more")}</option></select>
      <select aria-label={t("Sort products")} value={sort} onChange={event => { setSort(event.target.value); setPage(1) }}><option value="">{t("Recommended")}</option><option value="low">{t("Price low to high")}</option><option value="high">{t("Price high to low")}</option><option value="name">{t('Name A–Z')}</option></select>
      <input className="price-filter" aria-label={t("Minimum price")} type="number" min="0" placeholder={t('Min ₹')} value={minimum} onChange={event => { setMinimum(event.target.value); setPage(1) }}/>
      <input className="price-filter" aria-label={t("Maximum price")} type="number" min="0" placeholder={t('Max ₹')} value={maximum} onChange={event => { setMaximum(event.target.value); setPage(1) }}/>
    </div></section>
    {rows.length ? <div className="product-grid">{rows.slice((current - 1) * size, current * size).map(({ item, variant, qualifying }) => <ProductCard key={item.id + ':' + variant.id} product={item} variant={variant} packs={qualifying}/>)}</div> : <Empty title={t("No products found")} detail={t("Try another search or change your filters.")}/>}
    <Pager page={current} size={size} count={rows.length} setPage={setPage}/>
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
  if (!product) return <Empty title={t("Product unavailable")}><Link className="btn primary" to={base + '/products'}>{t("Browse groceries")}</Link></Empty>
  return <ProductPanel key={product.id + (params.get('pack') ?? '')} product={product} pack={params.get('pack')} related={products.filter(item => item.id !== product.id && item.categoryId === product.categoryId).slice(0, 5)}/>
}
function ProductPanel({ product, related, pack }: { product: Product; related: Product[]; pack: string | null }) {
  const t = useTranslation()
  const { name, description } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const reviews = db.reviews?.filter(item => item.tenantId === tenant.id && item.productId === product.id) ?? []
  const average = reviews.length ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length : 0
  const { base, add } = useShopping()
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
  const status = available ? packStockStatus(variant, product.low) : 'Out of stock'
  const valid = weight === undefined ? Number.isInteger(packQuantity) && packQuantity >= product.min && packQuantity <= max :
    Number.isInteger(weight) && weight >= minimum && weight <= maxWeight
  const pricedWeight = twoKilos ? 2000 : weight
  const shownPrice = pricedWeight === undefined ? variant : { ...variant, price: weightPrice(variant.price, pricedWeight), mrp: weightPrice(variant.mrp, pricedWeight) }
  const buy = (destination: 'shop' | 'checkout') => add(product.id, variant.id, weight === undefined ? packQuantity : 1, destination, weight)
  return <><Link className="text-link breadcrumb" to={base + '/products'}>{t("All groceries")}</Link><section className="product-detail panel">
    <div><ProductImage product={product} reference={images[image] ?? images[0]} className="detail-media"/>
      {images.length > 1 && <div className="row gallery">{images.map((reference, index) => <button type="button" key={reference} aria-label={t('Show product image {number}', { number: index + 1 })} aria-pressed={image === index} className="btn secondary" onClick={() => setImage(index)}><StoredImage reference={reference} alt=""/></button>)}</div>}
    </div><div><p className="muted">{t(product.brand)}</p><div className="between"><h1>{name(product)}</h1><WishlistButton product={product}/></div>
      {reviews.length > 0 && <a className="text-link product-rating-link" href="#product-reviews">
        <RatingStars rating={Number(average.toFixed(1))}/>
        <span>{average.toFixed(1)} · {t(reviews.length === 1 ? '1 review' : '{count} reviews', { count: reviews.length })}</span>
      </a>}
      <p>{description(product)}</p>
      {!custom && <div className="row"><PackPrice variant={shownPrice}/>{percentage(shownPrice) > 0 && <Badge>{t('{percent}% off', { percent: percentage(shownPrice) })}</Badge>}</div>}
      <label className="field"><span>{t("Pack size")}</span><select value={id} onChange={event => { setId(event.target.value); setQuantity(product.min) }}>{variants.map(item => <option key={item.id} value={item.id}>{t(packLabel(item))}</option>)}
        {offerTwoKilos && <option value="two-kilos">{t("2 Kg")}</option>}{loose && <option value="custom">{t("Custom weight")}</option>}</select></label>
      {custom ? <><label className="field"><span>{t("Weight in grams")}</span><input type="number" min={minimum} max={maxWeight} step={1} value={grams} placeholder={String(minimum)}
        onChange={event => setGrams(event.target.value)} aria-invalid={grams !== '' && !valid} aria-describedby="weight-details"/></label>
        <p className="muted" id="weight-details">{t('Minimum {grams} g · {price} per Kg', { grams: minimum, price: money(variant.price) })}</p>
        <div className="row" aria-live="polite">{valid ? <><span>{t("Price for this weight")}</span><PackPrice variant={shownPrice}/></> : grams && available && t('Enter a whole weight from {min} to {max} g.', { min: minimum, max: maxWeight })}</div>
      </> : available && !twoKilos && <p className="muted">{t('{count} available', { count: Math.floor(customerStock(variant)) })}</p>}
      <p><Badge tone={stockStatusTone(status)}>{t(status)}</Badge></p>
      {available && !twoKilos && weight === undefined && <label className="field quantity-field"><span>{t("Quantity")}</span><input type="number" min={product.min} max={max} value={quantity} onChange={event => setQuantity(event.target.valueAsNumber || product.min)}/></label>}
      <div className="row"><button className="btn secondary" disabled={!tenant.available || !valid} onClick={() => buy('shop')}>{t("Add to cart")}</button>
      <button className="btn primary" disabled={!tenant.available || !valid} onClick={() => buy('checkout')}>{t("Buy now")}</button></div>
    </div></section><ProductReviews reviews={reviews} sample={getDemoReview(product)}/><Shelf title={t("Related products")} href={base + '/category/' + product.categoryId} products={related}/></>
}
