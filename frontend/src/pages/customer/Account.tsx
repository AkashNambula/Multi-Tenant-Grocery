import { useCatalogText, useLanguage, useTranslation } from '../../components/common/Language'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, CheckCircle2, LockKeyhole, LogOut, MapPin, MessageCircle, Package, UserRound } from 'lucide-react'
import { z } from 'zod'
import { Dialog, Empty, PageHead, Problem } from '../../components/common/ui'
import { CustomerCancelOrder, OrderStatusBadge, OrderSummary } from '../../components/common/Orders'
import { DataForm } from '../../components/forms/Fields'
import { toast, useDb, useSession, useTenant } from '../../hooks/useApp'
import { addressLabel } from '../../services/commerce'
import { groceryApi, tenantScope } from '../../services/groceryApi'
import { orderWhatsAppMessage, whatsAppChatUrl } from '../../services/orderWhatsApp'
import { currentOrderStatus } from '../../types/domain'
import type { Address, Order } from '../../types/domain'
import { dateLabel, makeId, money } from '../../utils/format'
import { addressFields, addressSchema, blankAddress, customerEmail, mobile, password, required } from '../../validations/forms'
import { OrderReviews } from './OrderReviews'
import { useTenantSite } from '../../context/TenantSite'
import { joinRoute } from '../../services/tenantUrls'

function useAccount() {
  const tenant = useTenant()
  const db = useDb()
  const key = 'customer:' + tenant.id
  const session = useSession(key)
  const customer = db.customers.find(item => item.tenantId === tenant.id && item.id === session?.id)!
  const orders = db.orders.filter(item => item.tenantId === tenant.id && item.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date))
  const { customerBase: base } = useTenantSite()
  return { tenant, customer, orders, base }
}
function AccountShell({ customerName, title, action, children }: { customerName: string; title: string; action?: ReactNode; children: ReactNode }) {
  const t = useTranslation()
  const { customerBase: base } = useTenantSite()
  const navigate = useNavigate()
  const initials = customerName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase()
  return <div className="account-layout">
    <aside className="account-sidebar panel">
      <div className="account-identity"><span className="account-avatar" aria-hidden="true">{initials || <UserRound size={20}/>}</span>
        <div><span>{t('My account')}</span><strong>{customerName}</strong></div></div>
      <nav className="account-nav" aria-label={t('My account')}>
        <NavLink to={base + '/profile'}><UserRound size={18} aria-hidden="true"/>{t('My profile')}</NavLink>
        <NavLink to={base + '/my-orders'}><Package size={18} aria-hidden="true"/>{t('Orders')}</NavLink>
        <NavLink to={base + '/addresses'}><MapPin size={18} aria-hidden="true"/>{t('Saved addresses')}</NavLink>
        <button type="button" onClick={() => navigate(base + '/logout', { replace: true })}><LogOut size={18} aria-hidden="true"/>{t('Sign out')}</button>
      </nav>
    </aside>
    <div className="account-content"><PageHead title={title}>{action}</PageHead>{children}</div>
  </div>
}
const profileSchema = z.object({ name: required, mobile, email: customerEmail })
const passwordSchema = z.object({ current: z.string().min(1, 'This field is required.'), next: password, confirm: password })
  .refine(values => values.next === values.confirm, { path: ['confirm'], message: 'Passwords must match.' })
export function Profile() {
  const t = useTranslation()
  const { customer, base } = useAccount()
  const [params, setParams] = useSearchParams()
  const changingPassword = params.has('change-password')
  const setChangingPassword = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('change-password', '1')
    else next.delete('change-password')
    setParams(next, { replace: true })
  }
  return <AccountShell customerName={customer.name} title="My profile"><div className="account-profile-grid">
    <section className="panel"><h2>{t('Contact details')}</h2>
    <DataForm schema={profileSchema} initial={{ name: customer.name, mobile: customer.mobile, email: customer.email }} fields={[
      { name: 'name', label: 'Full name', autoComplete: 'name' }, { name: 'mobile', label: 'Mobile number', type: 'tel', autoComplete: 'tel' },
      { name: 'email', label: 'Email address', type: 'email', autoComplete: 'email', wide: true, required: true },
    ]} label={t("Save profile")} submit={async values => {
      const error = await groceryApi.saveCustomer(customer.tenantId, { ...customer, ...values })
      if (!error) toast('Profile updated')
      return error
    }}/>
    </section>
    <section className="panel account-security"><LockKeyhole size={21} aria-hidden="true"/><h2>{t('Password')}</h2><div className="account-security-actions">
      <button className="btn secondary" onClick={() => setChangingPassword(true)}>{t("Change password")}</button>
      <Link className="text-link" to={base + '/forgot-password'}>{t('Forgot password?')}</Link>
    </div></section></div>
    {changingPassword && <Dialog title={t("Change password")} close={() => setChangingPassword(false)}>
      <DataForm schema={passwordSchema} initial={{ current: '', next: '', confirm: '' }} fields={[
        { name: 'current', label: 'Current password', type: 'password', wide: true, autoComplete: 'current-password' },
        { name: 'next', label: 'New password', type: 'password', wide: true, autoComplete: 'new-password' },
        { name: 'confirm', label: 'Confirm new password', type: 'password', wide: true, autoComplete: 'new-password' },
      ]} label={t("Save password")} submit={async values => {
        const error = await groceryApi.changePassword(tenantScope(customer.tenantId, 'customer'), values.current, values.next)
        if (error) return error
        setChangingPassword(false)
        toast('Password updated')
      }}/>
    </Dialog>}</AccountShell>
}
export function Addresses() {
  const t = useTranslation()
  const { customer } = useAccount()
  const [editing, setEditing] = useState<Address | 'new'>()
  const [confirm, setConfirm] = useState<Address>()
  const [problem, setProblem] = useState('')
  return <AccountShell customerName={customer.name} title="Saved addresses" action={<button className="btn primary" onClick={() => setEditing('new')}>{t('Add address')}</button>}>
    {customer.addresses.length ? <div className="address-grid">{customer.addresses.map(item => <article key={item.id} className="panel account-address-card">
      <div className="between"><h2>{item.area}</h2><MapPin size={21} aria-hidden="true"/></div>
      <address><div>{[item.house, item.street, item.landmark].filter(Boolean).join(', ')}</div><div>{[item.area, item.city, item.state, item.pin].filter(Boolean).join(', ')}</div></address>
      <div className="row">
      <button className="link-btn" onClick={() => setEditing(item)}>{t("Edit address")}</button><button className="link-btn danger-text" onClick={() => { setConfirm(item); setProblem('') }}>{t("Remove")}</button>
    </div></article>)}</div> : <Empty title={t("No saved addresses")} detail={t("Add an address to fill checkout faster.")}/>}
    {editing && <Dialog title={editing === 'new' ? t("Add address") : t("Edit address")} close={() => setEditing(undefined)}>
      <DataForm schema={addressSchema} initial={editing === 'new' ? blankAddress : editing} fields={addressFields} label={t("Save address")} submit={async values => {
        const address = { ...values, id: editing === 'new' ? makeId() : editing.id }
        const addresses = editing === 'new' ? [...customer.addresses, address] : customer.addresses.map(item => item.id === address.id ? address : item)
        const error = await groceryApi.saveCustomer(customer.tenantId, { ...customer, addresses })
        if (error) return error
        toast('Address saved'); setEditing(undefined)
      }}/></Dialog>}
    {confirm && <Dialog title={t("Remove saved address?")} close={() => setConfirm(undefined)}><p>{addressLabel(confirm)}</p><Problem>{problem}</Problem>
      <button className="btn danger" onClick={async () => {
        const error = await groceryApi.saveCustomer(customer.tenantId, { ...customer, addresses: customer.addresses.filter(item => item.id !== confirm.id) })
        if (error) { setProblem(error); return }
        toast('Address removed', 'destructive'); setConfirm(undefined)
      }}>{t("Remove address")}</button></Dialog>}
  </AccountShell>
}
function OrderCards({ orders, base, heading, id }: { orders: Order[]; base: string; heading: string; id: string }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  return <section className="account-orders" aria-labelledby={id}><h2 id={id}>{t(heading)}</h2>
    {orders.length ? <ul className="account-order-list">{orders.map(order => <li key={order.id} className="panel account-order">
      <div className="account-order-top"><time dateTime={order.date}>{dateLabel(order.date, locale)}</time><OrderStatusBadge order={order}/></div>
      <div><h3>{order.items.slice(0, 2).map(name).join(', ')}{order.items.length > 2 && ' ' + t('+{count} more', { count: order.items.length - 2 })}</h3>
        <p className="account-order-ref muted">{t('Order {id}', { id: order.id })}</p></div>
      <div className="account-order-bottom"><div><span className="muted">{t('Total')}</span><strong>{money(order.total)}</strong></div>
        <Link className="btn secondary" to={base + '/my-orders/' + order.id} aria-label={t('View order {id}', { id: order.id })}>{t('View order')}<ArrowUpRight size={16} aria-hidden="true"/></Link></div>
    </li>)}</ul> : <p className="account-orders-empty panel muted"><Package size={19} aria-hidden="true"/>{t('No orders yet')}</p>}
  </section>
}
export function MyOrders() {
  const { customer, orders, base } = useAccount()
  const isPast = (order: Order) => ['Delivered', 'Cancelled', 'Delivery failed'].includes(currentOrderStatus(order.status))
  const current = orders.filter(order => !isPast(order))
  const past = orders.filter(isPast)
  return <AccountShell customerName={customer.name} title="My orders">
    <OrderCards orders={current} base={base} heading="Current orders" id="current-orders"/>
    <OrderCards orders={past} base={base} heading="Past orders" id="past-orders"/>
  </AccountShell>
}
export function CustomerOrder({ success = false }: { success?: boolean }) {
  const t = useTranslation()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  const { name } = useCatalogText()
  const { orderId } = useParams()
  const { orders, tenant, customer, base } = useAccount()
  const [preview, setPreview] = useState(false)
  const [problem, setProblem] = useState('')
  const navigate = useNavigate()
  const order = orders.find(item => item.id === orderId)
  if (!order) return <Empty title={t("Order unavailable")}><Link className="btn primary" to={base + '/my-orders'}>{t("My orders")}</Link></Empty>
  const message = orderWhatsAppMessage(order, tenant, t, name)
  const chat = whatsAppChatUrl(tenant.whatsapp, message)
  const details = <>
    <OrderSummary order={order} customer={!success}/>
    {order.status === 'Delivered' && <OrderReviews key={order.id} order={order}/>}
    {chat && <section className="panel whatsapp-panel customer-order-share"><div className="between"><div><h2>{t("WhatsApp order message")}</h2><p className="muted">{t('Tap Send in WhatsApp to share your order with the store.')}</p></div>
      <div className="row"><button className="btn secondary" onClick={() => setPreview(true)}>{t("Preview message")}</button>
        <a className="btn primary" href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true"/> {t("Open WhatsApp")}</a></div></div>
      </section>}
    {preview && <Dialog title={t("WhatsApp message preview")} close={() => setPreview(false)}><pre>{message}</pre>
      <div className="row"><button className="btn primary" onClick={async () => {
        try { await navigator.clipboard.writeText(message); toast('Message copied') }
        catch { toast('Select the preview text to copy it.', 'info') }
      }}>{t("Copy message")}</button><button className="btn secondary" onClick={() => setPreview(false)}>{t("Done")}</button></div></Dialog>}
  </>
  if (success) return <><section className="success-banner"><CheckCircle2 size={34}/><h1>{t('Order placed')}</h1><p>{t('Order {id} · {store}', { id: order.id, store: name(tenant) })}</p>
    <div className="row"><Link className="btn primary" to={joinRoute(base)}>{t('Continue shopping')}</Link><Link className="btn secondary" to={base + '/my-orders/' + order.id}>{t('View order')}</Link></div></section>
    {details}</>
  return <AccountShell customerName={customer.name} title={t('Order details')} action={<div className="customer-order-actions"><CustomerCancelOrder key={order.id} order={order}/><button className="btn primary" onClick={async () => {
    const { error, skipped } = await groceryApi.reorder(tenant.id, order.id)
    setProblem([error, ...skipped].filter(Boolean).join(' '))
    if (!error) navigate(base + '/cart', { state: { skipped } })
  }}>{t('Reorder')}</button></div>}><div className="customer-order-meta"><div><span className="muted">{t('Order reference')}</span><p className="customer-order-reference">{order.id}</p></div><OrderStatusBadge order={order}/><span className="muted">{t('Placed {date}', { date: dateLabel(order.date, locale) })}</span></div><Problem>{problem}</Problem>{details}</AccountShell>
}
