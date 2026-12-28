import { useCatalogText, useLanguage, useTranslation } from './Language'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge, Dialog, Empty, PageHead, Problem } from './ui'
import { Table } from '../tables/Table'
import { dateLabel, money } from '../../utils/format'
import { addressLabel, lineKey, paymentStatus } from '../../services/commerce'
import { statuses, type Order } from '../../types/domain'
import { mockApi } from '../../services/mockApi'
import { toast, useDb, useTenant } from '../../hooks/useApp'

export function OrderStatusBadge({ order }: { order: Order }) {
  return <Badge tone={order.status === 'Cancelled' ? 'red' : order.status === 'Delivered' ? 'green' : order.status === 'Pending' ? 'amber' : 'gray'}>{order.status}</Badge>
}
export function OrdersTable({ orders, link, showCustomer = true }: { orders: Order[]; link: (order: Order) => string; showCustomer?: boolean }) {
  const t = useTranslation()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  return <Table rows={orders} getKey={order => order.id} empty={t("No orders yet")} columns={[
    { title: 'Order', cell: order => <Link className="text-link" to={link(order)}>{order.id}</Link> },
    ...(showCustomer ? [{ title: 'Customer', cell: (order: Order) => order.name }] : []),
    { title: 'Date', cell: order => dateLabel(order.date, locale) }, { title: 'Total', cell: order => money(order.total) },
    { title: 'Status', cell: order => <OrderStatusBadge order={order}/> },
  ]}/>
}
export function OrderSummary({ order }: { order: Order }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  return <div className="order-grid">
    <section className="panel"><h2>{t("Items ordered")}</h2><div className="list-lines">{order.items.map(item => <div key={lineKey(item)} className="between"><div><strong>{name(item)}</strong><p className="muted">{t(item.pack)}{item.weightGrams === undefined && ' · ' + t('Qty {quantity}', { quantity: item.quantity })}</p></div><strong>{money(item.price * item.quantity)}</strong></div>)}</div>
      <div className="total-lines"><div className="between"><span>{t("MRP subtotal")}</span><span>{money(order.subtotal)}</span></div><div className="between"><span>{t("Discount")}</span><span>−{money(order.discount)}</span></div>
        {order.coupon && <div className="between"><span>{t('Coupon {code}', { code: order.coupon.code })}</span><span>−{money(order.coupon.amount)}</span></div>}
        <div className="between"><span>{t("Delivery")}</span><span>{money(order.delivery)}</span></div><div className="between total"><strong>{t("Total")}</strong><strong>{money(order.total)}</strong></div></div>
    </section>
    <section className="panel"><h2>{t("Delivery & payment")}</h2><p><strong>{order.name}</strong><br/>{order.mobile}</p><p>{addressLabel(order.address)}</p>
      {order.instructions && <p>{t('Delivery instructions')} · {order.instructions}</p>}{order.notes && <p>{t('Order notes')} · {order.notes}</p>}
      <p>{t(order.payment)} · {t(paymentStatus(order))}</p><p className="muted">{t('Placed {date}', { date: dateLabel(order.date, locale) })}</p><OrderStatusBadge order={order}/>
    </section>
  </div>
}
export function AdminOrderDetail() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const { orderId } = useParams()
  const db = useDb()
  const tenant = useTenant()
  const [cancel, setCancel] = useState(false)
  const [problem, setProblem] = useState('')
  const order = db.orders.find(item => item.id === orderId && item.tenantId === tenant.id)
  if (!order) return <Empty title={t("Order unavailable")}/>
  return <><PageHead title={order.id} detail={name(tenant)}>
    {order.status !== 'Cancelled' && order.status !== 'Delivered' && <div className="row"><label className="field"><span>{t("Order status")}</span><select value={order.status} onChange={event => {
      const error = mockApi.updateOrder(order.tenantId, order.id, event.target.value as Order['status'])
      toast(error || 'Order status updated')
    }}>{statuses.filter(status => status !== 'Cancelled').map(status => <option value={status} key={status}>{t(status)}</option>)}</select></label>
    <button className="btn danger" onClick={() => { setProblem(''); setCancel(true) }}>{t("Cancel order")}</button></div>}
  </PageHead><OrderSummary order={order}/>
    {cancel && <Dialog title={t("Cancel order?")} close={() => setCancel(false)}><p>{t('Cancel {id} and return its quantities to inventory.', { id: order.id })}</p><Problem>{problem}</Problem>
      <button className="btn danger" onClick={() => {
        const error = mockApi.updateOrder(order.tenantId, order.id, 'Cancelled')
        if (error) { setProblem(error); return }
        setCancel(false)
        toast('Order cancelled')
      }}>{t("Confirm cancellation")}</button>
    </Dialog>}</>
}
