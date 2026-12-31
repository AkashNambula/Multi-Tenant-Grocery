import { useTenantSite } from '../../context/TenantSite'
import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { DataForm, ImagePicker, options } from '../../components/forms/Fields'
import { ProductImport } from '../../components/forms/ProductImport'
import { StoredImage } from '../../components/common/StoredImage'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { availableVariants, customWeightFloor, isKiloPack, packLabel, packStockStatus, percentage, productImages, validStock, weightPack } from '../../services/commerce'
import { groceryApi } from '../../services/groceryApi'
import { stockOverrides, units, type Product, type Variant } from '../../types/domain'
import { makeId, money, round } from '../../utils/format'
import { amount, required, whole } from '../../validations/forms'
import { variantSchema } from '../../validations/products'
import { hasShopAccess } from '../../constants/shopAccess'

const stockLabel = (product: Product) => availableVariants(product).every(item => packStockStatus(item, product.low, product.min) === 'Out of stock') ? 'Out of stock' :
  availableVariants(product).some(item => packStockStatus(item, product.low, product.min) !== 'In stock') ? 'Low stock' : 'In stock'

export function AdminProducts() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && !item.archived)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState<Product>()
  const [problem, setProblem] = useState('')
  const [status, setStatus] = useState('')
  const [importing, setImporting] = useState(false)
  const rows = db.products.filter(product => product.tenantId === tenant.id &&
    (status === 'archived' ? product.archived : !product.archived && (!status || product.active === (status === 'enabled'))) &&
    (!category || product.categoryId === category) &&
    (!filter || stockLabel(product) === filter) && [product.name, name(product), product.brand, t(product.brand), product.sku].join(' ').toLowerCase().includes(query.toLowerCase()))
  const size = 10
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)))
  return <><PageHead title={t("Products")} detail={t("Manage catalog items, pricing and variants.")}><div className="row">
    <button className="btn secondary" type="button" onClick={() => setImporting(true)}>Import products</button>
    <Link className="btn primary" to={shopBase + '/products/create'}>{t("Add product")}</Link>
  </div></PageHead>
    <section className="panel"><div className="toolbar"><input aria-label={t("Search products")} placeholder={t('Search name, product code or brand…')} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    <select aria-label={t("Category")} value={category} onChange={event => { setCategory(event.target.value); setPage(1) }}><option value="">{t("All categories")}</option>{categories.map(item => <option value={item.id} key={item.id}>{name(item)}</option>)}</select>
    <select aria-label={t("Stock status")} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}><option value="">{t("All stock statuses")}</option>{['In stock', 'Low stock', 'Out of stock'].map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
    <select aria-label={t("Product status")} value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">{t("Current products")}</option><option value="enabled">{t("Enabled")}</option><option value="disabled">{t("Disabled")}</option><option value="archived">{t("Archived")}</option></select></div>
    <Table mobileCards rows={rows.slice((current - 1) * size, current * size)} getKey={item => item.id} columns={[
      { title: 'Product', cell: item => <Link className="text-link" to={shopBase + '/products/' + item.id}>{name(item)}</Link> },
      { title: 'Product code', cell: item => item.sku }, { title: 'Price', cell: item => money(availableVariants(item)[0].price) },
      { title: 'Stock', cell: item => <Badge tone={stockLabel(item) === 'In stock' ? 'green' : 'amber'}>{stockLabel(item)}</Badge> },
      { title: 'Status', cell: item => {
        if (item.archived) return <Badge tone="gray">{t("Archived")}</Badge>
        const label = item.active ? 'Enabled' : 'Disabled'
        return <button className="link-btn" onClick={async () => { const error = await groceryApi.setProductActive(tenant.id, item.id, !item.active); toast(error || (item.active ? 'Product disabled' : 'Product enabled'), error ? 'error' : item.active ? 'destructive' : 'success') }}>{t(label)}</button>
      } },
      { title: 'Actions', cell: item => !item.archived && <div className="row"><Link className="text-link" to={shopBase + '/products/' + item.id + '/edit'}>{t("Edit")}</Link>
          <button className="link-btn danger-text" onClick={() => { setProblem(''); setConfirm(item) }}>{t("Archive")}</button></div> },
    ]}/><Pager page={current} size={size} count={rows.length} setPage={setPage}/></section>
    {importing && <ProductImport key={tenant.id} tenantId={tenant.id} close={() => setImporting(false)} imported={count => {
      toast(count === 1 ? 'Imported 1 product' : `Imported ${count} products`)
      setImporting(false)
      setQuery(''); setCategory(''); setFilter(''); setStatus(''); setPage(1)
    }}/>}
    {confirm && <Dialog title={t("Archive product?")} close={() => setConfirm(undefined)}><p>{t('{product} will be removed from the storefront.', { product: name(confirm) })}</p><Problem>{problem}</Problem><div className="row">
      <button className="btn secondary" onClick={() => setConfirm(undefined)}>{t("Cancel")}</button><button className="btn danger" onClick={async () => {
        const error = await groceryApi.archiveProduct(confirm)
        if (error) { setProblem(error); return }
        toast('Product archived', 'destructive'); setConfirm(undefined)
      }}>{t("Archive product")}</button></div></Dialog>}
  </>
}

const discountSchema = z.object({ value: amount.max(100, 'Enter a discount from 0 to 100%.') })

const productSchema = z.object({
  name: required, description: required, nameTe: z.string().trim(), descriptionTe: z.string().trim(), brand: required, sku: required, categoryId: required,
  min: whole.min(1), max: whole.min(1), low: whole, active: z.boolean(), featured: z.boolean(),
  customWeight: z.boolean(), minimumGrams: whole,
}).refine(item => item.max >= item.min, { path: ['max'], message: 'Maximum cannot be below the minimum.' })
  .refine(item => !item.customWeight || (item.minimumGrams >= customWeightFloor && item.minimumGrams <= item.max * 1000),
    { path: ['minimumGrams'], message: 'Enter at least 100 g and stay within the maximum purchase weight.' })

export function ProductEditor() {
  const t = useTranslation()
  const { productId } = useParams()
  const tenant = useTenant()
  const db = useDb()
  const product = db.products.find(item => item.tenantId === tenant.id && item.id === productId)
  if (productId && (!product || product.archived)) return <Empty title={t("Product unavailable")}/>
  return <ProductForm key={productId ?? 'new'} product={product}/>
}
function ProductForm({ product }: { product?: Product }) {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const navigate = useNavigate()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && !item.archived)
  const [original] = useState(product)
  const [images, setImages] = useState(product ? productImages(product) : [])
  const [variants, setVariants] = useState<Variant[]>(product ? availableVariants(product) : [])
  const [editing, setEditing] = useState<Variant | 'new'>()
  const [discountPack, setDiscountPack] = useState<Variant>()
  const [discountInput, setDiscountInput] = useState('')
  const discount = discountSchema.safeParse({ value: discountInput.trim() ? Number(discountInput) : NaN })
  const discountedPrice = discountPack && discount.success
    ? round(discountPack.mrp * (1 - discount.data.value / 100))
    : undefined
  const updatePack = (id: string, changes: Partial<Variant>) => {
    setVariants(current => current.map(item => item.id === id ? { ...item, ...changes } : item))
  }
  return <><PageHead title={product ? t("Edit product") : t("Add product")}/>
    {!categories.length ? <Empty title={t("A category is required")} detail={hasShopAccess(tenant, 'categories') ? undefined : t("Ask your store administrator to create a category.")}>{hasShopAccess(tenant, 'categories') && <Link className="btn primary" to={shopBase + '/categories'}>{t("Manage categories")}</Link>}</Empty> :
      <section className="panel editor-panel"><DataForm schema={productSchema} initial={{ nameTe: product?.nameTe ?? '', descriptionTe: product?.descriptionTe ?? '', customWeight: !!product?.customWeightMinGrams, minimumGrams: product?.customWeightMinGrams ?? customWeightFloor, ...(product ? { name: product.name, description: product.description, brand: product.brand, sku: product.sku, categoryId: product.categoryId, min: product.min, max: product.max, low: product.low, active: product.active, featured: product.featured } : {
        name: '', description: '', brand: '', sku: '', categoryId: categories[0].id, min: 1, max: 10, low: 5, active: true, featured: false,
      }) }} fields={[
        { name: 'name', label: 'Product name' }, { name: 'nameTe', label: 'Product name in Telugu' }, { name: 'brand', label: 'Brand' }, { name: 'sku', label: 'Product code', hint: 'A unique code your shop uses to identify this product.' },
        { name: 'categoryId', label: 'Category', type: 'select', options: [{ value: '', label: 'Choose a category' }, ...categories.map(item => ({ value: item.id, label: name(item) }))] },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        { name: 'descriptionTe', label: 'Description in Telugu', type: 'textarea', wide: true },
        { name: 'min', label: 'Minimum quantity', type: 'number' }, { name: 'max', label: 'Maximum quantity', type: 'number' },
        { name: 'low', label: 'Low-stock threshold', type: 'number' }, { name: 'active', label: 'Enabled', type: 'checkbox' },
        { name: 'featured', label: 'Featured', type: 'checkbox' },
        { name: 'customWeight', label: 'Allow custom weight', type: 'checkbox' }, { name: 'minimumGrams', label: 'Minimum custom weight (grams)', type: 'number' },
      ]} label={product ? t("Save product") : t("Create product")} submit={async ({ customWeight, minimumGrams, ...values }) => {
        if (!variants.length) return 'Add at least one pack variant with its price and stock.'
        if (variants.some(item => !validStock(item, item.stock))) return 'Use whole packs, or up to three decimal places for a 1 Kg pack.'
        const subcategory = product && product.categoryId === values.categoryId ? product.subcategory : ''
        const item = { ...values, subcategory, customWeightMinGrams: customWeight ? minimumGrams : null, id: product?.id ?? makeId(), tenantId: tenant.id, variants, images, image: images[0] ?? '' }
        if (customWeight && !weightPack(item)) return 'Add a 1 Kg variant to set the price and stock for custom weights.'
        const error = await groceryApi.saveProduct(item, original)
        if (error) return error
        toast(product ? 'Product updated' : 'Product created'); navigate(shopBase + '/products/' + item.id)
      }}><p className="wide muted">{t('Custom weights use the 1 Kg variant’s price and stock. The minimum is 100 g or higher.')}</p>
      <ImagePicker target={{ tenantId: tenant.id, purpose: 'product' }} label={t("Product images")} values={images} change={setImages} multiple/><section className="wide variant-panel">
        <div className="between"><h2>{t("Pack variants")}</h2><button className="btn secondary" type="button" onClick={() => setEditing('new')}>{t("Add variant")}</button></div>
        {variants.length > 0 && <p className="muted">{t("Enter stock for each pack. Choose Automatic to use the low-stock threshold. Zero stock always shows as Out of stock.")}</p>}
        {variants.length ? <Table mobileCards rows={variants} getKey={item => item.id} columns={[
          { title: 'Pack', cell: item => t(packLabel(item)) }, { title: 'MRP', cell: item => money(item.mrp) }, { title: 'Price', cell: item => money(item.price) },
          { title: 'Discount', cell: item => percentage(item) + '%' },
          { title: 'Stock', cell: item => <input type="number" min="0" step={isKiloPack(item) ? 0.001 : 1} style={{ width: '6rem' }}
            aria-label={t('Stock for {pack}', { pack: t(packLabel(item)) })}
            aria-invalid={!validStock(item, item.stock)}
            value={Number.isNaN(item.stock) ? '' : item.stock}
            onChange={event => updatePack(item.id, { stock: event.currentTarget.valueAsNumber })}/> },
          { title: 'Stock status', cell: item => <select aria-label={t('Stock status for {pack}', { pack: t(packLabel(item)) })}
            disabled={item.stock === 0} value={item.stock === 0 ? 'Out of stock' : item.stockOverride ?? ''}
            onChange={event => updatePack(item.id, { stockOverride: stockOverrides.find(status => status === event.target.value) })}>
            <option value="">{t("Automatic")}</option>
            {stockOverrides.map(status => <option key={status} value={status}>{t(status)}</option>)}
          </select> },
          { title: 'Actions', cell: item => <div className="row"><button type="button" className="link-btn" onClick={() => setEditing(item)}>{t("Edit")}</button><button type="button" className="link-btn" onClick={() => { setDiscountInput(''); setDiscountPack(item) }}>{t("Set discount")}</button><button type="button" className="link-btn danger-text" onClick={() => setVariants(variants.filter(variant => item.id !== variant.id))}>{t("Remove")}</button></div> },
        ]}/> : <p className="muted">{t("Add pricing and stock for at least one pack.")}</p>}
      </section></DataForm></section>}
      {discountPack && <Dialog title={t('Set discount · {name}', { name: t(packLabel(discountPack)) })} close={() => setDiscountPack(undefined)}>
        <p>{t("MRP")} {money(discountPack.mrp)} · {t('Current selling price: {price}', { price: money(discountPack.price) })}</p>
        <DataForm schema={discountSchema} initial={{ value: '' }}
          fields={[{ name: 'value', label: 'Discount (%)', type: 'number', wide: true, hint: 'Enter 0 to remove the discount.' }]}
          label={t("Apply discount")} onFieldChange={(_, value) => setDiscountInput(value)} submit={() => {
            if (discountedPrice === undefined) return 'Enter a discount from 0 to 100%.'
            updatePack(discountPack.id, { price: discountedPrice })
            setDiscountPack(undefined)
          }}><p className="wide" aria-live="polite">{t('New selling price: {price}', { price: discountedPrice === undefined ? '—' : money(discountedPrice) })}</p></DataForm>
      </Dialog>}
      {editing && <Dialog title={editing === 'new' ? t("Add variant") : t("Edit variant")} close={() => setEditing(undefined)}><DataForm schema={variantSchema} initial={editing === 'new' ? { size: '', unit: 'Kg', mrp: 0, price: 0, stock: 0 } : editing}
        fields={[{ name: 'size', label: 'Package size' }, { name: 'unit', label: 'Measurement unit', type: 'select', options: options(units) },
          { name: 'mrp', label: 'MRP (₹)', type: 'number' }, { name: 'price', label: 'Selling price (₹)', type: 'number' }, { name: 'stock', label: 'Available stock', type: 'number' }]}
        label={t("Save variant")} submit={values => {
          if (variants.some(item => (editing === 'new' || item.id !== editing.id) && packLabel(item).toLowerCase() === packLabel(values).toLowerCase())) return 'That pack already exists.'
          const next = { ...values, id: editing === 'new' ? makeId() : editing.id }
          if (editing === 'new') setVariants(current => [...current, next])
          else updatePack(next.id, next)
          setEditing(undefined)
        }}/></Dialog>}
  </>
}
export function ProductView() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name, description } = useCatalogText()
  const { productId } = useParams()
  const tenant = useTenant()
  const db = useDb()
  const product = db.products.find(item => item.tenantId === tenant.id && item.id === productId)
  if (!product) return <Empty title={t("Product unavailable")}/>
  const category = db.categories.find(item => item.id === product.categoryId)
  return <><PageHead title={name(product)} detail={t(product.brand) + ' · ' + product.sku}>{!product.archived && <Link className="btn primary" to={shopBase + '/products/' + product.id + '/edit'}>{t("Edit product")}</Link>}</PageHead>
    <section className="panel"><div className="row">{productImages(product).map(image => <StoredImage key={image} className="detail-image" reference={image} alt={product.name}/>)}</div><p>{description(product)}</p>
      <p>{category && name(category)}</p>
      <p>{t('Purchase quantity {min}–{max} · Low-stock threshold {low}', { min: product.min, max: product.max, low: product.low })}</p><Badge>{product.archived ? t("Archived") : product.active ? t("Enabled") : t("Disabled")}</Badge>
      <Table mobileCards rows={availableVariants(product)} getKey={item => item.id} columns={[
        { title: 'Pack', cell: item => t(packLabel(item)) }, { title: 'MRP', cell: item => money(item.mrp) }, { title: 'Price', cell: item => money(item.price) },
        { title: 'Discount', cell: item => percentage(item) + '%' }, { title: 'Stock', cell: item => item.stock },
      ]}/>
    </section></>
}
