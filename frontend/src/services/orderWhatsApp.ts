import type { Order, Tenant } from '../types/domain'
import { money } from '../utils/format'
import { mobile } from '../validations/forms'
import { addressLabel } from './commerce'

export function whatsAppChatUrl(phone: string, message = '') {
  const number = mobile.safeParse(phone)
  if (number.success) return `https://wa.me/91${number.data}${message ? '?text=' + encodeURIComponent(message) : ''}`
}

export function orderWhatsAppMessage(order: Order, tenant: Tenant,
  t: (text: string, values?: Record<string, string | number>) => string,
  name: (item: { name: string; nameTe?: string }) => string) {
  return [
    name(tenant), t('Order {id}', { id: order.id }), '', order.name + ' · ' + order.mobile, '',
    ...order.items.map((item, index) => {
      const quantity = item.weightGrams === undefined ? String(item.quantity) : t(item.pack)
      const itemName = item.weightGrams === undefined ? `${name(item)} (${t(item.pack)})` : name(item)
      return t('{number}. {item} | Qty: {quantity} | Price: {price} | Total: {total}', {
        number: index + 1, item: itemName, quantity, price: money(item.price), total: money(item.price * item.quantity),
      })
    }),
    '', t('Subtotal') + ' ' + money(order.subtotal - order.discount),
    ...(order.coupon ? [t('Coupon {code}', { code: order.coupon.code }) + ' −' + money(order.coupon.amount)] : []),
    t('Delivery') + ' ' + money(order.delivery), t('Total') + ' ' + money(order.total),
    t('Delivery address') + ' ' + addressLabel(order.address), t('Delivery instructions') + ' ' + (order.instructions || t('None')), t('Order notes') + ' ' + (order.notes || t('None')),
  ].join('\n')
}
