import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, MessageCircle } from 'lucide-react'
import { z } from 'zod'
import { Dialog, Empty, PageHead, Problem } from '../../components/common/ui'
import { OrderSummary, OrdersTable } from '../../components/common/Orders'
import { DataForm } from '../../components/forms/Fields'
import { toast, useDb, useSession, useTenant } from '../../hooks/useApp'
import { addressLabel } from '../../services/commerce'
import { mockApi } from '../../services/mockApi'
import type { Address } from '../../types/domain'
import { makeId, money } from '../../utils/format'
import { addressFields, addressSchema, blankAddress, mobile, optionalEmail, password, required } from '../../validations/forms'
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
function AccountNav() {
  const t = useTranslation()
  const { base } = useAccount()
  const navigate = useNavigate()
  return <nav className="account-nav" aria-label={t("My account")}>
    <NavLink to={base + '/profile'}>{t("My profile")}</NavLink><NavLink to={base + '/my-orders'}>{t("My orders")}</NavLink>
    <NavLink to={base + '/addresses'}>{t("Saved addresses")}</NavLink>
    <button className="link-btn" onClick={() => navigate(base + '/logout', { replace: true })}>{t("Sign out")}</button>
  </nav>
}
const profileSchema = z.object({ name: required, mobile, email: optionalEmail })
const passwordSchema = z.object({ current: z.string().min(1, 'This field is required.'), next: password, confirm: password })
  .refine(values => values.next === values.confirm, { path: ['confirm'], message: 'Passwords must match.' })
export function Profile() {
  const t = useTranslation()
  const { customer } = useAccount()
  const [changingPassword, setChangingPassword] = useState(false)
  return <><PageHead title={t("My profile")}/><AccountNav/><section className="panel editor-panel"><h2>{t("Contact details")}</h2>
    <DataForm schema={profileSchema} initial={{ name: customer.name, mobile: customer.mobile, email: customer.email }} fields={[
      { name: 'name', label: 'Full name' }, { name: 'mobile', label: 'Mobile number', type: 'tel' },
      { name: 'email', label: 'Email address (optional)', type: 'email' },
    ]} label={t("Save profile")} submit={values => {
      const error = mockApi.saveCustomer({ ...customer, ...values })
      if (!error) toast('Profile updated')
      return error
    }}/></section>
    <section className="panel editor-panel"><h2>{t("Password")}</h2><button className="btn secondary" onClick={() => setChangingPassword(true)}>{t("Change password")}</button></section>
    {changingPassword && <Dialog title={t("Change password")} close={() => setChangingPassword(false)}>
      <DataForm schema={passwordSchema} initial={{ current: '', next: '', confirm: '' }} fields={[
        { name: 'current', label: 'Current password', type: 'password', wide: true, autoComplete: 'current-password' },
        { name: 'next', label: 'New password', type: 'password', wide: true, autoComplete: 'new-password' },
        { name: 'confirm', label: 'Confirm new password', type: 'password', wide: true, autoComplete: 'new-password' },
      ]} label={t("Save password")} submit={async values => {
        const error = await mockApi.changeCustomerPassword(customer, values.current, values.next)
        if (error) return error
        setChangingPassword(false)
        toast('Password updated')
      }}/>
    </Dialog>}</>
}
export function Addresses() {
  const t = useTranslation()
  const { customer } = useAccount()
  const [editing, setEditing] = useState<Address | 'new'>()
  const [confirm, setConfirm] = useState<Address>()
  const [problem, setProblem] = useState('')
  return <><PageHead title={t("Saved addresses")}><button className="btn primary" onClick={() => setEditing('new')}>{t("Add address")}</button></PageHead><AccountNav/>
    {customer.addresses.length ? <div className="address-grid">{customer.addresses.map(item => <article key={item.id} className="panel"><h2>{item.area}</h2><p>{addressLabel(item)}</p><div className="row">
      <button className="link-btn" onClick={() => setEditing(item)}>{t("Edit address")}</button><button className="link-btn danger-text" onClick={() => { setConfirm(item); setProblem('') }}>{t("Remove")}</button>
    </div></article>)}</div> : <Empty title={t("No saved addresses")} detail={t("Add an address to fill checkout faster.")}/>}
    {editing && <Dialog title={editing === 'new' ? t("Add address") : t("Edit address")} close={() => setEditing(undefined)}>
      <DataForm schema={addressSchema} initial={editing === 'new' ? blankAddress : editing} fields={addressFields} label={t("Save address")} submit={values => {
        const address = { ...values, id: editing === 'new' ? makeId() : editing.id }
        const addresses = editing === 'new' ? [...customer.addresses, address] : customer.addresses.map(item => item.id === address.id ? address : item)
        const error = mockApi.saveCustomer({ ...customer, addresses })
        if (error) return error
        toast('Address saved'); setEditing(undefined)
      }}/></Dialog>}
    {confirm && <Dialog title={t("Remove saved address?")} close={() => setConfirm(undefined)}><p>{addressLabel(confirm)}</p><Problem>{problem}</Problem>
      <button className="btn danger" onClick={() => {
        const error = mockApi.saveCustomer({ ...customer, addresses: customer.addresses.filter(item => item.id !== confirm.id) })
        if (error) { setProblem(error); return }
        toast('Address removed'); setConfirm(undefined)
      }}>{t("Remove address")}</button></Dialog>}
  </>
}
export function MyOrders() {
  const t = useTranslation()
  const { orders, base } = useAccount()
  return <><PageHead title={t("My orders")}/><AccountNav/><section className="panel"><OrdersTable orders={orders} link={item => base + '/my-orders/' + item.id} showCustomer={false}/></section></>
}
export function CustomerOrder({ success = false }: { success?: boolean }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const { orderId } = useParams()
  const { orders, tenant, customer, base } = useAccount()
  const [preview, setPreview] = useState(false)
  const [problem, setProblem] = useState('')
  const navigate = useNavigate()
  const order = orders.find(item => item.id === orderId)
  if (!order) return <Empty title={t("Order unavailable")}><Link className="btn primary" to={base + '/my-orders'}>{t("My orders")}</Link></Empty>
  const message = [
    name(tenant), t('Order {id}', { id: order.id }), '', order.name + ' · ' + order.mobile, '',
    ...order.items.map(item => name(item) + ' (' + t(item.pack) + ')' + (item.weightGrams === undefined ? ' × ' + item.quantity + ' @ ' + money(item.price) : '') + ' = ' + money(item.price * item.quantity)),
    '', t('Subtotal') + ' ' + money(order.subtotal - order.discount),
    ...(order.coupon ? [t('Coupon {code}', { code: order.coupon.code }) + ' −' + money(order.coupon.amount)] : []),
    t('Delivery') + ' ' + money(order.delivery), t('Total') + ' ' + money(order.total),
    t('Delivery address') + ' ' + addressLabel(order.address), t('Delivery instructions') + ' ' + (order.instructions || t('None')), t('Order notes') + ' ' + (order.notes || t('None')),
  ].join('\n')
  return <>{success ? <section className="success-banner"><CheckCircle2 size={34}/><h1>{t("Order placed")}</h1><p>{t('Order {id} · {store}', { id: order.id, store: name(tenant) })}</p>
    <div className="row"><Link className="btn primary" to={joinRoute(base)}>{t("Continue shopping")}</Link><Link className="btn secondary" to={base + '/my-orders/' + order.id}>{t("View order")}</Link></div></section> :
    <><PageHead title={'Order ' + order.id}><div className="row"><Link className="btn secondary" to={base + '/my-orders'}>{t("My orders")}</Link>
      <button className="btn primary" onClick={() => {
        const error = mockApi.reorder(tenant.id, customer.id, order.id)
        setProblem(error)
        if (!error) navigate(base + '/cart')
      }}>{t("Reorder")}</button></div></PageHead><Problem>{problem}</Problem></>}
    <OrderSummary order={order}/>
    {order.status === 'Delivered' && <OrderReviews key={order.id} order={order}/>}
    <section className="panel whatsapp-panel"><div className="between"><div><h2>{t("WhatsApp order preview")}</h2><p className="muted">{t('Review the demo message for {phone}.', { phone: tenant.whatsapp })}</p></div>
      <button className="btn primary" onClick={() => setPreview(true)}><MessageCircle size={18}/> {t("Confirm order via WhatsApp")}</button></div>
      </section>
    {preview && <Dialog title={t("WhatsApp message preview")} close={() => setPreview(false)}><p>{t("Demo preview")}</p><pre>{message}</pre>
      <div className="row"><button className="btn primary" onClick={async () => {
        try { await navigator.clipboard.writeText(message); toast('Message copied') }
        catch { toast('Select the preview text to copy it.') }
      }}>{t("Copy message")}</button><button className="btn secondary" onClick={() => setPreview(false)}>{t("Done")}</button></div></Dialog>}
  </>
}
