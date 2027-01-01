import { useCatalogText, useLanguage, useTranslation } from './Language'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge, Dialog, Empty, PageHead, Problem } from './ui'
import { Table } from '../tables/Table'
import { dateLabel, money } from '../../utils/format'
import { addressLabel, lineKey, paymentStatus } from '../../services/commerce'
import { canCustomerCancel, currentOrderStatus, nextOrderStatuses, type Order, type OrderStatus } from '../../types/domain'
import { groceryApi } from '../../services/groceryApi'
import { toast, useDb, useTenant } from '../../hooks/useApp'

const orderStatusTone = (status: OrderStatus) =>
  status === 'Cancelled' || status === 'Delivery failed' ? 'red' : status === 'Delivered' ? 'green' : status === 'Order received' ? 'amber' : 'gray'

export function OrderStatusBadge({ order }: { order: Order }) {
  const status = currentOrderStatus(order.status)
  return <Badge tone={orderStatusTone(status)}>{status}</Badge>
}

function OrderStatusEditor({ order, detail = false }: { order: Order; detail?: boolean }) {
  const t = useTranslation()
  const [cancel, setCancel] = useState(false)
  const status = currentOrderStatus(order.status)
  const nextStatuses = nextOrderStatuses(status)
  if (!nextStatuses.length) return detail ? null : <OrderStatusBadge order={order}/>
  const confirmCancel = () => setCancel(true)
  return <div className="row">
    <select className={'badge status-select badge-' + orderStatusTone(status)}
      aria-label={detail ? t("Order status") : t('Order status for {id}', { id: order.id })}
      value={status} onChange={async event => {
        const next = nextStatuses.find(item => item === event.target.value)
        if (next === 'Cancelled') confirmCancel()
        else if (next) {
          const error = await groceryApi.updateOrder(order.tenantId, order.id, next)
          toast(error || 'Order status updated', error ? 'error' : undefined)
        }
      }}>
      {[status, ...nextStatuses.filter(item => !detail || item !== 'Cancelled')].map(item =>
        <option key={item} value={item} className={'badge-' + orderStatusTone(item)}>{t(item)}</option>)}
    </select>
    {detail && nextStatuses.includes('Cancelled') && <button className="btn danger" onClick={confirmCancel}>{t("Cancel order")}</button>}
    {cancel && <CancelOrderDialog order={order} close={() => setCancel(false)}/>}
  </div>
}

export function CustomerCancelOrder({ order }: { order: Order }) {
  const t = useTranslation()
  const [cancel, setCancel] = useState(false)
  if (!canCustomerCancel(order.status)) return null
  return <><button className="btn danger" onClick={() => setCancel(true)}>{t("Cancel order")}</button>
    {cancel && <CancelOrderDialog order={order} close={() => setCancel(false)} customer/>}</>
}

function CancelOrderDialog({ order, close, customer = false }: { order: Order; close: () => void; customer?: boolean }) {
  const t = useTranslation()
  const [problem, setProblem] = useState('')
  const [pending, setPending] = useState(false)
  return <Dialog title={t("Cancel order?")} close={close}>
    <p>{t('Cancel {id} and return its quantities to inventory.', { id: order.id })}</p><Problem>{problem}</Problem>
    <button className="btn danger" disabled={pending} onClick={async () => {
      setPending(true)
      const error = await (customer ? groceryApi.cancelCustomerOrder(order.tenantId, order.id)
        : groceryApi.updateOrder(order.tenantId, order.id, 'Cancelled'))
      if (error) { setProblem(error); setPending(false); return }
      close()
      toast('Order cancelled', 'destructive')
    }}>{t("Confirm cancellation")}</button>
  </Dialog>
}

export function OrdersTable({ orders, link, showCustomer = true, editStatus = false }: {
  orders: Order[]; link: (order: Order) => string; showCustomer?: boolean; editStatus?: boolean
}) {
  const t = useTranslation()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  return <Table mobileCards rows={orders} getKey={order => order.id} empty={t("No orders yet")} columns={[
    { title: 'Order', cell: order => <Link className="text-link" to={link(order)}>{order.id}</Link> },
    ...(showCustomer ? [{ title: 'Customer', cell: (order: Order) => order.name }] : []),
    { title: 'Date', cell: order => dateLabel(order.date, locale) }, { title: 'Total', cell: order => money(order.total) },
    { title: 'Status', cell: order => editStatus ? <OrderStatusEditor order={order}/> : <OrderStatusBadge order={order}/> },
  ]}/>
}
export function OrderSummary({ order, customer = false }: { order: Order; customer?: boolean }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  return <div className={customer ? "order-grid customer-order-summary" : "order-grid"}>
    <section className="panel"><h2>{t("Items ordered")}</h2><div className="list-lines">{order.items.map(item => <div key={lineKey(item)} className="between"><div><strong>{name(item)}</strong><p className="muted">{t(item.pack)}{item.weightGrams === undefined && ' · ' + t('Qty {quantity}', { quantity: item.quantity })}</p></div><strong>{money(item.price * item.quantity)}</strong></div>)}</div>
      <div className="total-lines"><div className="between"><span>{t("MRP subtotal")}</span><span>{money(order.subtotal)}</span></div><div className="between"><span>{t("Discount")}</span><span>−{money(order.discount)}</span></div>
        {order.coupon && <div className="between"><span>{t('Coupon {code}', { code: order.coupon.code })}</span><span>−{money(order.coupon.amount)}</span></div>}
        <div className="between"><span>{t("Delivery")}</span><span>{money(order.delivery)}</span></div><div className="between total"><strong>{t("Total")}</strong><strong>{money(order.total)}</strong></div></div>
    </section>
    <section className="panel customer-order-delivery"><h2>{t(customer ? "Delivery address" : "Delivery & payment")}</h2><p><strong>{order.name}</strong><br/>{order.mobile}</p><p>{addressLabel(order.address)}</p>
      {order.instructions && <p>{t('Delivery instructions')} · {order.instructions}</p>}{order.notes && <p>{t('Order notes')} · {order.notes}</p>}
      <div className={customer ? "customer-order-payment" : undefined}>{customer && <h3>{t("Payment")}</h3>}<p>{t(order.payment)} · {t(paymentStatus(order))}</p>{!customer && <><p className="muted">{t('Placed {date}', { date: dateLabel(order.date, locale) })}</p><OrderStatusBadge order={order}/></>}</div>
      {order.history && order.history.length > 1 && <ol className="list-lines order-tracking" aria-label={t('Order tracking')}>
        {order.history.map((entry, index, history) => <li className="between" key={entry.date + index}
          aria-current={index === history.length - 1 ? 'step' : undefined}>
          <span>{t(entry.status)}</span><small>{dateLabel(entry.date, locale)}</small>
        </li>)}
      </ol>}
    </section>
  </div>
}
export function AdminOrderDetail() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const { orderId } = useParams()
  const db = useDb()
  const tenant = useTenant()
  const order = db.orders.find(item => item.id === orderId && item.tenantId === tenant.id)
  if (!order) return <Empty title={t("Order unavailable")}/>
  return <><PageHead title={order.id} detail={name(tenant)}><OrderStatusEditor key={order.id} order={order} detail/></PageHead>
    <OrderSummary order={order}/></>
}
