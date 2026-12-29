import { LanguageSwitch, useTranslation } from '../../components/common/Language'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useLocation, Outlet } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { DataForm } from '../../components/forms/Fields'
import { Dialog } from '../../components/common/ui'
import { StoreBrand } from '../../components/common/StoreBrand'
import type { CheckoutAuthState } from '../../features/cart/checkoutState'
import { useTenantSite } from '../../context/TenantSite'
import { customerReturnPath, joinRoute } from '../../services/tenantUrls'
import { toast, useDb, useSession, useTenant } from '../../hooks/useApp'
import { customerSignIn, demoCustomer, demoPassword, mockApi } from '../../services/mockApi'
import { setSession, store } from '../../store'
import type { Customer } from '../../types/domain'
import { makeId } from '../../utils/format'
import { customerEmail, mobile, password, required } from '../../validations/forms'

const loginSchema = z.object({ identifier: required, password: z.string().min(1, 'This field is required.'), remember: z.boolean() })
const registerSchema = z.object({ name: required, mobile, email: customerEmail, password, confirm: password })
  .refine(values => values.password === values.confirm, { path: ['confirm'], message: 'Passwords must match.' })

export function CustomerAuth() {
  const t = useTranslation()
  const tenant = useTenant()
  const site = useTenantSite()
  const db = useDb()
  const session = useSession('customer:' + tenant.id)
  const [help, setHelp] = useState(false)
  const completing = useRef(false)
  const navigate = useNavigate()
  const location = useLocation()
  const registering = new URLSearchParams(location.search).get('mode') === 'register'
  const base = site.customerBase
  const authState: CheckoutAuthState | null = location.state
  const returnedPath = customerReturnPath(site, authState?.returnTo) ?? joinRoute(base)
  const checkoutDraft = returnedPath === base + '/checkout' ? authState?.checkoutDraft : undefined
  const returnState = checkoutDraft ? { checkoutDraft } : undefined
  if (session?.role === 'customer' && db.customers.some(item => item.id === session.id && item.tenantId === tenant.id)) return completing.current ? <div className="loading" role="status">{t('Opening storefront…')}</div> : <Navigate to={returnedPath} state={returnState} replace/>
  const pending = db.intents[tenant.id]
  const hasDemoAccount = db.customers.some(item => item.tenantId === tenant.id && item.email === demoCustomer && !item.credential)
  async function finish(customer: Customer, remember = false, registrationPassword?: string) {
    const result = await mockApi.authenticate(tenant.id, customer, registrationPassword)
    if (result.error) return result.error
    completing.current = true
    store.dispatch(setSession({ key: 'customer:' + tenant.id, session: { role: 'customer', id: customer.id, tenantId: tenant.id, remember } }))
    const { restored } = result
    if (result.cartProblem) toast(result.cartProblem, 'error')
    else if (restored) toast('Signed in and item added to cart', 'cart-success')
    else toast('Signed in')
    const original = customerReturnPath(site, restored?.returnTo) ?? returnedPath
    const destination = checkoutDraft ? returnedPath : restored && restored.destination !== 'shop' ? base + '/' + restored.destination : original
    navigate(destination, { replace: true, state: returnState })
  }

  return <div className="customer-auth-shell">
    <div className="customer-auth-top between">
        <Link className="customer-auth-back text-link" to={checkoutDraft ? returnedPath : joinRoute(base)} state={returnState}>
        <ArrowLeft size={17} aria-hidden="true"/>{t(checkoutDraft ? 'Back to checkout' : 'Back to store')}
      </Link>
      <LanguageSwitch/>
    </div>
    <section className="customer-auth-card" aria-labelledby="customer-auth-title">
      <div className="customer-auth-photo"><img src={import.meta.env.BASE_URL + 'customer-registration.webp'} alt="" width={900} height={1125}/></div>
      <div className="auth-panel customer-auth-panel">
        <Link className="wordmark customer-auth-brand" to={joinRoute(base)}><StoreBrand tenant={tenant}/></Link>
        <h1 id="customer-auth-title">{registering ? t("Create an account") : t("Welcome back")}</h1>
        <p className={checkoutDraft ? 'customer-auth-checkout' : 'muted'}>{checkoutDraft ? t('Create an account or sign in to finish placing your order.')
          : pending ? t('Sign in or create an account to add your selected item.')
            : t(registering ? 'You can use your mobile number to sign in next time.' : 'Sign in with your email or mobile number.')}</p>
        {registering ? <DataForm key="register" schema={registerSchema} initial={{
          name: checkoutDraft?.fields.name ?? '', mobile: checkoutDraft?.fields.mobile ?? '', email: '', password: '', confirm: '',
        }} fields={[
          { name: 'name', label: 'Full name', autoComplete: 'name' }, { name: 'mobile', label: 'Mobile number', type: 'tel', autoComplete: 'tel' },
          { name: 'email', label: 'Email address', type: 'email', wide: true, autoComplete: 'email', required: true },
          { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password', hint: 'Use at least 8 characters.' },
          { name: 'confirm', label: 'Confirm password', type: 'password', autoComplete: 'new-password' },
        ]} label={t("Create account")} submit={values => finish({ tenantId: tenant.id, id: makeId(), name: values.name, mobile: values.mobile, email: values.email, addresses: [] }, false, values.password)}/>
        : <DataForm key="login" schema={loginSchema} initial={{ identifier: '', password: '', remember: false }} fields={[
          { name: 'identifier', label: 'Email or mobile number', wide: true, autoComplete: 'username' },
          { name: 'password', label: 'Password', type: 'password', wide: true, autoComplete: 'current-password' },
          { name: 'remember', label: 'Remember me', type: 'checkbox', wide: true },
        ]} label={t("Sign in")} submit={async values => {
          const customer = await customerSignIn(db, tenant.id, values.identifier, values.password)
          if (!customer) return 'Email, mobile number or password is incorrect.'
          return finish(customer, values.remember)
        }}><div className="wide row customer-auth-help">
          {hasDemoAccount && <button type="button" className="link-btn" onClick={() => setHelp(true)}>{t("Demo account access")}</button>}
          <Link className="text-link customer-auth-recovery" to={base + '/forgot-password'} state={location.state}>{t('Forgot password?')}</Link>
        </div></DataForm>}
        <div className="customer-auth-switch"><Link className="text-link" state={location.state} replace={!!checkoutDraft} to={base + (registering ? '/login' : '/login?mode=register')}>{registering ? t("Already registered? Sign in") : t("New customer? Create an account")}</Link></div>
        {help && <Dialog title={t("Demo account access")} close={() => setHelp(false)}><p>{t("Demo email")} <strong>{demoCustomer}</strong><br/>{t("Demo password")} <strong>{demoPassword}</strong></p></Dialog>}
      </div>
    </section>
  </div>
}
export function CustomerRegistrationRedirect() {
  const { customerBase } = useTenantSite()
  const location = useLocation()
  return <Navigate to={joinRoute(customerBase, 'login?mode=register')} replace state={location.state}/>
}
export function CustomerGuard() {
  const tenant = useTenant()
  const db = useDb()
  const session = useSession('customer:' + tenant.id)
  const location = useLocation()
  const { customerBase } = useTenantSite()
  if (session?.role !== 'customer' || !db.customers.some(item => item.id === session.id && item.tenantId === tenant.id)) {
    return <Navigate to={joinRoute(customerBase, 'login')} replace state={{ returnTo: location.pathname + location.search }}/>
  }
  return <Outlet context={tenant}/>
}

export function CustomerLogout() {
  const t = useTranslation()
  const tenant = useTenant()
  const { customerBase } = useTenantSite()
  const navigate = useNavigate()
  useEffect(() => {
    store.dispatch(setSession({ key: 'customer:' + tenant.id }))
    toast('Signed out')
    navigate(joinRoute(customerBase), { replace: true })
  }, [navigate, tenant.id, customerBase])
  return <div className="loading" role="status">{t('Signing out…')}</div>
}
