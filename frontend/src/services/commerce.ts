import type { CartItem, Database, DeliveryLocation, Intent, Order, Product, Tenant, Variant } from '../types/domain'
import { takingOrders } from './storeHours'
import { round } from '../utils/format'

export const cartKey = (tenantId: string, customerId?: string) => tenantId + '::' + (customerId ?? 'guest')
export const packLabel = (variant: Pick<Variant, 'size' | 'unit'>) => variant.size + ' ' + variant.unit
export const percentage = (variant: Variant) => variant.mrp ? Math.round((1 - variant.price / variant.mrp) * 100) : 0
export const packStockStatus = (variant: Variant, low: number, minimum: number) =>
  customerStock(variant) < minimum ? 'Out of stock' : variant.stockOverride ?? (variant.stock <= low ? 'Low stock' : 'In stock')
export const stockStatusTone = (status: NonNullable<Variant['stockOverride']>) =>
  status === 'In stock' ? 'green' : status === 'Low stock' ? 'amber' : 'red'
export const customerStock = (variant: Variant) => variant.stockOverride === 'Out of stock' ? 0 : variant.stock
export const sellable = (db: Database, product: Product) =>
  product.active && !product.archived && db.categories.some(category => category.tenantId === product.tenantId && category.id === product.categoryId && category.active && !category.archived)
export const availableVariants = (product: Product) => product.variants.filter(item => !item.archived)
export const productImages = (product: Product) => product.images ?? (product.image ? [product.image] : [])
export const splitList = (value: string) => [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]
export const deliveryKey = ({ area, city, pin }: DeliveryLocation) =>
  JSON.stringify([area, city, pin].map(value => value.trim().toLowerCase()))
export const deliveryUnavailable = 'Delivery is unavailable. This store has no active delivery zones.'
export const activeDeliveryZones = (tenant: Tenant) => (tenant.deliveryRules ?? []).filter(zone => zone.active !== false)
export const deliveryRule = (tenant: Tenant, address?: DeliveryLocation) =>
  address && activeDeliveryZones(tenant).find(rule => deliveryKey(rule) === deliveryKey(address))
export const sameLine = (a: CartItem, b: CartItem) =>
  a.productId === b.productId && a.variantId === b.variantId && (a.weightGrams === undefined) === (b.weightGrams === undefined)
export const lineKey = (line: CartItem) => line.productId + ':' + line.variantId + (line.weightGrams === undefined ? '' : ':weight')
export const isKiloPack = (variant: Pick<Variant, 'size' | 'unit'>) => variant.unit === 'Kg' && Number(variant.size) === 1
export const weightPack = (product: Product) => product.customWeightMinGrams ? availableVariants(product).find(isKiloPack) : undefined
export const weightLabel = (grams: number) => grams % 1000 === 0 ? grams / 1000 + ' Kg' : grams + ' g'
export const weightPrice = (price: number, grams: number) => round(price * grams / 1000)
export const stockUsed = (line: CartItem) => line.weightGrams === undefined ? line.quantity : line.weightGrams / 1000
export const adjustStock = (stock: number, delta: number) => Math.round((stock + delta) * 1000) / 1000
export const validStock = (variant: Pick<Variant, 'size' | 'unit'>, stock: number) => Number.isFinite(stock) && stock >= 0 &&
  (isKiloPack(variant) ? adjustStock(stock, 0) === stock : Number.isInteger(stock))
export const customWeightFloor = 100

export function resolveLine(db: Database, tenantId: string, line: CartItem) {
  const product = db.products.find(item => item.tenantId === tenantId && item.id === line.productId)
  const variant = product?.variants.find(item => item.id === line.variantId)
  return product && variant ? { product, variant } : undefined
}

export function validateLine(db: Database, tenantId: string, line: CartItem, cart: CartItem[] = []): string {
  const found = resolveLine(db, tenantId, line)
  if (!found || found.variant.archived || !sellable(db, found.product)) return 'This product or pack is no longer available.'
  const { product, variant } = found
  const usedByOtherLines = cart.filter(item => item.productId === line.productId && item.variantId === line.variantId && !sameLine(item, line))
    .reduce((sum, item) => sum + stockUsed(item), 0)
  const stock = adjustStock(customerStock(variant), -usedByOtherLines)
  if (line.weightGrams !== undefined) {
    if (weightPack(product)?.id !== variant.id) return 'Custom weight is no longer available for this product.'
    const minimum = product.customWeightMinGrams!
    if (line.quantity !== 1 || !Number.isInteger(line.weightGrams) || line.weightGrams < minimum) return 'Minimum custom weight is ' + minimum + ' g.'
    if (line.weightGrams + Math.round(usedByOtherLines * 1000) > product.max * 1000) return 'Maximum custom weight is ' + product.max * 1000 + ' g.'
    if (stockUsed(line) > stock) return 'Only ' + Math.max(0, Math.round(stock * 1000)) + ' g in stock.'
  } else {
    if (!Number.isInteger(line.quantity) || line.quantity < product.min) return 'Minimum quantity is ' + product.min + '.'
    if (line.quantity > stock) return 'Only ' + Math.max(0, Math.floor(stock)) + ' in stock.'
    if (line.quantity + usedByOtherLines > product.max) return 'Maximum quantity is ' + product.max + '.'
  }
  return ''
}

export function addLine(db: Database, customerId: string | undefined, intent: Intent): string {
  const tenant = db.tenants.find(item => item.id === intent.tenantId && takingOrders(item))
  if (!tenant) return 'This store is currently unavailable.'
  if (customerId !== undefined && !db.customers.some(customer => customer.id === customerId && customer.tenantId === tenant.id)) return 'Sign in to this store to shop.'
  const key = cartKey(tenant.id, customerId)
  const current = db.carts[key] ?? []
  const matching = current.find(item => sameLine(item, intent))
  if (intent.weightGrams !== undefined) {
    const problem = validateLine(db, tenant.id, intent, current)
    if (problem) return problem
  }
  const line: CartItem = { productId: intent.productId, variantId: intent.variantId, quantity: intent.quantity }
  if (intent.weightGrams !== undefined) line.weightGrams = intent.weightGrams + (matching?.weightGrams ?? 0)
  else line.quantity += matching?.quantity ?? 0
  const problem = validateLine(db, tenant.id, line, current)
  if (problem) return problem
  db.carts[key] = matching ? current.map(item => sameLine(item, line) ? line : item) : [...current, line]
  return ''
}

export function summarize(db: Database, tenant: Tenant, cart: CartItem[], address?: DeliveryLocation) {
  const rule = deliveryRule(tenant, address)
  const items = cart.flatMap(line => {
    const resolved = resolveLine(db, tenant.id, line)
    if (!resolved) return []
    const { product, variant } = resolved
    const grams = line.weightGrams
    return [{ ...line, name: product.name, nameTe: product.nameTe, pack: grams === undefined ? packLabel(variant) : weightLabel(grams),
      mrp: grams === undefined ? variant.mrp : weightPrice(variant.mrp, grams), price: grams === undefined ? variant.price : weightPrice(variant.price, grams) }]
  })
  const subtotal = round(items.reduce((sum, item) => sum + item.mrp * item.quantity, 0))
  const merchandise = round(items.reduce((sum, item) => sum + item.price * item.quantity, 0))
  const delivery = !items.length || merchandise >= tenant.freeAbove ? 0 : (rule?.delivery ?? tenant.delivery)
  return { minimum: rule?.minimum ?? tenant.minimum, items, subtotal, merchandise, discount: round(subtotal - merchandise), delivery, total: round(merchandise + delivery) }
}

export const addressLabel = (address: Order['address']) =>
  [address.house, address.street, address.landmark, address.area, address.city, address.state, address.pin].filter(Boolean).join(', ')
export const paymentStatus = (order: Order) => order.status === 'Delivered' ? 'Paid' : order.status === 'Cancelled' ? 'Cancelled' : 'Unpaid'
