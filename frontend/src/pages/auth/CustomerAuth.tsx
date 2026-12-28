import { useCatalogText, useTranslation } from '../../components/common/Language'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useLocation, Outlet } from 'react-router-dom'
import { z } from 'zod'
import { DataForm } from '../../components/forms/Fields'
import { Dialog } from '../../components/common/ui'
import { StoreBrand } from '../../components/common/StoreBrand'
import type { CheckoutAuthState } from '../../features/cart/checkoutState'
import { toast, useDb, useSession, useTenant } from '../../hooks/useApp'
import { customerSignIn, demoCustomer, demoPassword, mockApi } from '../../services/mockApi'
import { setSession, store } from '../../store'
import type { Customer } from '../../types/domain'
import { makeId } from '../../utils/format'
import { mobile, optionalEmail, password, required } from '../../validations/forms'

const loginSchema = z.object({ identifier: required, password: z.string().min(1, 'This field is required.'), remember: z.boolean() })
const registerSchema = z.object({ name: required, mobile, email: optionalEmail, password, confirm: password })
  .refine(values => values.password === values.confirm, { path: ['confirm'], message: 'Passwords must match.' })

export function CustomerAuth() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const tenant = useTenant()
  const db = useDb()
  const session = useSession('customer:' + tenant.id)
  const [help, setHelp] = useState(false)
  const completing = useRef(false)
  const navigate = useNavigate()
  const location = useLocation()
  const registering = new URLSearchParams(location.search).get('mode') === 'register'
  const base = '/store/' + tenant.slug
  const authState: CheckoutAuthState | null = location.state
  const returnedPath = typeof authState?.returnTo === 'string' && authState.returnTo.startsWith(base + '/') ? authState.returnTo : base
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
    toast(result.cartProblem || (pending ? 'Signed in and item added to cart' : 'Signed in'))
    const original = pending?.returnTo?.startsWith(base + '/') ? pending.returnTo : returnedPath
    const destination = checkoutDraft ? returnedPath : pending && !result.cartProblem && pending.destination !== 'shop' ? base + '/' + pending.destination : original
    navigate(destination, { replace: true, state: returnState })
  }

  return <section className="panel auth-panel">
    <Link className="wordmark" to={base}><StoreBrand tenant={tenant}/></Link>
    <h1>{registering ? t("Create an account") : t("Welcome back")}</h1>
    <p className="muted">{checkoutDraft ? t('Create an account or sign in to finish placing your order.') : t('Shop with {store}.', { store: name(tenant) })}</p>
    {registering ? <DataForm key="register" schema={registerSchema} initial={{
      name: checkoutDraft?.fields.name ?? '', mobile: checkoutDraft?.fields.mobile ?? '', email: '', password: '', confirm: '',
    }} fields={[
      { name: 'name', label: 'Full name', wide: true, autoComplete: 'name' }, { name: 'mobile', label: 'Mobile number', type: 'tel', wide: true, autoComplete: 'tel' },
      { name: 'email', label: 'Email address (optional)', type: 'email', wide: true, autoComplete: 'email' },
      { name: 'password', label: 'Password', type: 'password', wide: true, autoComplete: 'new-password' },
      { name: 'confirm', label: 'Confirm password', type: 'password', wide: true, autoComplete: 'new-password' },
    ]} label={t("Create account")} submit={values => finish({ tenantId: tenant.id, id: makeId(), name: values.name, mobile: values.mobile, email: values.email, addresses: [] }, false, values.password)}/>
    : <DataForm key="login" schema={loginSchema} initial={{ identifier: '', password: '', remember: false }} fields={[
      { name: 'identifier', label: 'Email or mobile number', wide: true, autoComplete: 'username' },
      { name: 'password', label: 'Password', type: 'password', wide: true, autoComplete: 'current-password' },
      { name: 'remember', label: 'Remember me', type: 'checkbox', wide: true },
    ]} label={t("Sign in")} submit={async values => {
      const customer = await customerSignIn(db, tenant.id, values.identifier, values.password)
      if (!customer) return 'Email, mobile number or password is incorrect.'
      return finish(customer, values.remember)
    }}>{hasDemoAccount && <button type="button" className="link-btn wide" onClick={() => setHelp(true)}>{t("Demo account access")}</button>}</DataForm>}
    <Link className="text-link" state={location.state} replace={!!checkoutDraft} to={base + (registering ? '/login' : '/login?mode=register')}>{registering ? t("Already registered? Sign in") : t("New customer? Create an account")}</Link>
    {help && <Dialog title={t("Demo account access")} close={() => setHelp(false)}><p>{t("Demo email")} <strong>{demoCustomer}</strong><br/>{t("Demo password")} <strong>{demoPassword}</strong></p></Dialog>}
  </section>
}
export function CustomerRegistrationRedirect() {
  const tenant = useTenant()
  const location = useLocation()
  return <Navigate to={'/store/' + tenant.slug + '/login?mode=register'} replace state={location.state}/>
}
export function CustomerGuard() {
  const tenant = useTenant()
  const db = useDb()
  const session = useSession('customer:' + tenant.id)
  const location = useLocation()
  if (session?.role !== 'customer' || !db.customers.some(item => item.id === session.id && item.tenantId === tenant.id)) {
    return <Navigate to={'/store/' + tenant.slug + '/login'} replace state={{ returnTo: location.pathname + location.search }}/>
  }
  return <Outlet context={tenant}/>
}

export function CustomerLogout() {
  const t = useTranslation()
  const tenant = useTenant()
  const navigate = useNavigate()
  useEffect(() => {
    store.dispatch(setSession({ key: 'customer:' + tenant.id }))
    toast('Signed out')
    navigate('/store/' + tenant.slug, { replace: true })
  }, [navigate, tenant.id, tenant.slug])
  return <div className="loading" role="status">{t('Signing out…')}</div>
}
