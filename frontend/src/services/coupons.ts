import { z } from 'zod'
import { hasShopAccess } from '../constants/shopAccess'
import type { Database, OrderCoupon, Tenant } from '../types/domain'
import { round } from '../utils/format'

export const normalizeCouponCode = (code: string) => code.trim().toUpperCase()

export const couponSchema = z.object({
  name: z.string().trim().min(1, 'This field is required.').max(80),
  code: z.string().transform(normalizeCouponCode).pipe(
    z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/, 'Use up to 32 letters, numbers, hyphens or underscores. Start with a letter or number.')),
  kind: z.enum(['percentage', 'fixed']),
  value: z.number('Enter a discount amount.').positive('Enter a discount greater than zero.').max(1_000_000)
    .refine(value => round(value) === value, 'Use at most two decimal places.'),
  active: z.boolean(),
}).refine(values => values.kind !== 'percentage' || values.value <= 100, {
  path: ['value'], message: 'A percentage discount cannot exceed 100%.',
})

export function quoteCoupon(db: Database, tenant: Tenant, code: string, merchandise: number): { coupon: OrderCoupon } | { error: string } {
  if (!hasShopAccess(tenant, 'coupons')) return { error: 'Coupons are unavailable at this store.' }
  const normalized = normalizeCouponCode(code)
  const coupon = db.coupons?.find(item => item.tenantId === tenant.id && item.active && item.code === normalized)
  if (!coupon) return { error: 'This coupon code is invalid or inactive.' }
  const discount = coupon.kind === 'percentage' ? merchandise * coupon.value / 100 : coupon.value
  const amount = round(Math.min(merchandise, discount))
  if (amount <= 0) return { error: 'This coupon does not reduce your current total.' }
  return { coupon: { code: coupon.code, name: coupon.name, amount } }
}
