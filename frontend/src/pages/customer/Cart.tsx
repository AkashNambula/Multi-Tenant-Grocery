import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { Empty, PageHead, Problem } from '../../components/common/ui'
import { DataForm, options, type FieldSpec } from '../../components/forms/Fields'
import { hasShopAccess } from '../../constants/shopAccess'
import type { CheckoutDraft } from '../../features/cart/checkoutState'
import { useTenantSite } from '../../context/TenantSite'
import { toast, useDb, useDeliveryZone, useSession, useTakingOrders, useTenant } from '../../hooks/useApp'
import { activeDeliveryZones, addressLabel, availableVariants, cartKey, customerStock, deliveryRule, deliveryUnavailable, lineKey, packLabel, resolveLine, summarize, validateLine, weightLabel } from '../../services/commerce'
import { mockApi } from '../../services/mockApi'
import { quoteCoupon } from '../../services/coupons'
import { orderWhatsAppMessage, whatsAppChatUrl } from '../../services/orderWhatsApp'
import { store } from '../../store'
import type { CartItem, DeliveryLocation, Intent, OrderCoupon, Tenant } from '../../types/domain'
import { makeId, money, round } from '../../utils/format'
import { addressFields, addressSchema, blankAddress, mobile, required } from '../../validations/forms'

function deliveryProblem(tenant: Tenant, open: boolean) {
  if (!activeDeliveryZones(tenant).length) return deliveryUnavailable
  return open ? '' : 'The store is temporarily closed for orders.'
}

function useCart() {
  const tenant = useTenant()
  const db = useDb()
  const session = useSession('customer:' + tenant.id)
  const customer = db.customers.find(item => item.tenantId === tenant.id && item.id === session?.id)
  const cart = db.carts[cartKey(tenant.id, customer?.id)] ?? []
  const open = useTakingOrders(tenant)
  const { customerBase: base } = useTenantSite()
  const problem = cart.map(line => validateLine(db, tenant.id, line, cart)).find(Boolean)
  return { tenant, db, customer, cart, open, base, problem }
}

function Totals({ totals, coupon, children, pendingDelivery = false }: { totals: ReturnType<typeof summarize>; coupon?: OrderCoupon; pendingDelivery?: boolean; children?: React.ReactNode }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  return <aside className="panel checkout-summary"><h2>{t("Order summary")}</h2>
    <div className="list-lines">{totals.items.map(item => <div className="between" key={lineKey(item)}><span>{name(item)} <small>{item.weightGrams === undefined ? '× ' + item.quantity : t(item.pack)}</small></span><span>{money(item.price * item.quantity)}</span></div>)}</div>
    <div className="total-lines"><div className="between"><span>{t("MRP subtotal")}</span><span>{money(totals.subtotal)}</span></div>
      <div className="between"><span>{t("Discount")}</span><span>−{money(totals.discount)}</span></div><div className="between"><span>{t("Delivery")}</span><span>{pendingDelivery ? t("Calculated at checkout") : totals.delivery ? money(totals.delivery) : t("Free")}</span></div>
      {coupon && <div className="between"><span>{t('Coupon {code}', { code: coupon.code })}</span><span>−{money(coupon.amount)}</span></div>}
      <div className="between total" aria-live="polite"><strong>{t("Total payable")}</strong><strong>{pendingDelivery ? t("Calculated at checkout") : money(round(totals.total - (coupon?.amount ?? 0)))}</strong></div></div>{children}
  </aside>
}

export function Cart() {
  const { pathname, search, hash, state } = useLocation()
  const skipped: string[] = state?.skipped ?? []
  const t = useTranslation()
  const { name } = useCatalogText()
  const { tenant, db, customer, cart, open, base, problem } = useCart()
  const totals = summarize(db, tenant, cart)
  const checkoutProblem = deliveryProblem(tenant, open) || problem
  if (!cart.length) return <><PageHead title={t("Shopping cart")}/><Empty title={t("Your cart is empty")} detail={t("Add groceries to get started.")}>
    <div className="row"><Link className="btn primary" to={base + '/products'}>{t("Continue shopping")}</Link>{!customer && <Link className="btn secondary" to={base + '/login'} state={{ returnTo: base + '/cart' }}>{t("Sign in")}</Link>}</div>
  </Empty></>
  const edit = (original: CartItem, next?: CartItem) => {
    const replacement: Intent | undefined = next ? { ...next, tenantId: tenant.id, destination: 'cart' } : undefined
    const error = mockApi.updateCart(tenant.id, customer?.id, original, replacement)
    if (error) toast(error, 'error')
  }
  return <><PageHead title={t("Shopping cart")} detail={name(tenant)}><Link className="btn secondary" to={base + '/products'}>{t("Continue shopping")}</Link></PageHead>
    {skipped.length > 0 && <div className="panel" role="status"><strong>{t("Some items could not be reordered")}</strong>
      <ul>{skipped.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
    <div className="order-grid"><section className="panel cart-items"><h2>{t("Items in your cart")}</h2>{cart.map(line => {
      const found = resolveLine(db, tenant.id, line)
      const error = validateLine(db, tenant.id, line, cart)
      const weighted = line.weightGrams !== undefined
      const packs = found ? availableVariants(found.product) : []
      return <div className="cart-line" key={lineKey(line)}>
        <div><strong>{found ? <Link className="text-link" to={base + '/product/' + line.productId}
          state={{ productFrom: pathname + search + hash }}>{name(found.product)}</Link> : t("Unavailable item")}</strong>
        {weighted && <p className="muted">{t(weightLabel(line.weightGrams!))}</p>}
        {found && !weighted && <>{packs.length > 1 || (found.variant.archived && packs.length > 0) ? <select aria-label={t('Pack for {name}', { name: name(found.product) })} value={line.variantId} onChange={event => {
          const next = found.product.variants.find(item => item.id === event.target.value)
          if (next) edit(line, { ...line, variantId: next.id })
        }}>{found.variant.archived && <option value={found.variant.id} disabled>{t(packLabel(found.variant))} · {t('Unavailable')}</option>}
          {packs.map(item => <option key={item.id} value={item.id}>{t(packLabel(item))} · {money(item.price)}</option>)}</select> :
          <p className="muted">{t(packLabel(found.variant))} · {money(found.variant.price)}</p>}
        <p className="muted">{t('{count} available', { count: Math.floor(customerStock(found.variant)) })}</p></>}
        {error && <Problem>{error}</Problem>}</div>
        <div className="row">{!weighted && <div className="stepper"><button aria-label={t("Decrease quantity")} disabled={!found || !customerStock(found.variant) || line.quantity <= found.product.min} onClick={() => edit(line, { ...line, quantity: Math.min(line.quantity - 1, Math.floor(customerStock(found!.variant)), found!.product.max) })}><Minus size={15}/></button>
          <span>{line.quantity}</span><button aria-label={t("Increase quantity")} disabled={!found || !!validateLine(db, tenant.id, { ...line, quantity: line.quantity + 1 }, cart)} onClick={() => edit(line, { ...line, quantity: line.quantity + 1 })}><Plus size={15}/></button></div>}
          <button className="icon-btn danger-text" aria-label={t("Remove item")} onClick={() => edit(line)}><Trash2 size={17}/></button></div>
      </div>
    })}</section><Totals totals={totals} pendingDelivery>
      {checkoutProblem ? <Problem>{checkoutProblem}</Problem> :
        <Link className="btn primary full-width" to={base + '/checkout'}>{t("Proceed to checkout")}</Link>}
    </Totals></div>
  </>
}

const checkoutSchema = addressSchema.extend({
  name: required, mobile, instructions: z.string().trim(), notes: z.string().trim(),
  payment: z.literal('Cash on Delivery'), saveAddress: z.boolean(), sendWhatsApp: z.boolean().optional(),
})
export function Checkout() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const { tenant, db, customer, cart, open, base, problem } = useCart()
  const navigate = useNavigate()
  const draft: CheckoutDraft | undefined = useLocation().state?.checkoutDraft
  const [addressId, setAddressId] = useState('')
  const zone = useDeliveryZone(tenant)
  const { area = '', city = '', pin = '' } = zone ?? {}
  const zoneFields = useMemo(() => ({ area, city, pin }), [area, city, pin])
  const initialZone = useRef(zoneFields)
  const [locationEdits, setLocationEdits] = useState<{ zone: DeliveryLocation; fields: Partial<DeliveryLocation> }>()
  const [couponCode, setCouponCode] = useState(draft?.appliedCode ?? '')
  const [appliedCode, setAppliedCode] = useState(draft?.appliedCode ?? '')
  const [couponError, setCouponError] = useState('')
  const placing = useRef(false)
  if (placing.current && !cart.length) return <div className="loading" role="status">{t('Opening order confirmation…')}</div>
  const checkoutProblem = deliveryProblem(tenant, open) || problem
  if (!cart.length && !checkoutProblem) return <Navigate to={base + '/cart'} replace/>
  const addresses = customer?.addresses ?? []
  const address = addresses.find(item => item.id === addressId)
  const savedFields = addressId ? undefined : draft?.fields
  const syncedFields = address ? undefined : zoneFields
  const updatedZone = !address && zoneFields !== initialZone.current ? zoneFields : undefined
  const initialAddress = address ?? { ...blankAddress, ...zoneFields }
  const edits = address || locationEdits?.zone === zoneFields ? locationEdits?.fields : undefined
  const location = { ...initialAddress, ...savedFields, ...updatedZone, ...edits }
  const pendingDelivery = !deliveryRule(tenant, location)
  const totals = summarize(db, tenant, cart, location)
  const minimumProblem = !pendingDelivery && totals.merchandise < totals.minimum
    ? t('Minimum order is {price}.', { price: money(totals.minimum) }) : ''
  const canApplyCoupon = hasShopAccess(tenant, 'coupons')
  const applied = canApplyCoupon && appliedCode ? quoteCoupon(db, tenant, appliedCode, totals.merchandise) : undefined
  const coupon = applied && 'coupon' in applied ? applied.coupon : undefined
  const appliedError = applied && 'error' in applied ? applied.error : ''
  const whatsappField: FieldSpec = { name: 'sendWhatsApp', label: 'Send order via WhatsApp too', type: 'checkbox', wide: true }
  return <><PageHead title={t("Checkout")} detail={name(tenant)}/><div className="order-grid">
    <section className="panel"><h2>{t("Delivery details")}</h2>
      {addresses.length > 0 && <label className="field saved-picker"><span>{t("Saved address")}</span><select value={addressId} onChange={event => { setAddressId(event.target.value); setLocationEdits(undefined) }}><option value="">{t("Enter an address")}</option>{addresses.map(item => <option key={item.id} value={item.id}>{addressLabel(item)}</option>)}</select></label>}
      {checkoutProblem ? <><Problem>{checkoutProblem}</Problem><Link className="btn secondary" to={base + '/cart'}>{t("Return to cart")}</Link></> :
      <DataForm key={addressId} schema={checkoutSchema} syncedFields={syncedFields} initial={{
        ...initialAddress, instructions: '', notes: '', payment: 'Cash on Delivery', saveAddress: false, sendWhatsApp: false,
        ...savedFields, ...updatedZone, name: savedFields?.name || customer?.name || '', mobile: savedFields?.mobile || customer?.mobile || '',
      }} onFieldChange={(field, value) => {
        if (field === 'area' || field === 'city' || field === 'pin') setLocationEdits({ zone: zoneFields, fields: { ...edits, [field]: value } })
      }} beforeValidate={customer ? undefined : fields => {
        navigate(base + '/login?mode=register', { state: { returnTo: base + '/checkout', checkoutDraft: { fields, appliedCode } } })
      }} fields={[
        { name: 'name', label: 'Customer name', autoComplete: 'name' }, { name: 'mobile', label: 'Mobile number', type: 'tel', autoComplete: 'tel' }, ...addressFields,
        { name: 'instructions', label: 'Delivery instructions (optional)', type: 'textarea', wide: true },
        { name: 'notes', label: 'Order notes (optional)', type: 'textarea', wide: true },
        { name: 'payment', label: 'Payment method', type: 'select', options: options(['Cash on Delivery']) },
        { name: 'saveAddress', label: 'Save this address', type: 'checkbox' },
        ...(whatsAppChatUrl(tenant.whatsapp) ? [whatsappField] : []),
      ]} label={t("Place order")} submit={values => {
        if (!customer || placing.current) return
        if (appliedError) return 'Remove the unavailable coupon or apply a valid code before placing your order.'
        placing.current = true
        const { name: customerName, mobile: phone, instructions, notes, saveAddress, sendWhatsApp, payment: _payment, ...addressValues } = values
        const useSavedId = address && Object.entries(addressValues).every(([key, value]) => address[key as keyof typeof address] === value)
        const result = mockApi.placeOrder(tenant.id, customer.id, { name: customerName, mobile: phone, instructions, notes, saveAddress, coupon, address: { ...addressValues, id: useSavedId ? address.id : makeId() } })
        if (result.error) { placing.current = false; return result.error }
        navigate(base + '/order-success/' + result.id, { replace: true })
        if (sendWhatsApp) {
          const savedOrder = store.getState().db.orders.find(order => order.id === result.id && order.tenantId === tenant.id)
          const chat = savedOrder && whatsAppChatUrl(tenant.whatsapp, orderWhatsAppMessage(savedOrder, tenant, t, name))
          if (chat) window.open(chat, '_blank', 'noopener,noreferrer')
        }
      }}/>}
    </section><Totals totals={totals} coupon={coupon} pendingDelivery={pendingDelivery}>
      <Problem>{minimumProblem}</Problem>
      {canApplyCoupon && !checkoutProblem && <details className="checkout-coupon">
        <summary className="text-link">{t('Apply coupon')}</summary>
        <form onSubmit={event => {
          event.preventDefault()
          const quote = quoteCoupon(db, tenant, couponCode, totals.merchandise)
          if ('error' in quote) { setCouponError(quote.error); return }
          setCouponError('')
          setAppliedCode(quote.coupon.code)
          setCouponCode(quote.coupon.code)
        }}>
          <label className="field"><span>{t('Coupon code')}</span>
            <input value={couponCode} onChange={event => { setCouponCode(event.target.value); setCouponError('') }} autoComplete="off" maxLength={32} required/>
          </label>
          <button type="submit" className="btn secondary">{t('Apply')}</button>
        </form>
        {coupon && <p role="status">{t('{name} applied', { name: coupon.name })}</p>}
        <Problem>{couponError || appliedError}</Problem>
        {appliedCode && <button type="button" className="link-btn" onClick={() => {
          setCouponCode('')
          setAppliedCode('')
          setCouponError('')
        }}>{t('Remove coupon')}</button>}
      </details>}
    </Totals>
  </div></>
}
