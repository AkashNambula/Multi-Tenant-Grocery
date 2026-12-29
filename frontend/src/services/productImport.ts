import type { Database, Product, Variant } from '../types/domain'
import { variantSchema } from '../validations/products'
import { packLabel } from './commerce'

const requiredColumns = ['sku', 'name', 'brand', 'category', 'pack_size', 'unit', 'mrp', 'price', 'stock'] as const
const columns = [...requiredColumns, 'subcategory', 'description', 'name_te', 'description_te'] as const
type Column = typeof columns[number]
type ProductDraft = Omit<Product, 'id' | 'tenantId' | 'createdAt' | 'variants'> & { variants: Omit<Variant, 'id'>[] }
type PreviewRow = { row: number; data: Record<Column, string>; errors: string[] }
export const productImportTemplate = columns.join(',') + '\r\n'

function readCsv(source: string) {
  const csv = source.replace(/^\uFEFF/, '')
  const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/y
  const records: { row: number; values: string[] }[] = []
  let row = 1
  let values: string[] = []
  let nextCell = csv.length > 0
  while (nextCell) {
    const match = cell.exec(csv)
    if (!match) return { error: `Row ${row} has an invalid CSV field. Check for unmatched quotes.` }
    values.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim())
    if (match[3] !== ',') {
      if (values.some(Boolean)) records.push({ row, values })
      values = []
      row++
    }
    nextCell = match[3] === ',' || cell.lastIndex < csv.length
  }
  return { records }
}

const key = (value: string) => value.toLowerCase()
const decimal = (value: string) => /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN

export function previewProductImport(db: Database, tenantId: string, source: string) {
  const parsed = readCsv(source)
  if (!parsed.records) return { error: parsed.error }
  const [heading, ...records] = parsed.records
  if (!heading) return { error: 'The CSV file is empty.' }
  const headers = heading.values.map(key)
  const missing = requiredColumns.filter(column => !headers.includes(column))
  if (missing.length) return { error: `Missing columns: ${missing.join(', ')}. Use the downloaded template.` }
  if (headers.length !== new Set(headers).size || headers.some(header => !columns.some(column => column === header))) {
    return { error: 'The CSV has duplicate or unknown columns. Use the downloaded template.' }
  }
  if (!records.length) return { error: 'Add at least one pack row to the CSV.' }

  const indexes = new Map(headers.map((header, index) => [header, index]))
  const categories = new Map(db.categories.filter(item => item.tenantId === tenantId && !item.archived).map(item => [key(item.name), item]))
  const existingSkus = new Set(db.products.filter(item => item.tenantId === tenantId).map(item => key(item.sku)))
  const products = new Map<string, ProductDraft>()
  const rows = records.map(({ row, values }): PreviewRow => {
    const data = Object.fromEntries(columns.map(column => [column, values[indexes.get(column) ?? -1] ?? ''])) as PreviewRow['data']
    const errors: string[] = []
    if (values.length > headers.length) errors.push('Too many fields. Put values containing commas in quotes.')
    for (const column of requiredColumns) {
      if (!data[column]) errors.push(`${column} is required.`)
    }
    const sku = key(data.sku)
    if (existingSkus.has(sku)) errors.push('This SKU already exists in this shop.')
    const category = categories.get(key(data.category))
    if (!category && data.category) errors.push('Use an existing category from this shop.')
    const subcategory = category?.subcategories.find(value => key(value) === key(data.subcategory)) ?? ''
    if (category && data.subcategory && !subcategory) errors.push('The subcategory must belong to the selected category.')
    const unit = variantSchema.shape.unit.options.find(value => key(value) === key(data.unit))
    const pack = variantSchema.safeParse({ size: data.pack_size, unit, mrp: decimal(data.mrp), price: decimal(data.price), stock: decimal(data.stock) })
    if (!pack.success) {
      for (const issue of pack.error.issues) {
        const field = issue.path[0] === 'size' ? 'pack_size' : issue.path[0] as Column
        if (data[field]) errors.push(`${field}: ${issue.message}`)
      }
    }

    if (!errors.length && category && pack.success) {
      const product = {
        sku: data.sku, name: data.name, brand: data.brand, categoryId: category.id, subcategory,
        description: data.description || data.name, nameTe: data.name_te, descriptionTe: data.description_te,
      }
      const existing = products.get(sku)
      if (existing) {
        if (product.name !== existing.name || product.brand !== existing.brand || product.categoryId !== existing.categoryId ||
          product.subcategory !== existing.subcategory || product.description !== existing.description ||
          product.nameTe !== existing.nameTe || product.descriptionTe !== existing.descriptionTe) {
          errors.push('Repeat the same product details on every row for this SKU.')
        } else if (existing.variants.some(variant => key(packLabel(variant)) === key(packLabel(pack.data)))) {
          errors.push('This pack is repeated for the same SKU.')
        } else existing.variants.push(pack.data)
      } else {
        products.set(sku, { ...product, image: '', min: 1, max: 10, low: 5, active: true, featured: false, variants: [pack.data] })
      }
    }
    return { row, data, errors }
  })
  return { rows, products: [...products.values()] }
}
