import { useTenantSite } from '../../context/TenantSite'
import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { DataForm, ImagePicker, options } from '../../components/forms/Fields'
import { StoredImage } from '../../components/common/StoredImage'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { availableVariants, customWeightFloor, packLabel, percentage, productImages, validStock, weightPack } from '../../services/commerce'
import { mockApi } from '../../services/mockApi'
import { units, type Product, type Variant } from '../../types/domain'
import { makeId, money } from '../../utils/format'
import { amount, required, whole } from '../../validations/forms'
import { hasShopAccess } from '../../constants/shopAccess'

const stockLabel = (product: Product) => availableVariants(product).every(item => item.stock === 0) ? 'Out of stock' :
  availableVariants(product).some(item => item.stock <= product.low) ? 'Low stock' : 'In stock'

export function AdminProducts({ offers = false }: { offers?: boolean }) {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const canManageProducts = hasShopAccess(tenant, 'products')
  const db = useDb()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && !item.archived)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState<Product>()
  const [problem, setProblem] = useState('')
  const [status, setStatus] = useState('')
  const [offer, setOffer] = useState<Product>()
  const rows = db.products.filter(product => product.tenantId === tenant.id &&
    (status === 'archived' ? product.archived : !product.archived && (!status || product.active === (status === 'enabled'))) &&
    (!offers || availableVariants(product).some(variant => percentage(variant) > 0)) && (!category || product.categoryId === category) &&
    (!filter || stockLabel(product) === filter) && [product.name, name(product), product.brand, t(product.brand), product.sku].join(' ').toLowerCase().includes(query.toLowerCase()))
  const size = 10
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)))
  return <><PageHead title={offers ? t("Offers") : t("Products")} detail={offers ? t("Review discounted items and edit their pack prices.") : t("Manage catalog items, pricing and variants.")}>{canManageProducts && <Link className="btn primary" to={shopBase + '/products/create'}>{t("Add product")}</Link>}</PageHead>
    <section className="panel"><div className="toolbar"><input aria-label={t("Search products")} placeholder={t('Search name, SKU or brand…')} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    <select aria-label={t("Category")} value={category} onChange={event => { setCategory(event.target.value); setPage(1) }}><option value="">{t("All categories")}</option>{categories.map(item => <option value={item.id} key={item.id}>{name(item)}</option>)}</select>
    <select aria-label={t("Stock status")} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}><option value="">{t("All stock statuses")}</option>{['In stock', 'Low stock', 'Out of stock'].map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
    <select aria-label={t("Product status")} value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">{t("Current products")}</option><option value="enabled">{t("Enabled")}</option><option value="disabled">{t("Disabled")}</option><option value="archived">{t("Archived")}</option></select></div>
    <Table rows={rows.slice((current - 1) * size, current * size)} getKey={item => item.id} columns={[
      { title: 'Product', cell: item => canManageProducts ? <Link className="text-link" to={shopBase + '/products/' + item.id}>{name(item)}</Link> : name(item) },
      { title: 'SKU', cell: item => item.sku }, { title: 'Price', cell: item => money(availableVariants(item)[0].price) },
      { title: 'Stock', cell: item => <Badge tone={stockLabel(item) === 'In stock' ? 'green' : 'amber'}>{stockLabel(item)}</Badge> },
      ...(offers ? [{ title: 'Discount', cell: (item: Product) => Math.max(...availableVariants(item).map(percentage)) + '%' }] : []),
      { title: 'Status', cell: item => {
        if (item.archived) return <Badge tone="gray">{t("Archived")}</Badge>
        const label = item.active ? 'Enabled' : 'Disabled'
        return canManageProducts ? <button className="link-btn" onClick={() => toast(mockApi.setProductActive(tenant.id, item.id, !item.active) || (item.active ? 'Product disabled' : 'Product enabled'))}>{t(label)}</button> : <Badge tone={item.active ? 'green' : 'gray'}>{label}</Badge>
      } },
      { title: 'Actions', cell: item => !item.archived && (canManageProducts ? <div className="row"><Link className="text-link" to={shopBase + '/products/' + item.id + '/edit'}>{t("Edit")}</Link>
        <button className="link-btn danger-text" onClick={() => { setProblem(''); setConfirm(item) }}>{t("Archive")}</button></div> :
        <button className="link-btn" onClick={() => setOffer(item)}>{t("Edit offer price")}</button>) },
    ]}/><Pager page={current} size={size} count={rows.length} setPage={setPage}/></section>
    {offer && !canManageProducts && <OfferEditor product={offer} close={() => setOffer(undefined)}/>}
    {confirm && <Dialog title={t("Archive product?")} close={() => setConfirm(undefined)}><p>{t('{product} will be removed from the storefront.', { product: name(confirm) })}</p><Problem>{problem}</Problem><div className="row">
      <button className="btn secondary" onClick={() => setConfirm(undefined)}>{t("Cancel")}</button><button className="btn danger" onClick={() => {
        const error = mockApi.archiveProduct(confirm)
        if (error) { setProblem(error); return }
        toast('Product archived'); setConfirm(undefined)
      }}>{t("Archive product")}</button></div></Dialog>}
  </>
}

const offerSchema = z.object({ price: amount })
function OfferEditor({ product, close }: { product: Product; close: () => void }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const packs = availableVariants(product)
  const [variantId, setVariantId] = useState(packs[0].id)
  const variant = packs.find(item => item.id === variantId) ?? packs[0]
  return <Dialog title={t('Edit offer price · {name}', { name: name(product) })} close={close}>
    <label className="field"><span>{t("Pack")}</span><select value={variant.id} onChange={event => setVariantId(event.target.value)}>
      {packs.map(item => <option value={item.id} key={item.id}>{t(packLabel(item))} · MRP {money(item.mrp)}</option>)}
    </select></label>
    <DataForm key={variant.id} schema={offerSchema} initial={{ price: variant.price }} fields={[{ name: 'price', label: 'Selling price (₹)', type: 'number', wide: true }]} label={t("Save offer price")} submit={({ price }) => {
      const error = mockApi.updateOfferPrice(product.tenantId, product.id, variant.id, price)
      if (error) return error
      toast('Offer price saved')
      close()
    }}/>
  </Dialog>
}

const variantSchema = z.object({ size: required, unit: z.enum(units), mrp: amount, price: amount, stock: z.number() })
  .refine(item => item.price <= item.mrp, { path: ['price'], message: 'Selling price cannot exceed MRP.' })
  .refine(item => validStock(item, item.stock), { path: ['stock'], message: 'Use whole packs, or up to three decimal places for a 1 Kg pack.' })
const productSchema = z.object({
  name: required, description: required, nameTe: z.string().trim(), descriptionTe: z.string().trim(), brand: required, sku: required, categoryId: required, subcategory: z.string(),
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
  const { name, subcategory } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const navigate = useNavigate()
  const categories = db.categories.filter(item => item.tenantId === tenant.id && !item.archived)
  const [original] = useState(product)
  const [images, setImages] = useState(product ? productImages(product) : [])
  const [variants, setVariants] = useState<Variant[]>(product ? availableVariants(product) : [])
  const [editing, setEditing] = useState<Variant | 'new'>()
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? categories[0]?.id ?? '')
  const category = categories.find(item => item.id === categoryId)
  const membership = category?.subcategories ?? []
  return <><PageHead title={product ? t("Edit product") : t("Add product")}/>
    {!categories.length ? <Empty title={t("A category is required")} detail={hasShopAccess(tenant, 'categories') ? undefined : t("Ask your store administrator to create a category.")}>{hasShopAccess(tenant, 'categories') && <Link className="btn primary" to={shopBase + '/categories'}>{t("Manage categories")}</Link>}</Empty> :
      <section className="panel editor-panel"><DataForm schema={productSchema} initial={{ nameTe: product?.nameTe ?? '', descriptionTe: product?.descriptionTe ?? '', customWeight: !!product?.customWeightMinGrams, minimumGrams: product?.customWeightMinGrams ?? customWeightFloor, ...(product ? { name: product.name, description: product.description, brand: product.brand, sku: product.sku, categoryId: product.categoryId, subcategory: product.subcategory, min: product.min, max: product.max, low: product.low, active: product.active, featured: product.featured } : {
        name: '', description: '', brand: '', sku: '', categoryId: categories[0].id, subcategory: '', min: 1, max: 10, low: 5, active: true, featured: false,
      }) }} fields={[
        { name: 'name', label: 'Product name' }, { name: 'nameTe', label: 'Product name in Telugu' }, { name: 'brand', label: 'Brand' }, { name: 'sku', label: 'SKU' },
        { name: 'categoryId', label: 'Category', type: 'select', options: [{ value: '', label: 'Choose a category' }, ...categories.map(item => ({ value: item.id, label: name(item) }))] },
        { name: 'subcategory', label: 'Subcategory', type: 'select', options: [{ value: '', label: 'None' }, ...membership.map(value => ({ value, label: subcategory(category, value) }))] },
        { name: 'description', label: 'Description', type: 'textarea', wide: true },
        { name: 'descriptionTe', label: 'Description in Telugu', type: 'textarea', wide: true },
        { name: 'min', label: 'Minimum quantity', type: 'number' }, { name: 'max', label: 'Maximum quantity', type: 'number' },
        { name: 'low', label: 'Low-stock threshold', type: 'number' }, { name: 'active', label: 'Enabled', type: 'checkbox' },
        { name: 'featured', label: 'Featured', type: 'checkbox' },
        { name: 'customWeight', label: 'Allow custom weight', type: 'checkbox' }, { name: 'minimumGrams', label: 'Minimum custom weight (grams)', type: 'number' },
      ]} onFieldChange={(name, value, reset) => { if (name === 'categoryId') { setCategoryId(value); reset('subcategory', '') } }} label={product ? t("Save product") : t("Create product")} submit={({ customWeight, minimumGrams, ...values }) => {
        if (!variants.length) return 'Add at least one pack variant with its price and stock.'
        if (values.subcategory && !categories.find(item => item.id === values.categoryId)?.subcategories.includes(values.subcategory)) return 'Choose a subcategory that belongs to the selected category.'
        const item = { ...values, customWeightMinGrams: customWeight ? minimumGrams : null, id: product?.id ?? makeId(), tenantId: tenant.id, variants, images, image: images[0] ?? '' }
        if (customWeight && !weightPack(item)) return 'Add a 1 Kg variant to set the price and stock for custom weights.'
        const error = mockApi.saveProduct(item, original)
        if (error) return error
        toast(product ? 'Product updated' : 'Product created'); navigate(shopBase + '/products/' + item.id)
      }}><p className="wide muted">{t('Custom weights use the 1 Kg variant’s price and stock. The minimum is 100 g or higher.')}</p>
      <ImagePicker label={t("Product images")} values={images} change={setImages} multiple/><section className="wide variant-panel">
        <div className="between"><h2>{t("Pack variants")}</h2><button className="btn secondary" type="button" onClick={() => setEditing('new')}>{t("Add variant")}</button></div>
        {variants.length ? <Table rows={variants} getKey={item => item.id} columns={[
          { title: 'Pack', cell: item => t(packLabel(item)) }, { title: 'MRP', cell: item => money(item.mrp) }, { title: 'Price', cell: item => money(item.price) },
          { title: 'Discount', cell: item => percentage(item) + '%' }, { title: 'Stock', cell: item => item.stock },
          { title: 'Actions', cell: item => <div className="row"><button type="button" className="link-btn" onClick={() => setEditing(item)}>{t("Edit")}</button><button type="button" className="link-btn danger-text" onClick={() => setVariants(variants.filter(variant => item.id !== variant.id))}>{t("Remove")}</button></div> },
        ]}/> : <p className="muted">{t("Add pricing and stock for at least one pack.")}</p>}
      </section></DataForm></section>}
      {editing && <Dialog title={editing === 'new' ? t("Add variant") : t("Edit variant")} close={() => setEditing(undefined)}><DataForm schema={variantSchema} initial={editing === 'new' ? { size: '', unit: 'Kg', mrp: 0, price: 0, stock: 0 } : editing}
        fields={[{ name: 'size', label: 'Package size' }, { name: 'unit', label: 'Measurement unit', type: 'select', options: options(units) },
          { name: 'mrp', label: 'MRP (₹)', type: 'number' }, { name: 'price', label: 'Selling price (₹)', type: 'number' }, { name: 'stock', label: 'Available stock', type: 'number' }]}
        label={t("Save variant")} submit={values => {
          if (variants.some(item => (editing === 'new' || item.id !== editing.id) && packLabel(item).toLowerCase() === packLabel({ ...values, id: '' }).toLowerCase())) return 'That pack already exists.'
          const next = { ...values, id: editing === 'new' ? makeId() : editing.id }
          setVariants(editing === 'new' ? [...variants, next] : variants.map(item => item.id === next.id ? next : item))
          setEditing(undefined)
        }}/></Dialog>}
  </>
}
export function ProductView() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name, description, subcategory } = useCatalogText()
  const { productId } = useParams()
  const tenant = useTenant()
  const db = useDb()
  const product = db.products.find(item => item.tenantId === tenant.id && item.id === productId)
  if (!product) return <Empty title={t("Product unavailable")}/>
  const category = db.categories.find(item => item.id === product.categoryId)
  return <><PageHead title={name(product)} detail={t(product.brand) + ' · ' + product.sku}>{!product.archived && <Link className="btn primary" to={shopBase + '/products/' + product.id + '/edit'}>{t("Edit product")}</Link>}</PageHead>
    <section className="panel"><div className="row">{productImages(product).map(image => <StoredImage key={image} className="detail-image" reference={image} alt={product.name}/>)}</div><p>{description(product)}</p>
      <p>{category && name(category)} {product.subcategory && ' · ' + subcategory(category, product.subcategory)}</p>
      <p>{t('Purchase quantity {min}–{max} · Low-stock threshold {low}', { min: product.min, max: product.max, low: product.low })}</p><Badge>{product.archived ? t("Archived") : product.active ? t("Enabled") : t("Disabled")}</Badge>
      <Table rows={availableVariants(product)} getKey={item => item.id} columns={[
        { title: 'Pack', cell: item => t(packLabel(item)) }, { title: 'MRP', cell: item => money(item.mrp) }, { title: 'Price', cell: item => money(item.price) },
        { title: 'Discount', cell: item => percentage(item) + '%' }, { title: 'Stock', cell: item => item.stock },
      ]}/>
    </section></>
}
