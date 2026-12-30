import type { ShopModule } from '../constants/shopAccess'
import type { StoreThemeId } from '../constants/storeThemes'

export const units = ['Kg', 'Gram', 'Litre', 'Millilitre', 'Piece', 'Packet', 'Bottle', 'Box', 'Dozen'] as const
export const statuses = ['Order received', 'Packed', 'Delivery partner assigned', 'Out for Delivery', 'Delivered', 'Delivery failed', 'Cancelled'] as const
export type OrderStatus = typeof statuses[number]
type SavedOrderStatus = OrderStatus | 'Pending' | 'Confirmed' | 'Packing'
export function currentOrderStatus(status: SavedOrderStatus): OrderStatus {
  if (status === 'Pending' || status === 'Confirmed') return 'Order received'
  if (status === 'Packing') return 'Packed'
  return status
}
const orderTransitions: Record<OrderStatus, OrderStatus[]> = {
  'Order received': ['Packed', 'Cancelled'],
  Packed: ['Delivery partner assigned', 'Cancelled'],
  'Delivery partner assigned': ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['Delivered', 'Delivery failed'],
  'Delivery failed': ['Out for Delivery', 'Cancelled'],
  Delivered: [],
  Cancelled: [],
}
export const nextOrderStatuses = (status: SavedOrderStatus) => orderTransitions[currentOrderStatus(status)]
export const canCustomerCancel = (status: SavedOrderStatus) =>
  ['Order received', 'Packed', 'Delivery partner assigned'].includes(currentOrderStatus(status))

export type Role = 'super-admin' | 'shop-admin' | 'customer'
export type PasswordCredential = { salt: string; hash: string }
export type DeliveryLocation = Pick<Address, 'area' | 'city' | 'pin'>
export type DeliveryRule = DeliveryLocation & { delivery: number; minimum: number; active?: boolean }
export type Availability = 'automatic' | 'open' | 'closed'
export type Tenant = {
  id: string; slug: string; name: string; owner: string; mobile: string; email: string; whatsapp: string
  address: string; logo: string; username: string; active: boolean; available: boolean
  delivery: number; minimum: number; freeAbove: number; hours: string
  banner?: string; deliveryAreas?: string[]; deliveryRules?: DeliveryRule[]; availability?: Availability; adminEnabled?: boolean; adminRevision?: string
  nameTe?: string
  adminModules?: ShopModule[]; adminCredential?: PasswordCredential
  theme?: StoreThemeId; previousTheme?: StoreThemeId
  createdAt?: string
}
export type Category = { id: string; tenantId: string; name: string; nameTe?: string; subcategories: string[]; subcategoriesTe?: string[]; active: boolean; sort: number; image?: string; archived?: boolean }
export const stockOverrides = ['In stock', 'Low stock', 'Out of stock'] as const
export type Variant = { id: string; size: string; unit: typeof units[number]; mrp: number; price: number; stock: number; stockOverride?: typeof stockOverrides[number]; archived?: boolean }
export type Product = {
  id: string; tenantId: string; name: string; description: string; brand: string; sku: string
  categoryId: string; subcategory: string; image: string; min: number; max: number; low: number
  active: boolean; featured: boolean; variants: Variant[]
  customWeightMinGrams?: number | null
  nameTe?: string; descriptionTe?: string
  images?: string[]; archived?: boolean; createdAt?: string
}
export type Address = { id: string; house: string; street: string; landmark: string; area: string; city: string; state: string; pin: string }
export type Customer = { id: string; tenantId: string; name: string; mobile: string; email: string; addresses: Address[]; credential?: PasswordCredential }
export type CartItem = { productId: string; variantId: string; quantity: number; weightGrams?: number }
export type Intent = CartItem & { tenantId: string; destination: 'cart' | 'shop' | 'checkout'; returnTo?: string }
export type Session = { role: Role; id: string; tenantId?: string; remember?: boolean; accessRevision?: string }
export type OrderItem = CartItem & { name: string; nameTe?: string; pack: string; price: number; mrp: number }
export type Coupon = { id: string; tenantId: string; name: string; code: string; kind: 'percentage' | 'fixed'; value: number; active: boolean }
export type OrderCoupon = Pick<Coupon, 'code' | 'name'> & { amount: number }
export type Order = {
  id: string; tenantId: string; customerId: string; name: string; mobile: string; address: Address
  instructions: string; notes: string; items: OrderItem[]; subtotal: number; discount: number
  coupon?: OrderCoupon
  delivery: number; total: number; status: SavedOrderStatus; payment: 'Cash on Delivery'; date: string
}
export type ProductReview = {
  id: string; tenantId: string; productId: string; customerId: string; orderId: string
  authorName: string; rating: number; text: string; images: string[]; updatedAt: string
}
export type StockEvent = { id: string; tenantId: string; product: string; pack: string; from: number; to: number; date: string; reason?: string }
export type Database = {
  tenants: Tenant[]; categories: Category[]; products: Product[]; customers: Customer[]; orders: Order[]
  stock: StockEvent[]; carts: Record<string, CartItem[]>; intents: Record<string, Intent>
  superSettings: { name: string; email: string }
  coupons?: Coupon[]
  reviews?: ProductReview[]
  wishlists?: Record<string, string[]>
  demoPhotoCount?: number
}
