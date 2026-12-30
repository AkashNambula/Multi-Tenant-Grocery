import { store, transact } from '../store'
import type { Address, CartItem, Category, Coupon, Customer, Database, DeliveryRule, Intent, Order, OrderCoupon, OrderStatus, PasswordCredential, Product, Session, Tenant, Variant } from '../types/domain'
import { canCustomerCancel, currentOrderStatus, nextOrderStatuses, stockOverrides } from '../types/domain'
import { makeId, round } from '../utils/format'
import { activeDeliveryZones, addLine, adjustStock, cartKey, customWeightFloor, deliveryKey, deliveryRule, deliveryUnavailable, isKiloPack, packLabel, resolveLine, sameLine, stockUsed, summarize, validateLine, validStock, weightPack } from './commerce'
import { addressSchema, amount, customerEmail, deliveryZoneSchema, mobile, required } from '../validations/forms'
import { demoPassword, superUsername } from '../constants/demo'
import { createCredential, matchesPassword } from './credentials'
import { hasShopAccess } from '../constants/shopAccess'
import { couponSchema, quoteCoupon } from './coupons'
import { reviewSchema, type ReviewInput } from './reviews'
import { validateStoreSlug } from './tenantResolver'
import { takingOrders } from './storeHours'
import { variantSchema } from '../validations/products'
import { previewProductImport } from './productImport'
import { isStoreTheme, storeThemeId, type StoreThemeId } from '../constants/storeThemes'

export { demoCustomer, demoPassword, superUsername } from '../constants/demo'
const hasSuperAdminSession = () => {
  const session = store.getState().sessions['super-admin']
  return session?.role === 'super-admin' && session.id === superUsername
}
export const shopAdminTenant = (db: Database, session?: Session) => db.tenants.find(item =>
  session?.role === 'shop-admin' && item.id === session.tenantId && item.active && item.adminEnabled !== false &&
  item.username.toLowerCase() === session.id.toLowerCase() && item.adminRevision === session.accessRevision)
export async function adminSignIn(db: Database, username: string, password: string, tenantId?: string): Promise<Session | undefined> {
  if (tenantId === undefined) {
    if (username.toLowerCase() === superUsername && password === demoPassword) return { role: 'super-admin', id: superUsername }
    return
  }
  const tenant = db.tenants.find(item => item.id === tenantId)
  const session: Session = { role: 'shop-admin', id: username, tenantId, accessRevision: tenant?.adminRevision }
  if (tenant && shopAdminTenant(db, session) && await matchesPassword(password, tenant.adminCredential) &&
    shopAdminTenant(store.getState().db, session)) return session
}
export async function customerSignIn(db: Database, tenantId: string, identifier: string, password: string) {
  const customer = db.customers.find(item => item.tenantId === tenantId && (item.email.toLowerCase() === identifier.toLowerCase() || item.mobile === identifier))
  if (customer && await matchesPassword(password, customer.credential)) return customer
}

function cancelOrder(db: Database, order: Order) {
  const lines = order.items.map(line => ({ line, found: resolveLine(db, order.tenantId, line) }))
  if (lines.some(item => !item.found)) return 'Inventory for this order could not be restored.'
  for (const { line, found } of lines) {
    if (!found) continue
    const updated = adjustStock(found.variant.stock, stockUsed(line))
    db.stock.unshift(stockEvent(found.product, found.variant, found.variant.stock, updated, 'Cancelled order ' + order.id))
    found.variant.stock = updated
  }
  order.status = 'Cancelled'
}

function orderTransaction(tenantId: string, orderId: string, change: (db: Database) => string | void) {
  const commit = () => transact(change)
  return navigator.locks
    ? navigator.locks.request('dailybasket.order:' + JSON.stringify([tenantId, orderId]), commit)
    : Promise.resolve(commit())
}

export const mockApi = {
  toggleWishlist(tenantId: string, productId: string) {
    return transact(db => {
      if (!db.tenants.some(item => item.id === tenantId && item.active) ||
        !db.products.some(item => item.tenantId === tenantId && item.id === productId && !item.archived)) return 'Product unavailable'
      const session = store.getState().sessions['customer:' + tenantId]
      const key = cartKey(tenantId, session?.id)
      const lists = db.wishlists ??= {}
      const items = lists[key] ?? []
      lists[key] = items.includes(productId) ? items.filter(id => id !== productId) : [...items, productId]
    })
  },
  saveProductReview(tenantId: string, orderId: string, productId: string, values: ReviewInput) {
    const parsed = reviewSchema.safeParse(values)
    if (!parsed.success) return parsed.error.issues[0].message
    const session = store.getState().sessions['customer:' + tenantId]
    if (session?.role !== 'customer' || session.tenantId !== tenantId) return 'Sign in to review an order.'
    return transact(db => {
      const order = db.orders.find(item => item.id === orderId && item.tenantId === tenantId && item.customerId === session.id)
      if (order?.status !== 'Delivered' || !order.items.some(item => item.productId === productId)) return 'You can only review products from your delivered orders.'
      const customer = db.customers.find(item => item.tenantId === tenantId && item.id === session.id)
      if (!customer || !db.tenants.some(item => item.id === tenantId && item.active)) return 'Store or customer account unavailable.'
      const reviews = db.reviews ??= []
      const existing = reviews.find(item => item.tenantId === tenantId && item.productId === productId && item.customerId === customer.id)
      const review = {
        id: existing?.id ?? makeId(), tenantId, productId, customerId: customer.id, orderId,
        authorName: customer.name, ...parsed.data, updatedAt: new Date().toISOString(),
      }
      if (existing) Object.assign(existing, review)
      else reviews.push(review)
    })
  },
  saveCoupon(tenantId: string, values: Omit<Coupon, 'id' | 'tenantId'>, id?: string) {
    const parsed = couponSchema.safeParse(values)
    if (!parsed.success) return parsed.error.issues[0].message
    return transact(db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (!tenant || tenant.id !== tenantId || !hasShopAccess(tenant, 'coupons')) return 'You do not have access to manage coupons for this store.'
      const coupons = db.coupons ??= []
      const index = coupons.findIndex(item => item.tenantId === tenant.id && item.id === id)
      if (id && index < 0) return 'Coupon unavailable.'
      if (coupons.some(item => item.tenantId === tenant.id && item.code === parsed.data.code && item.id !== id)) {
        return 'This coupon code is already in use at this store.'
      }
      const coupon = { ...parsed.data, id: id ?? makeId(), tenantId: tenant.id }
      if (index < 0) coupons.push(coupon)
      else coupons[index] = coupon
    })
  },
  async saveTenant(tenant: Tenant, password?: string) {
    if (!hasSuperAdminSession()) return 'Only Super Admin can manage stores.'
    let credential: PasswordCredential | undefined
    try {
      if (password) credential = await createCredential(password)
    } catch { return 'Password storage is unavailable. Open this app over HTTPS or localhost.' }
    return transact(db => {
      if (!hasSuperAdminSession()) return 'Only Super Admin can manage stores.'
      const existing = db.tenants.find(item => item.id === tenant.id)
      if (existing && existing.slug !== tenant.slug) return 'The store slug cannot be changed after creation.'
      const slugProblem = validateStoreSlug(tenant.slug, db.tenants, tenant.id)
      if (slugProblem) return slugProblem
      if (db.tenants.some(item => item.id !== tenant.id && item.username.toLowerCase() === tenant.username.toLowerCase())) return 'This Shop Admin username is already assigned.'
      const index = db.tenants.findIndex(item => item.id === tenant.id)
      if (index < 0) {
        if (!credential) return 'Set a password for the new Shop Admin.'
        if (tenant.theme !== undefined && !isStoreTheme(tenant.theme)) return 'Choose a valid store theme.'
        db.tenants.push({ ...tenant, previousTheme: undefined, createdAt: new Date().toISOString(), adminCredential: credential })
      }
      else {
        const previous = db.tenants[index]
        const accessChanged = credential || previous.active !== tenant.active || (previous.adminEnabled !== false) !== (tenant.adminEnabled !== false) ||
          previous.username.toLowerCase() !== tenant.username.toLowerCase()
        db.tenants[index] = { ...tenant, theme: previous.theme, previousTheme: previous.previousTheme, createdAt: previous.createdAt,
          adminCredential: credential ?? previous.adminCredential, adminRevision: accessChanged ? makeId() : previous.adminRevision }
      }
    })
  },
  changeStoreTheme(tenantId: string, expected: StoreThemeId, next: StoreThemeId | 'undo') {
    return transact(db => {
      if (!hasSuperAdminSession()) return 'Only Super Admin can manage store themes.'
      const tenant = db.tenants.find(item => item.id === tenantId)
      if (!tenant) return 'Store unavailable.'
      const current = storeThemeId(tenant.theme)
      if (expected !== current) return 'The theme changed in another tab. Refresh and try again.'
      if (next === 'undo') {
        if (!tenant.previousTheme || !isStoreTheme(tenant.previousTheme)) return 'There is no previous theme to restore.'
        tenant.theme = tenant.previousTheme
        delete tenant.previousTheme
      } else {
        if (!isStoreTheme(next)) return 'Choose a valid store theme.'
        if (next === current) return
        tenant.theme = next
        tenant.previousTheme = current
      }
    })
  },
  setStoreActive(tenantId: string, active: boolean) {
    return transact(db => {
      const tenant = db.tenants.find(item => item.id === tenantId)
      if (!tenant) return 'Store unavailable.'
      if (tenant.active === active) return
      tenant.active = active
      tenant.adminRevision = makeId()
    })
  },
  importProducts(tenantId: string, csv: string) {
    return transact(db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (tenant?.id !== tenantId || !hasShopAccess(tenant, 'products')) return 'You do not have access to manage products for this shop.'
      const preview = previewProductImport(db, tenantId, csv)
      if (!preview.rows) return preview.error
      const invalid = preview.rows.find(row => row.errors.length)
      if (invalid) return `Row ${invalid.row}: ${invalid.errors[0]}`
      const createdAt = new Date().toISOString()
      const products = preview.products.map(product => ({ ...product, tenantId, id: makeId(), createdAt,
        variants: product.variants.map(variant => ({ ...variant, id: makeId() })) }))
      db.products = [...products, ...db.products]
    })
  },
  saveProduct(product: Product, original?: Product) {
    return transact(db => {
      const grams = product.customWeightMinGrams
      if (grams != null && (!Number.isInteger(grams) || grams < customWeightFloor || grams > product.max * 1000 || !weightPack(product))) {
        return 'Custom weight requires a 1 Kg pack and a minimum between 100 g and the maximum purchase weight.'
      }
      for (const variant of product.variants) {
        const parsed = variantSchema.safeParse(variant)
        if (!parsed.success) {
          const previous = original?.variants.find(item => item.id === variant.id)
          const unchangedLegacySize = previous?.size === variant.size && previous?.unit === variant.unit
          const issue = parsed.error.issues.find(item => item.path[0] !== 'size' || !unchangedLegacySize)
          if (issue) return issue.message
        }
      }
      const category = db.categories.find(item => item.id === product.categoryId && item.tenantId === product.tenantId && !item.archived)
      if (!category) return 'Choose a category from this store.'
      if (product.subcategory && !category.subcategories.includes(product.subcategory)) return 'Choose a subcategory from the selected category.'
      if (db.products.some(item => item.tenantId === product.tenantId && item.id !== product.id && item.sku.toLowerCase() === product.sku.toLowerCase())) return 'Product code already exists in this store.'
      const index = db.products.findIndex(item => item.tenantId === product.tenantId && item.id === product.id)
      if (index < 0) db.products.push({ ...product, createdAt: new Date().toISOString() })
      else {
        const existing = db.products[index]
        if (existing.archived) return 'This product has been archived.'
        const variants: Variant[] = []
        for (const variant of product.variants) {
          const previous = existing.variants.find(item => item.id === variant.id)
          const opened = original?.variants.find(item => item.id === variant.id)
          if (!previous || !opened) { variants.push(variant); continue }
          const stockOverride = variant.stockOverride === opened.stockOverride ? previous.stockOverride : variant.stockOverride
          if (previous.archived && !opened.archived) return 'A pack was archived. Reopen the product before editing it.'
          if (isKiloPack(previous) && !isKiloPack(variant) && (!Number.isInteger(previous.stock) || db.orders.some(order =>
            order.tenantId === product.tenantId && order.status !== 'Cancelled' && order.status !== 'Delivered' &&
            order.items.some(line => line.productId === product.id && line.variantId === variant.id && line.weightGrams !== undefined)))) {
            return 'Keep the 1 Kg pack size while it has loose stock or open weight orders. Add a separate pack instead.'
          }
          if (variant.stock === opened.stock) { variants.push({ ...variant, stock: previous.stock, stockOverride }); continue }
          if (previous.stock !== opened.stock) return 'Stock changed while you were editing. Reopen the product before adjusting stock.'
          db.stock.unshift(stockEvent(product, variant, previous.stock, variant.stock, 'Product edited'))
          variants.push({ ...variant, stockOverride })
        }
        const removed = existing.variants.filter(item => !product.variants.some(variant => variant.id === item.id))
        db.products[index] = { ...product, createdAt: existing.createdAt, variants: [...variants, ...removed.map(item => ({ ...item, archived: true }))] }
      }
    })
  },
  setProductActive(tenantId: string, productId: string, active: boolean) {
    return transact(db => {
      const product = db.products.find(item => item.id === productId && item.tenantId === tenantId && !item.archived)
      if (!product) return 'Product unavailable.'
      product.active = active
    })
  },
  saveStoreSettings(tenantId: string, settings: Partial<Pick<Tenant, 'name' | 'nameTe' | 'mobile' | 'email' | 'whatsapp' | 'address' | 'logo' | 'banner' | 'delivery' | 'minimum' | 'freeAbove' | 'hours' | 'available' | 'availability'>>) {
    return transact(db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (!tenant || tenant.id !== tenantId) return 'Store unavailable.'
      const changesSettings = Object.keys(settings).some(key => key !== 'banner')
      if ((changesSettings && !hasShopAccess(tenant, 'settings')) ||
        ('banner' in settings && !hasShopAccess(tenant, 'banners'))) return 'You do not have access to change these store settings.'
      Object.assign(tenant, settings)
    })
  },
  updateDeliveryZone(tenantId: string, original: string | undefined, values?: DeliveryRule) {
    return transact(db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (!tenant || tenant.id !== tenantId || !hasShopAccess(tenant, 'settings')) return 'You do not have access to change these delivery zones.'
      const zones = tenant.deliveryRules ?? []
      const index = zones.findIndex(zone => deliveryKey(zone) === original)
      if (original !== undefined && index < 0) return 'This delivery zone is no longer available.'
      if (!values) {
        if (index >= 0) zones.splice(index, 1)
      } else {
        const parsed = deliveryZoneSchema.safeParse({ ...values, active: values.active !== false })
        if (!parsed.success) return parsed.error.issues[0].message
        const key = deliveryKey(parsed.data)
        if (zones.some((zone, position) => position !== index && deliveryKey(zone) === key)) return 'A zone already exists for this area, city and PIN.'
        if (index < 0) zones.push(parsed.data)
        else zones[index] = parsed.data
      }
      tenant.deliveryRules = zones
    })
  },
  archiveProduct(product: Product) {
    return transact(db => {
      const item = db.products.find(item => item.tenantId === product.tenantId && item.id === product.id)
      if (!item) return 'Product unavailable.'
      item.archived = true
      item.active = false
    })
  },
  saveCategory(category: Category) {
    return transact(db => {
      if (db.categories.some(item => item.tenantId === category.tenantId && item.id !== category.id && item.name.toLowerCase() === category.name.toLowerCase())) return 'This category name already exists.'
      const index = db.categories.findIndex(item => item.tenantId === category.tenantId && item.id === category.id)
      if (index < 0) db.categories.push(category)
      else {
        const previous = db.categories[index]
        db.categories[index] = category
        for (const product of db.products) {
          if (product.tenantId === category.tenantId && product.categoryId === category.id && product.subcategory && !category.subcategories.includes(product.subcategory)) {
            const oldIndex = previous.subcategories.indexOf(product.subcategory)
            product.subcategory = previous.subcategories.length === category.subcategories.length ? category.subcategories[oldIndex] ?? '' : ''
          }
        }
      }
    })
  },
  archiveCategory(category: Category) {
    return transact(db => {
      const item = db.categories.find(item => item.tenantId === category.tenantId && item.id === category.id)
      if (!item) return 'Category unavailable.'
      item.archived = true
      item.active = false
    })
  },
  updateStockStatus(tenantId: string, productId: string, variantId: string, status: Variant['stockOverride']) {
    return transact(db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (!tenant || tenant.id !== tenantId || !hasShopAccess(tenant, 'inventory')) return 'You do not have access to manage inventory for this store.'
      const found = resolveLine(db, tenantId, { productId, variantId, quantity: 1 })
      if (!found || found.product.archived || found.variant.archived) return 'This pack is unavailable.'
      if (status !== undefined && !stockOverrides.includes(status)) return 'Choose a valid stock status.'
      found.variant.stockOverride = status
    })
  },
  updateStock(tenantId: string, productId: string, variantId: string, stock: number, reason: string) {
    return transact(db => {
      const found = resolveLine(db, tenantId, { productId, variantId, quantity: 1 })
      if (!found || found.product.archived || found.variant.archived || !validStock(found.variant, stock)) return 'Enter a valid stock quantity.'
      if (!reason.trim()) return 'Enter a reason for the adjustment.'
      if (found.variant.stock === stock) return
      db.stock.unshift(stockEvent(found.product, found.variant, found.variant.stock, stock, reason.trim()))
      found.variant.stock = stock
    })
  },
  async authenticate(tenantId: string, customer: Customer, password?: string) {
    const email = customer.email.trim()
    if (password !== undefined && !customerEmail.safeParse(email).success) return { error: 'Enter a valid email address.' }
    let credential: PasswordCredential | undefined
    try {
      if (password !== undefined) credential = await createCredential(password)
    } catch { return { error: 'Password storage is unavailable. Open this app over HTTPS or localhost.' } }
    let cartProblem = ''
    let restored: Intent | undefined
    const error = transact(db => {
      if (!db.tenants.some(item => item.id === tenantId && item.active)) return 'Store unavailable.'
      if (credential) {
        if (db.customers.some(item => item.tenantId === tenantId && (item.mobile === customer.mobile || item.email.toLowerCase() === email.toLowerCase()))) return 'An account with those details already exists at this store.'
        db.customers.push({ ...customer, email, credential })
      } else if (!db.customers.some(item => item.id === customer.id && item.tenantId === tenantId &&
        item.credential?.hash === customer.credential?.hash)) {
        return 'Account details changed. Sign in again.'
      }
      const pending = db.intents[tenantId]
      const guestKey = cartKey(tenantId)
      const lists = db.wishlists
      if (lists?.[guestKey]?.length) {
        const customerKey = cartKey(tenantId, customer.id)
        lists[customerKey] = [...new Set([...(lists[customerKey] ?? []), ...lists[guestKey]])]
        delete lists[guestKey]
      }
      const guestCart = db.carts[guestKey]
      if (guestCart?.length) {
        const customerKey = cartKey(tenantId, customer.id)
        const existing = db.carts[customerKey] ?? []
        db.carts[customerKey] = [...guestCart, ...existing.filter(line => !guestCart.some(item => sameLine(item, line)))]
        delete db.carts[guestKey]
      }
      if (pending) {
        cartProblem = addLine(db, customer.id, pending)
        if (!cartProblem) restored = pending
        delete db.intents[tenantId]
      }
    })
    return { error, cartProblem, restored }
  },
  addToCart(customerId: string | undefined, intent: Intent) {
    return transact(db => {
      const error = addLine(db, customerId, intent)
      if (error) return error
      if (customerId === undefined) delete db.intents[intent.tenantId]
    })
  },
  updateCart(tenantId: string, customerId: string | undefined, original: CartItem, next?: Intent) {
    return transact(db => {
      if (next && next.tenantId !== tenantId) return 'Choose a pack from this store.'
      const key = cartKey(tenantId, customerId)
      db.carts[key] = (db.carts[key] ?? []).filter(item => !sameLine(item, original))
      if (next) return addLine(db, customerId, next)
    })
  },
  reorder(tenantId: string, customerId: string, orderId: string) {
    const skipped: string[] = []
    const error = transact(db => {
      const session = store.getState().sessions['customer:' + tenantId]
      if (session?.role !== 'customer' || session.id !== customerId) return 'Sign in to reorder.'
      const order = db.orders.find(item => item.id === orderId && item.tenantId === tenantId && item.customerId === customerId)
      if (!order) return 'Order unavailable.'
      for (const line of order.items) {
        const problem = addLine(db, customerId, { ...line, tenantId, destination: 'cart' })
        if (problem) skipped.push(line.name + ' (' + line.pack + '): ' + problem)
      }
      if (skipped.length === order.items.length) return 'No items from this order could be added.'
    })
    return { error, skipped }
  },
  saveCustomer(customer: Customer) {
    return transact(db => {
      if (db.customers.some(item => item.tenantId === customer.tenantId && item.id !== customer.id && (item.mobile === customer.mobile || (customer.email && item.email.toLowerCase() === customer.email.toLowerCase())))) return 'These contact details are already in use.'
      const index = db.customers.findIndex(item => item.id === customer.id && item.tenantId === customer.tenantId)
      if (index < 0) return 'Customer account unavailable.'
      db.customers[index] = { ...customer, credential: db.customers[index].credential }
    })
  },
  async changeCustomerPassword(customer: Customer, current: string, next: string) {
    if (!await matchesPassword(current, customer.credential)) return 'Current password is incorrect.'
    let credential: PasswordCredential
    try {
      credential = await createCredential(next)
    } catch { return 'Password storage is unavailable. Open this app over HTTPS or localhost.' }
    return transact(db => {
      const record = db.customers.find(item => item.id === customer.id && item.tenantId === customer.tenantId)
      if (!record || record.credential?.hash !== customer.credential?.hash) return 'Account details changed. Reopen your profile and try again.'
      record.credential = credential
    })
  },
  placeOrder(tenantId: string, customerId: string, details: {
    name: string; mobile: string; address: Address; instructions: string; notes: string; saveAddress: boolean
    coupon?: Pick<OrderCoupon, 'code' | 'amount'>
  }) {
    const id = 'DB-' + makeId().toUpperCase()
    const session = store.getState().sessions['customer:' + tenantId]
    if (session?.role !== 'customer' || session.id !== customerId) return { id, error: 'Sign in to place an order.' }
    if (!required.safeParse(details.name).success || !mobile.safeParse(details.mobile).success || !addressSchema.safeParse(details.address).success) {
      return { id, error: 'Check your customer and delivery details.' }
    }
    const error = transact(db => {
      const tenant = db.tenants.find(item => item.id === tenantId && takingOrders(item))
      const customer = db.customers.find(item => item.id === customerId && item.tenantId === tenantId)
      if (!tenant || !customer) return 'This store or customer account is unavailable.'
      if (!activeDeliveryZones(tenant).length) return deliveryUnavailable
      if (!deliveryRule(tenant, details.address)) return 'This store does not deliver to this area, city and PIN.'
      const key = cartKey(tenantId, customerId)
      const cart = db.carts[key] ?? []
      if (!cart.length) return 'Your cart is empty.'
      for (const line of cart) {
        const problem = validateLine(db, tenantId, line, cart)
        if (problem) return problem
      }
      const { items, subtotal, discount, delivery, total, merchandise, minimum } = summarize(db, tenant, cart, details.address)
      if (merchandise < minimum) return 'Your basket is below the minimum order amount.'
      let coupon: OrderCoupon | undefined
      if (details.coupon) {
        const quote = quoteCoupon(db, tenant, details.coupon.code, merchandise)
        if ('error' in quote) return quote.error
        if (quote.coupon.amount !== details.coupon.amount) return 'The coupon discount changed. Review the order summary and try again.'
        coupon = quote.coupon
      }
      const order: Order = {
        id, tenantId, customerId, name: details.name, mobile: details.mobile, address: details.address,
        instructions: details.instructions, notes: details.notes, items, subtotal, discount, delivery,
        coupon, total: round(total - (coupon?.amount ?? 0)),
        status: 'Order received', payment: 'Cash on Delivery', date: new Date().toISOString(),
      }
      for (const line of cart) {
        const found = resolveLine(db, tenantId, line)!
        const remaining = adjustStock(found.variant.stock, -stockUsed(line))
        db.stock.unshift(stockEvent(found.product, found.variant, found.variant.stock, remaining, 'Order ' + id))
        found.variant.stock = remaining
      }
      if (details.saveAddress && !customer.addresses.some(item => item.id === details.address.id)) customer.addresses.push(details.address)
      db.orders.unshift(order)
      db.carts[key] = []
    })
    return { id, error }
  },
  updateOrder(tenantId: string, orderId: string, status: OrderStatus) {
    return orderTransaction(tenantId, orderId, db => {
      const tenant = shopAdminTenant(db, store.getState().sessions['shop-admin'])
      if (!tenant || tenant.id !== tenantId || !hasShopAccess(tenant, 'orders')) return 'You do not have access to update orders for this store.'
      const order = db.orders.find(item => item.tenantId === tenantId && item.id === orderId)
      if (!order) return 'This order is unavailable.'
      if (currentOrderStatus(order.status) === status) return
      if (!nextOrderStatuses(order.status).includes(status)) return 'This order cannot move to that status.'
      if (status === 'Cancelled') return cancelOrder(db, order)
      order.status = status
    })
  },
  cancelCustomerOrder(tenantId: string, orderId: string) {
    return orderTransaction(tenantId, orderId, db => {
      const session = store.getState().sessions['customer:' + tenantId]
      if (session?.role !== 'customer' || !db.customers.some(item => item.tenantId === tenantId && item.id === session.id)) return 'Sign in to cancel an order.'
      const order = db.orders.find(item => item.tenantId === tenantId && item.id === orderId && item.customerId === session.id)
      if (!order) return 'This order is unavailable.'
      if (currentOrderStatus(order.status) === 'Cancelled') return
      if (!canCustomerCancel(order.status)) return 'This order can no longer be cancelled online.'
      return cancelOrder(db, order)
    })
  },
  saveSuperSettings(settings: { name: string; email: string }) {
    return transact(db => { db.superSettings = settings })
  },
}

function stockEvent(product: Product, variant: Variant, from: number, to: number, reason: string) {
  return { id: makeId(), tenantId: product.tenantId, product: product.name, pack: packLabel(variant), from, to, reason, date: new Date().toISOString() }
}
