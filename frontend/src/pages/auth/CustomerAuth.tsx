import { LanguageSwitch, useTranslation } from '../../components/common/Language'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useLocation, Outlet } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { DataForm } from '../../components/forms/Fields'
import { StoreBrand } from '../../components/common/StoreBrand'
import type { CheckoutAuthState } from '../../features/cart/checkoutState'
import { useTenantSite } from '../../context/TenantSite'
import { customerReturnPath, joinRoute } from '../../services/tenantUrls'
import { toast, useDb, useSession, useTenant } from '../../hooks/useApp'
import { groceryApi, register, signIn, signOut } from '../../services/groceryApi'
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
  const completing = useRef(false)
  const navigate = useNavigate()
  const location = useLocation()
  const registering = new URLSearchParams(location.search).get('mode') === 'register'
  const base = site.customerBase
  const authState: CheckoutAuthState | null = location.state
  const returnedPath = customerReturnPath(site, authState?.returnTo) ?? joinRoute(base)
  const checkoutDraft = returnedPath === base + '/checkout' ? authState?.checkoutDraft : undefined
  const returnState = checkoutDraft ? { checkoutDraft } : undefined
  const pending = authState?.intent?.tenantId === tenant.id ? authState.intent : undefined
  const [restoring, setRestoring] = useState(false)
  const complete = async () => {
    if (pending) {
      setRestoring(true)
      const problem = await groceryApi.addToCart(pending, pending.actionId)
      if (problem) {
        toast(problem, 'error')
        navigate(returnedPath, { replace: true, state: returnState })
        return
      }
      toast('Signed in and item added to cart', 'cart-success')
    } else toast('Signed in')
    const destination = !checkoutDraft && pending && pending.destination !== 'shop' ? base + '/' + pending.destination : returnedPath
    navigate(destination, { replace: true, state: returnState })
  }
  const restore = useRef(complete)
  restore.current = complete
  useEffect(() => {
    if (!session || !pending || completing.current) return
    completing.current = true
    void restore.current()
  }, [session, pending])
  if (session?.role === 'customer' && db.customers.some(item => item.id === session.id && item.tenantId === tenant.id)) {
    if (completing.current || restoring || pending) return <div className="loading" role="status">{t('Opening storefront…')}</div>
    return <Navigate to={returnedPath} state={returnState} replace/>
  }
  async function finish(result: () => Promise<{ error: string }>) {
    if (completing.current) return
    completing.current = true
    const response = await result()
    if (response.error) { completing.current = false; return response.error }
    await complete()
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
        ]} label={t("Create account")} submit={values => finish(() => register(tenant.id, { name: values.name, mobile: values.mobile, email: values.email, password: values.password }))}/>
        : <DataForm key="login" schema={loginSchema} initial={{ identifier: '', password: '', remember: false }} fields={[
          { name: 'identifier', label: 'Email or mobile number', wide: true, autoComplete: 'username' },
          { name: 'password', label: 'Password', type: 'password', wide: true, autoComplete: 'current-password' },
          { name: 'remember', label: 'Remember me', type: 'checkbox', wide: true },
        ]} label={t("Sign in")} submit={values => finish(() => signIn({ role: 'customer', slug: tenant.slug }, values.identifier, values.password, values.remember))}>
          <div className="wide row customer-auth-help">
          <Link className="text-link customer-auth-recovery" to={base + '/forgot-password'} state={location.state}>{t('Forgot password?')}</Link>
        </div></DataForm>}
        <div className="customer-auth-switch"><Link className="text-link" state={location.state} replace={!!checkoutDraft} to={base + (registering ? '/login' : '/login?mode=register')}>{registering ? t("Already registered? Sign in") : t("New customer? Create an account")}</Link></div>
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
    void signOut({ role: 'customer', slug: tenant.slug }).then(error => {
      toast(error || 'Signed out', error ? 'error' : undefined)
      navigate(joinRoute(customerBase), { replace: true })
    })
  }, [navigate, tenant.slug, customerBase])
  return <div className="loading" role="status">{t('Signing out…')}</div>
}
