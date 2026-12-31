import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { z } from 'zod'
import { BackButton } from '../../components/common/BackButton'
import { StoreBrand } from '../../components/common/StoreBrand'
import { StoredImage } from '../../components/common/StoredImage'
import { DataForm } from '../../components/forms/Fields'
import { toast, useDb, useSession } from '../../hooks/useApp'
import { signIn, shopAdminTenant } from '../../services/groceryApi'
import type { Tenant } from '../../types/domain'
import { required } from '../../validations/forms'
import { LanguageSwitch, useTranslation } from '../../components/common/Language'
import { useTenantSite } from '../../context/TenantSite'
import { businessHref, joinRoute, tenantHref } from '../../services/tenantUrls'

const schema = z.object({ username: required, password: z.string().min(1, 'This field is required.') })

export function ShopAdminDirectory() {
  const t = useTranslation()
  const db = useDb()
  const site = useTenantSite()
  const session = useSession('shop-admin')
  const navigate = useNavigate()
  const assigned = db.tenants.find(item => item.id === session?.tenantId)
  if (assigned) return <Navigate to={tenantHref(site, assigned, 'admin/login')} replace/>
  return <main className="auth-screen"><section className="panel auth-panel">
    <BackButton to={businessHref(site)}/><h1>{t('Choose your store')}</h1>
    <p className="muted">Enter the store slug from your Shop Admin link.</p>
    <DataForm schema={z.object({ slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, 'Enter a valid store slug.') })}
      initial={{ slug: '' }} fields={[{ name: 'slug', label: 'Store slug', wide: true }]} label="Open portal"
      submit={({ slug }) => { navigate('/store/' + slug + '/admin/login') }}/>
  </section></main>
}

export function AdminLogin({ tenant }: { tenant?: Tenant }) {
  const t = useTranslation()
  const db = useDb()
  const site = useTenantSite()
  const role = tenant ? 'shop-admin' : 'super-admin'
  const session = useSession(role)
  const navigate = useNavigate()
  const home = tenant ? site.shopBase : joinRoute(site.superBase, 'dashboard')
  const signedIn = tenant ? shopAdminTenant(db, session)?.id === tenant.id : session?.role === role
  if (signedIn) return <Navigate to={home} replace/>
  const photo = <img src={import.meta.env.BASE_URL + 'customer-registration.webp'} width={900} height={1125} alt=""/>
  return <main translate={tenant ? 'no' : undefined}
    className={'auth-screen admin-auth-screen' + (tenant ? ' notranslate' : ' platform-auth')}>
    <div className="customer-auth-shell">
      <div className="admin-auth-toolbar between">
        <Link className="text-link admin-auth-back" to={tenant ? tenantHref(site, tenant) : businessHref(site)}>
          <ArrowLeft size={17} aria-hidden="true"/>{t(tenant ? 'Back to store' : 'OneVisit home')}
        </Link>
        {tenant && <LanguageSwitch/>}
      </div>
      <section className="auth-panel admin-auth-panel" aria-labelledby="admin-sign-in-title">
        <div className="admin-auth-visual">
          <div className="admin-auth-photo">{tenant?.banner
            ? <StoredImage reference={tenant.banner} alt="" fallback={photo}/>
            : photo}</div>
          <div className="wordmark admin-auth-brand">
            {tenant ? <StoreBrand tenant={tenant}/> : <><span className="mark"><ShieldCheck size={22} aria-hidden="true"/></span>{db.superSettings.name}</>}
          </div>
        </div>
        <div className="admin-auth-login">
          <div className="admin-auth-content">
            <h1 id="admin-sign-in-title">{tenant ? t('Shop Admin sign in') : 'Super Admin sign in'}</h1>
            <p className="muted">{tenant ? t('Sign in to manage your store.') : 'Sign in to manage stores and Shop Admin access.'}</p>
            <DataForm schema={schema} initial={{ username: '', password: '' }} fields={[
              { name: 'username', label: 'Username', autoComplete: 'username', wide: true,
                hint: tenant ? 'Use the Shop Admin username for this store.' : undefined },
              { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password', wide: true },
            ]} label={t('Sign in')} submit={async ({ username, password }) => {
              const result = await signIn({ role, slug: tenant?.slug }, username, password)
              if (result.error) return result.error
              toast('Signed in')
              navigate(home, { replace: true })
            }}>
              <div className="wide row customer-auth-help">
                <Link className="text-link" to={joinRoute(tenant ? site.shopBase : site.superBase, 'forgot-password')}>{t('Forgot password?')}</Link>
              </div>
            </DataForm>
          </div>
        </div>
      </section>
    </div>
  </main>
}
