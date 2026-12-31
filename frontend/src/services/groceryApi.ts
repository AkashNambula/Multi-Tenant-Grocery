import type { Address, CartItem, Category, Coupon, Database, DeliveryRule, Intent, Order, OrderStatus, Product, Session, Tenant, Variant } from '../types/domain'
import type { StoreThemeId } from '../constants/storeThemes'
import { reviewSchema, type ReviewInput } from './reviews'
import { makeId } from '../utils/format'
import { store } from '../store'
import { acceptCredentials, api, ApiError, forgetCredentials, restoreCredentials, type Scope } from './apiClient'
import { errorMessage, refreshWorkspace, storePath, workspaceUpdates } from './workspace'
import { previewProductImport } from './productImport'

const platform: Scope = { role: 'super-admin' }
type LoginResult = { accessToken: string; session: Session; slug?: string }
type Role = Scope['role']
type Checkout = {
  name: string; mobile: string; address: Address; instructions: string; notes: string;
  saveAddress: boolean; couponCode?: string; requestId: string;
}
export type Quote = {
  items: Order['items']; subtotal: number; merchandise: number; discount: number; delivery: number;
  total: number; minimum: number; eligible: boolean; coupon: Order['coupon'] | null;
}

export function shopAdminTenant(db: Database, session?: Session) {
  return db.tenants.find(item => session?.role === 'shop-admin' && item.id === session.tenantId && item.active && item.adminEnabled !== false)
}

export function tenantScope(tenantId: string, role: Role): Scope {
  if (role === 'super-admin') return platform
  const slug = store.getState().db.tenants.find(item => item.id === tenantId)?.slug
  if (!slug) throw new ApiError(404, 'Store unavailable.')
  return { role, slug }
}

function route(id: string, role: 'shop-admin' | 'customer') {
  const scope = tenantScope(id, role)
  return { scope, path: storePath(scope.slug!) + (role === 'shop-admin' ? '/admin' : '') }
}

async function change<T>(run: () => Promise<T>, sync = true): Promise<{ error: string; data?: T }> {
  try {
    const data = await run()
    if (sync) {
      await refreshWorkspace()
      workspaceUpdates?.postMessage('changed')
    }
    return { error: '', data }
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 410].includes(error.status)) await refreshWorkspace()
    return { error: errorMessage(error) }
  }
}

const line = ({ productId, variantId, quantity, weightGrams }: CartItem) => ({ productId, variantId, quantity, weightGrams })
const productBody = ({ tenantId: _tenant, image, images, archived: _archive, createdAt: _created, variants, ...item }: Product,
  original?: Product) => ({
  ...item, images: images ?? (image ? [image] : []),
  variants: variants.filter(variant => !variant.archived).map(({ archived: _archived, ...pack }) => pack),
  originalStock: Object.fromEntries(original?.variants.map(pack => [pack.id, pack.stock]) ?? []),
})
const categoryBody = ({ tenantId: _tenant, archived: _archived, ...item }: Category) => item

async function shopChange(id: string, path: string, method: string, body?: unknown) {
  return (await change(() => {
    const target = route(id, 'shop-admin')
    return api(target.path + path, { method, body, scope: target.scope })
  })).error
}

async function customerChange(id: string, path: string, method: string, body?: unknown) {
  return (await change(() => {
    const target = route(id, 'customer')
    return api(target.path + path, { method, body, scope: target.scope })
  })).error
}

async function platformChange(path: string, method: string, body?: unknown) {
  return (await change(() => api('/platform' + path, { method, body, scope: platform }))).error
}

export async function signIn(scope: Scope, identifier: string, password: string, remember = false) {
  return change(async () => {
    const result = await api<LoginResult>('/auth/login', { method: 'POST', body: { ...scope, identifier, password, remember } })
    acceptCredentials(scope, result)
    return result.session
  })
}

export type Registration = { name: string; mobile: string; email: string; password: string }
export async function register(tenantId: string, values: Registration) {
  return change(async () => {
    const scope = tenantScope(tenantId, 'customer')
    const result = await api<LoginResult>('/auth/' + scope.slug + '/register', { method: 'POST', body: values })
    acceptCredentials(scope, result)
    return result.session
  })
}

export async function requestOtp(scope: Scope, email: string): Promise<{ error: string; retryAfter?: number }> {
  try {
    const result = await api<{ retryAfter: number }>('/auth/otp/request', { method: 'POST', body: { ...scope, email } })
    return { error: '', retryAfter: result.retryAfter }
  } catch (error) {
    return { error: errorMessage(error), retryAfter: error instanceof ApiError ? error.retryAfter : undefined }
  }
}

export function verifyOtp(scope: Scope, email: string, code: string) {
  return change(() => api<{ token: string }>('/auth/otp/verify', {
    method: 'POST', body: { ...scope, email, code },
  }), false)
}

export function resetPassword(scope: Scope, email: string, token: string, password: string, confirm: string) {
  return change(async () => {
    await api('/auth/password/reset', { method: 'POST', body: { ...scope, email, token, password, confirm } })
    await restoreCredentials(scope, true).catch(() => forgetCredentials(scope))
  })
}

export async function signOut(scope: Scope) {
  const result = await change(async () => {
    await api('/auth/logout', { method: 'POST', body: scope })
    forgetCredentials(scope)
  })
  return result.error
}

export const groceryApi = {
  toggleWishlist(tenantId: string, productId: string) {
    const session = store.getState().sessions['customer:' + tenantId]
    const saved = store.getState().db.wishlists?.[tenantId + '::' + (session?.id ?? 'guest')]?.includes(productId)
    return customerChange(tenantId, '/wishlist/' + productId, 'PUT', { saved: !saved })
  },
  saveProductReview(tenantId: string, orderId: string, productId: string, values: ReviewInput) {
    const parsed = reviewSchema.safeParse(values)
    if (!parsed.success) return Promise.resolve(parsed.error.issues[0].message)
    return customerChange(tenantId, '/reviews/' + productId, 'PUT', { ...values, orderId })
  },
  saveCoupon(tenantId: string, values: Omit<Coupon, 'id' | 'tenantId'>, id?: string) {
    return shopChange(tenantId, '/coupons' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', values)
  },
  saveTenant(tenant: Tenant, password?: string) {
    const { previousTheme: _previous, createdAt: _created, deliveryAreas: _areas,
      deliveryRules: _rules, ...values } = tenant
    return platformChange('/stores/' + tenant.id, 'PUT', { ...values, password: password || undefined })
  },
  changeStoreTheme(tenantId: string, expected: StoreThemeId, next: StoreThemeId | 'undo') {
    return platformChange('/stores/' + tenantId + '/theme', 'PATCH', { expected, next })
  },
  setStoreActive(tenantId: string, active: boolean) {
    return platformChange('/stores/' + tenantId + '/activation', 'PATCH', { active })
  },
  saveRecoveryEmail(email: string) {
    return platformChange('/recovery-email', 'PATCH', { email })
  },
  importProducts(tenantId: string, csv: string) {
    const preview = previewProductImport(store.getState().db, tenantId, csv)
    if (!preview.rows || !preview.products) return Promise.resolve(preview.error || 'The CSV is invalid.')
    const invalid = preview.rows.find(row => row.errors.length)
    if (invalid) return Promise.resolve('Row ' + invalid.row + ': ' + invalid.errors[0])
    return shopChange(tenantId, '/product-import', 'POST', {
      products: preview.products.map(item => productBody({ ...item, id: makeId(), tenantId,
        variants: item.variants.map(pack => ({ ...pack, id: makeId() })) })),
    })
  },
  saveProduct(product: Product, original?: Product) {
    return shopChange(product.tenantId, '/products/' + product.id, 'PUT', productBody(product, original))
  },
  setProductActive(tenantId: string, productId: string, active: boolean) {
    return shopChange(tenantId, '/products/' + productId + '/activation', 'PATCH', { active })
  },
  saveStoreSettings(tenantId: string, settings: Partial<Pick<Tenant, 'name' | 'nameTe' | 'mobile' | 'email' | 'whatsapp' | 'address' |
    'logo' | 'banner' | 'delivery' | 'minimum' | 'freeAbove' | 'hours' | 'available' | 'availability'>>) {
    return shopChange(tenantId, '/settings', 'PATCH', settings)
  },
  updateDeliveryZone(tenantId: string, original: string | undefined, values?: DeliveryRule) {
    return shopChange(tenantId, '/zones', 'PATCH', { original, values })
  },
  archiveProduct(product: Product) {
    return shopChange(product.tenantId, '/products/' + product.id, 'DELETE')
  },
  saveCategory(category: Category) {
    return shopChange(category.tenantId, '/categories/' + category.id, 'PUT', categoryBody(category))
  },
  archiveCategory(category: Category) {
    return shopChange(category.tenantId, '/categories/' + category.id, 'DELETE')
  },
  updateStockStatus(tenantId: string, productId: string, variantId: string, status: Variant['stockOverride']) {
    return shopChange(tenantId, '/products/' + productId + '/variants/' + variantId + '/stock-status', 'PATCH', { status })
  },
  updateStock(tenantId: string, productId: string, variantId: string, stock: number, reason: string) {
    return shopChange(tenantId, '/products/' + productId + '/variants/' + variantId + '/stock', 'PATCH', { stock, reason })
  },
  addToCart(intent: Intent, actionId: string = makeId()) {
    return customerChange(intent.tenantId, '/cart/items', 'POST', { line: line(intent), actionId })
  },
  updateCart(tenantId: string, original: CartItem, next?: CartItem) {
    return customerChange(tenantId, '/cart/items', 'PATCH', { original: line(original), next: next && line(next) })
  },
  async reorder(tenantId: string, orderId: string) {
    const { data, error } = await change(() => {
      const target = route(tenantId, 'customer')
      return api<{ skipped: string[]; error: string }>(target.path + '/orders/' + orderId + '/reorder',
        { method: 'POST', scope: target.scope })
    })
    return { error: error || data?.error || '', skipped: data?.skipped ?? [] }
  },
  saveCustomer(tenantId: string, profile: { name: string; mobile: string; email: string; addresses: Address[] }) {
    const { name, mobile, email, addresses } = profile
    return customerChange(tenantId, '/profile', 'PUT', { name, mobile, email, addresses })
  },
  async changePassword(scope: Scope, current: string, next: string) {
    return (await change(async () => {
      const result = await api<LoginResult>('/auth/password', { method: 'POST', body: { current, next }, scope })
      acceptCredentials(scope, result)
    })).error
  },
  quote(tenantId: string, location?: { area: string; city: string; pin: string }, couponCode?: string) {
    return change(() => {
      const target = route(tenantId, 'customer')
      return api<Quote>(target.path + '/checkout/quote', { method: 'POST', scope: target.scope, body: { location, couponCode } })
    }, false)
  },
  placeOrder(tenantId: string, details: Checkout) {
    return change(() => {
      const target = route(tenantId, 'customer')
      return api<{ id: string; order: Order }>(target.path + '/checkout', { method: 'POST', scope: target.scope, body: details })
    })
  },
  updateOrder(tenantId: string, orderId: string, status: OrderStatus) {
    return shopChange(tenantId, '/orders/' + orderId + '/status', 'PATCH', { status })
  },
  cancelCustomerOrder(tenantId: string, orderId: string) {
    return customerChange(tenantId, '/orders/' + orderId + '/cancel', 'POST')
  },
  saveSuperSettings(settings: { name: string; email: string }) {
    return platformChange('/settings', 'PUT', settings)
  },
  report(tenantId: string, days: number) {
    const target = route(tenantId, 'shop-admin')
    return api<{
      placed: number; delivered: number; sales: number; daily: { date: string; sales: number }[];
      outcomes: Partial<Record<OrderStatus, number>>; products: { name: string; nameTe?: string; total: number }[];
    }>(target.path + '/reports?days=' + days, { scope: target.scope })
  },
}
