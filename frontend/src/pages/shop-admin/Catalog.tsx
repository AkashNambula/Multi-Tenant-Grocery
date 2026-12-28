import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { z } from 'zod'
import { Badge, Dialog, PageHead, Pager, Problem } from '../../components/common/ui'
import { DataForm, ImageField } from '../../components/forms/Fields'
import { StoredImage } from '../../components/common/StoredImage'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { availableVariants, isKiloPack, packLabel, splitList } from '../../services/commerce'
import { mockApi } from '../../services/mockApi'
import type { Category, Product, Variant } from '../../types/domain'
import { dateLabel, makeId } from '../../utils/format'
import { required, whole } from '../../validations/forms'
import { hasShopAccess } from '../../constants/shopAccess'

const categorySchema = z.object({ name: required, nameTe: z.string().trim(), active: z.boolean(), sort: whole, names: z.string(), namesTe: z.string() })
const subcategoryFields = [
  { name: 'names', label: 'Subcategories (comma-separated)', wide: true },
  { name: 'namesTe', label: 'Subcategories in Telugu (same order, comma-separated)', wide: true },
]
export function Categories({ subcategories = false }: { subcategories?: boolean }) {
  const t = useTranslation()
  const { name, subcategory } = useCatalogText()
  const tenant = useTenant()
  const canEditSubcategories = hasShopAccess(tenant, 'subcategories')
  const { categories } = useDb()
  const rows = categories.filter(item => item.tenantId === tenant.id && (!subcategories || !item.archived)).sort((a, b) => a.sort - b.sort)
  const [editor, setEditor] = useState<Category | 'new'>()
  const [image, setImage] = useState('')
  const [confirm, setConfirm] = useState<Category>()
  const [problem, setProblem] = useState('')
  return <><PageHead title={subcategories ? t("Subcategories") : t("Categories")} detail={subcategories ? t("Organize products within each category.") : t("Manage storefront categories and display order.")}>
    {!subcategories && <button className="btn primary" onClick={() => { setImage(''); setEditor('new') }}>{t("Add category")}</button>}
  </PageHead><section className="panel"><Table rows={rows} getKey={item => item.id} columns={[
    { title: 'Category', cell: item => <div className="row">{item.image && <StoredImage className="category-thumb" reference={item.image} alt=""/>}{name(item)}</div> }, { title: 'Subcategories', cell: item => item.subcategories.map(value => subcategory(item, value)).join(', ') || '—' },
    { title: 'Order', cell: item => item.sort }, { title: 'Status', cell: item => <Badge tone={item.active ? 'green' : 'gray'}>{item.archived ? t("Archived") : item.active ? t("Enabled") : t("Disabled")}</Badge> },
    { title: 'Actions', cell: item => !item.archived && <div className="row"><button className="link-btn" onClick={() => { setImage(item.image ?? ''); setEditor(item) }}>{subcategories ? t("Manage subcategories") : t("Edit")}</button>
      {!subcategories && <button className="link-btn danger-text" onClick={() => { setProblem(''); setConfirm(item) }}>{t("Archive")}</button>}</div> },
  ]}/></section>
  {editor && <Dialog title={editor === 'new' ? t("Add category") : subcategories ? t("Edit subcategories") : t("Edit category")} close={() => setEditor(undefined)}>
    <DataForm schema={categorySchema} initial={editor === 'new' ? { name: '', nameTe: '', names: '', namesTe: '', active: true, sort: rows.length } : { name: editor.name, nameTe: editor.nameTe ?? '', active: editor.active, sort: editor.sort, names: editor.subcategories.join(', '), namesTe: editor.subcategoriesTe?.join(', ') ?? '' }}
      fields={subcategories ? subcategoryFields : [
        { name: 'name', label: 'Category name' }, { name: 'nameTe', label: 'Category name in Telugu' }, { name: 'sort', label: 'Display order', type: 'number' },
        ...(canEditSubcategories ? subcategoryFields : []), { name: 'active', label: 'Enabled', type: 'checkbox' },
      ]} label={t("Save category")} submit={values => {
        const names = canEditSubcategories ? splitList(values.names) : editor === 'new' ? [] : editor.subcategories
        const namesTe = canEditSubcategories ? (values.namesTe.trim() ? values.namesTe.split(',').map(value => value.trim()) : []) : editor === 'new' ? [] : editor.subcategoriesTe
        if (namesTe?.length && namesTe.length !== names.length) return 'Enter one Telugu name per subcategory, in the same order.'
        const next: Category = {
          id: editor === 'new' ? makeId() : editor.id, tenantId: tenant.id, name: values.name, nameTe: values.nameTe, sort: values.sort, active: values.active,
          subcategories: names, subcategoriesTe: namesTe, image,
        }
        const error = mockApi.saveCategory(next)
        if (error) return error
        toast('Category saved'); setEditor(undefined)
      }}>{!subcategories && <ImageField label={t("Category image")} value={image} change={setImage}/>}</DataForm></Dialog>}
  {confirm && <Dialog title={t("Archive category?")} close={() => setConfirm(undefined)}><p>{t('{category} and its products will be hidden from the storefront.', { category: name(confirm) })}</p><Problem>{problem}</Problem><div className="row"><button className="btn secondary" onClick={() => setConfirm(undefined)}>{t("Cancel")}</button>
    <button className="btn danger" onClick={() => {
      const error = mockApi.archiveCategory(confirm)
      if (error) { setProblem(error); return }
      toast('Category archived'); setConfirm(undefined)
    }}>{t("Archive category")}</button></div></Dialog>}
  </>
}

type StockRow = { product: Product; variant: Variant }
const stockSchema = z.object({ stock: z.number().min(0), reason: required })
export function Inventory() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<StockRow>()
  const status = ({ product, variant }: StockRow) => variant.stock === 0 ? 'Out of stock' : variant.stock <= product.low ? 'Low stock' : 'In stock'
  const rows = db.products.filter(item => item.tenantId === tenant.id && !item.archived && [item.name, name(item), item.sku].join(' ').toLowerCase().includes(query.toLowerCase()))
    .flatMap(product => availableVariants(product).map(variant => ({ product, variant }))).filter(item => !filter || status(item) === filter)
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={t("Inventory")} detail={t("Track stock by pack and review quantity changes.")}/><section className="panel"><div className="toolbar">
    <input placeholder={t('Search products or SKU…')} aria-label={t("Search inventory")} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    <select aria-label={t("Stock status")} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}><option value="">{t("All statuses")}</option>{['In stock', 'Low stock', 'Out of stock'].map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
  </div><Table rows={rows.slice((current - 1) * 12, current * 12)} getKey={item => item.variant.id} columns={[
    { title: 'Product', cell: item => name(item.product) }, { title: 'SKU', cell: item => item.product.sku }, { title: 'Pack', cell: item => t(packLabel(item.variant)) },
    { title: 'Available', cell: item => item.variant.stock }, { title: 'Status', cell: item => <Badge tone={status(item) === 'In stock' ? 'green' : item.variant.stock ? 'amber' : 'red'}>{status(item)}</Badge> },
    { title: 'Action', cell: item => <button className="link-btn" onClick={() => setEditing(item)}>{t("Update stock")}</button> },
  ]}/><Pager page={current} size={12} count={rows.length} setPage={setPage}/></section>
  <section className="panel"><h2>{t("Inventory history")}</h2><Table rows={db.stock.filter(item => item.tenantId === tenant.id).slice(0, 20)} getKey={item => item.id} empty={t("No inventory changes yet")} columns={[
    { title: 'Product', cell: item => t(item.product) }, { title: 'Pack', cell: item => t(item.pack) }, { title: 'Previous', cell: item => item.from },
    { title: 'Updated', cell: item => item.to }, { title: 'Reason', cell: item => t(item.reason ?? '—') }, { title: 'Date', cell: item => dateLabel(item.date) },
  ]}/></section>
  {editing && <Dialog title={t('Update stock · {name}', { name: name(editing.product) })} close={() => setEditing(undefined)}><DataForm schema={stockSchema}
    initial={{ stock: editing.variant.stock, reason: '' }} fields={[{ name: 'stock', type: 'number', label: 'Available stock', wide: true }, { name: 'reason', label: 'Adjustment reason', wide: true }]} label={t("Save stock")} submit={({ stock, reason }) => {
      const error = mockApi.updateStock(tenant.id, editing.product.id, editing.variant.id, stock, reason)
      if (error) return error
      toast('Stock updated'); setEditing(undefined)
    }}>{isKiloPack(editing.variant) && <p className="wide muted">{t("Enter stock in kilograms. For example, 1.250 means 1 kg and 250 g.")}</p>}</DataForm></Dialog>}
  </>
}
