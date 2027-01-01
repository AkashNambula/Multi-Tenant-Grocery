import { useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CircleCheck, CirclePause, Store, Users } from 'lucide-react'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { StoredImage } from '../../components/common/StoredImage'
import { DataForm, ImageField, options } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { groceryApi } from '../../services/groceryApi'
import { api } from '../../services/apiClient'
import { errorMessage } from '../../services/workspace'
import { DeliveryZones } from '../shop-admin/DeliveryZones'
import { businessHours, takingOrders } from '../../services/storeHours'
import type { Tenant } from '../../types/domain'
import { dateLabel, makeId } from '../../utils/format'
import { amount, customerEmail, email, mobile, password, required } from '../../validations/forms'
import { hasShopAccess, shopModules, type ShopModule } from '../../constants/shopAccess'
import { useTenantSite } from '../../context/TenantSite'
import { joinRoute, storeUrls, tenantHref } from '../../services/tenantUrls'
import { suggestStoreSlug, validateStoreSlug } from '../../services/tenantResolver'
import { StoreThemePicker, ThemeActions } from '../../components/forms/StoreThemePicker'
import { defaultStoreTheme, storeThemeId, storeThemes, type StoreThemeId } from '../../constants/storeThemes'
import { MobileDashboard, useMobileLayout } from '../../components/common/MobileApp'

export function PlatformOverview() {
  const { superBase } = useTenantSite()
  const { tenants } = useDb()
  const mobile = useMobileLayout()
  const active = tenants.filter(tenant => tenant.active).length
  const stats = [
    { label: 'Total stores', value: tenants.length, Icon: Store },
    { label: 'Active stores', value: active, Icon: CircleCheck },
    { label: 'Inactive stores', value: tenants.length - active, Icon: CirclePause },
    { label: 'Shop Admins with sign-in access', value: tenants.filter(tenant => tenant.active && tenant.adminEnabled !== false).length, Icon: Users },
  ]
  if (mobile) return <MobileDashboard subtitle="Store network" stats={stats}
    actions={<><Link className="btn primary" to={joinRoute(superBase, 'stores/create')}>Create store</Link>
      <Link className="btn secondary" to={joinRoute(superBase, 'store-requests')}>Review requests</Link></>}
    listTitle="Recent stores" empty="No stores yet" rows={tenants.slice(-4).reverse().map(tenant => ({
      id: tenant.id, title: tenant.name, detail: tenant.active ? 'Active' : 'Inactive', to: joinRoute(superBase, 'stores/' + tenant.id),
    }))}/>
  return <><PageHead title="Dashboard" detail="Store network and Shop Admin access."/><section className="workspace-banner"><div><p>Platform operations</p><h2>Store network</h2></div><Link className="btn secondary" to={joinRoute(superBase, 'stores/create')}>Create store</Link></section>
    <div className="stats-grid workspace-stats">{stats.map(({ label, value, Icon }) =>
      <article className="stat" key={label}><div className="stat-icon"><Icon size={19}/></div><span>{label}</span><strong>{value}</strong></article>,
    )}</div>
    <section className="panel"><div className="between"><h2>Recent stores</h2><Link className="text-link" to={joinRoute(superBase, 'stores')}>Manage stores</Link></div>
      <Table rows={tenants.slice(-5).reverse()} getKey={tenant => tenant.id} empty="No stores yet" columns={[
        { title: 'Store', cell: tenant => <Link className="text-link" to={joinRoute(superBase, 'stores/' + tenant.id)}>{tenant.name}</Link> },
        { title: 'Status', cell: tenant => <Badge tone={tenant.active ? 'green' : 'gray'}>{tenant.active ? 'Active' : 'Inactive'}</Badge> },
        { title: 'Shop Admin', cell: tenant => tenant.username },
        { title: 'Sign-in access', cell: tenant => tenant.active && tenant.adminEnabled !== false ? 'Enabled' : 'Disabled' },
      ]}/>
    </section></>
}

export function PlatformReports() {
  const { superBase } = useTenantSite()
  const { tenants } = useDb()
  const [filter, setFilter] = useState('all')
  const active = tenants.filter(tenant => tenant.active)
  const stores = filter === 'all' ? tenants : tenants.filter(tenant => tenant.active === (filter === 'active'))
  const coverage = shopModules.map(module => ({
    ...module, count: active.filter(tenant => tenant.adminEnabled !== false && hasShopAccess(tenant, module.key)).length,
  })).sort((a, b) => b.count - a.count)
  const readiness = [
    { label: 'Active storefronts', value: active.length, color: 'green' },
    { label: 'Taking orders', value: tenants.filter(tenant => takingOrders(tenant)).length, color: 'blue' },
    { label: 'Admin sign-in enabled', value: active.filter(tenant => tenant.adminEnabled !== false).length, color: 'purple' },
  ]
  return <><PageHead title="Reports" detail="Store readiness and Shop Admin module access."/>
    <div className="workspace-grid report-grid platform-reports">
      <section className="panel workspace-panel">
        <h2>Storefront status</h2>
        {tenants.length ? <div className="report-status-chart">
          <div className="report-donut" aria-hidden="true" style={{
            background: `conic-gradient(var(--report-green) ${active.length / tenants.length * 100}%, var(--report-orange) 0)`,
          }}><div><strong>{tenants.length}</strong><span>Total stores</span></div></div>
          <dl>
            <div><dt>Active</dt><dd>{active.length}</dd></div>
            <div><dt>Inactive</dt><dd>{tenants.length - active.length}</dd></div>
          </dl>
        </div> : <Empty title="No stores yet"/>}
      </section>
      <section className="panel workspace-panel">
        <h2>Store readiness</h2>
        <p className="muted">Share of all stores meeting each condition</p>
        {tenants.length ? <figure className="report-readiness">
          <div className="report-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
          <ul>{readiness.map(({ label, value, color }) =>
            <li key={label} data-color={color} aria-label={`${label}: ${value} of ${tenants.length}`}>
              <div className="report-column-track" aria-hidden="true"><div className="report-column-fill"
                style={{ height: `${value / tenants.length * 100}%` }}/></div>
              <strong>{value}</strong><span>{label}</span>
            </li>,
          )}</ul>
        </figure> : <Empty title="No stores yet"/>}
      </section>
      <section className="panel workspace-panel"><h2>Shop Admin access</h2>
        <p className="muted">Stores with sign-in and access to each module, out of all active stores.</p>
        {active.length ? <ul className="workspace-list report-breakdown">{coverage.map(({ key, label, count }) =>
          <li key={key}><div className="between"><span>{label}</span><strong>{count} / {active.length}</strong></div>
            <progress value={count} max={active.length} aria-label={label}/></li>,
        )}</ul> : <Empty title="No active stores"/>}
      </section>
    </div>
    <section className="panel workspace-panel platform-report-directory">
      <div className="platform-report-heading">
        <div><h2>Store directory</h2><p className="muted">{stores.length} of {tenants.length} stores</p></div>
        <select aria-label="Store status" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All stores</option><option value="active">Active stores</option><option value="inactive">Inactive stores</option>
        </select>
      </div>
      <Table rows={stores} getKey={tenant => tenant.id} empty="No matching stores" columns={[
        { title: 'Store', cell: tenant => <Link className="text-link" to={joinRoute(superBase, 'stores/' + tenant.id)}>{tenant.name}</Link> },
        { title: 'Storefront', cell: tenant => <Badge tone={tenant.active ? 'green' : 'gray'}>{tenant.active ? 'Active' : 'Inactive'}</Badge> },
        { title: 'Taking orders', cell: tenant => <Badge tone={takingOrders(tenant) ? 'green' : 'gray'}>{takingOrders(tenant) ? 'Open' : 'Closed'}</Badge> },
        { title: 'Admin sign-in', cell: tenant => tenant.active && tenant.adminEnabled !== false ? 'Enabled' : 'Disabled' },
        { title: 'Tabs granted', cell: tenant => shopModules.filter(module => hasShopAccess(tenant, module.key)).length },
      ]}/>
    </section>
  </>
}

export function Stores({ admins = false }: { admins?: boolean }) {
  const site = useTenantSite()
  const { tenants } = useDb()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All statuses')
  const [confirm, setConfirm] = useState<Tenant>()
  const [problem, setProblem] = useState('')
  const [page, setPage] = useState(1)
  const rows = tenants.filter(item => [item.name, item.owner, item.username, item.slug, item.id].join(' ').toLowerCase().includes(search.toLowerCase()) &&
    (filter === 'All statuses' || (item.active && (!admins || item.adminEnabled !== false)) === (filter === 'Active')))
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={admins ? 'Shop administrators' : 'Stores'} detail={admins ? 'Review and assign store-level demo access.' : 'Manage your grocery store network.'}>
    <Link className="btn primary" to={joinRoute(site.superBase, 'stores/create')}>Create store</Link>
  </PageHead><div className="panel">
    <div className="toolbar"><input aria-label="Search stores" placeholder={admins ? 'Search administrators…' : 'Search stores…'} value={search} onChange={event => { setSearch(event.target.value); setPage(1) }}/>
      <select aria-label={admins ? 'Access status' : 'Store status'} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}>{options(['All statuses', 'Active', 'Inactive']).map(item => <option key={item.value}>{item.label}</option>)}</select></div>
    <Table mobileCards rows={rows.slice((current - 1) * 12, current * 12)} getKey={item => item.id} columns={[
      { title: 'Store', cell: item => <><Link className="text-link" to={joinRoute(site.superBase, 'stores/' + item.id)}>{item.name}</Link>
        <small className="store-table-meta">{item.slug} · {item.id}</small></> },
      { title: admins ? 'Username' : 'Owner', cell: item => admins ? item.username : item.owner },
      { title: 'Contact', cell: item => admins ? item.email : item.mobile },
      { title: 'Status', cell: item => { const active = item.active && (!admins || item.adminEnabled !== false); return <Badge tone={active ? 'green' : 'gray'}>{active ? 'Active' : 'Inactive'}</Badge> } },
      { title: 'Store links', cell: item => <div className="store-table-links">
        <Link className="text-link" to={tenantHref(site, item)}>Customer storefront</Link>
        <Link className="text-link" to={tenantHref(site, item, 'admin')}>Shop Admin portal</Link>
      </div> },
      { title: 'Created', cell: item => item.createdAt ? dateLabel(item.createdAt) : '—' },
      { title: 'Actions', cell: item => <div className="row"><Link className="text-link" to={joinRoute(site.superBase, 'stores/' + item.id + '/edit')}>{admins ? 'Edit access' : 'Edit'}</Link>
        {item.active && <Link className="text-link" to={tenantHref(site, item)}>Preview</Link>}
        {!admins && <button className="link-btn" onClick={() => { setProblem(''); setConfirm(item) }}>{item.active ? 'Deactivate' : 'Activate'}</button>}</div> },
    ]}/>
    <Pager page={current} size={12} count={rows.length} setPage={setPage}/></div>{confirm && <Dialog title={confirm.active ? 'Deactivate store?' : 'Activate store?'} close={() => setConfirm(undefined)}>
      <p>{confirm.name}</p><Problem>{problem}</Problem><div className="row"><button className="btn secondary" onClick={() => setConfirm(undefined)}>Cancel</button>
      <button className="btn primary" onClick={async () => {
        const error = await groceryApi.setStoreActive(confirm.id, !confirm.active)
        if (error) { setProblem(error); return }
        toast(confirm.active ? 'Store deactivated' : 'Store activated', confirm.active ? 'destructive' : 'success'); setConfirm(undefined)
      }}>Confirm</button></div>
    </Dialog>}</>
}

const storeFields = [
  { name: 'name', label: 'Store name' }, { name: 'slug', label: 'Store slug' }, { name: 'owner', label: 'Owner name' },
  { name: 'mobile', label: 'Mobile number', type: 'tel' }, { name: 'email', label: 'Email address', type: 'email' },
  { name: 'whatsapp', label: 'WhatsApp number', type: 'tel' }, { name: 'address', label: 'Store address', type: 'textarea', wide: true },
  { name: 'username', label: 'Shop Admin username' },
  { name: 'adminEmail', label: 'Shop Admin email', type: 'email', hint: 'Use the address where the Shop Admin can receive password reset codes.' },
  { name: 'active', label: 'Store is active', type: 'checkbox' },
  { name: 'adminEnabled', label: 'Allow Shop Admin access', type: 'checkbox' },
] as const
const schema = z.object({
  name: required, slug: z.string().trim(),
  owner: required, mobile, email, whatsapp: mobile, address: required, username: z.string().trim().regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dots, underscores or hyphens.'), active: z.boolean(), adminEnabled: z.boolean(),
})
const initialTenant: Tenant = { id: '', name: '', slug: '', owner: '', mobile: '', email: '', whatsapp: '', address: '', logo: '', username: '', active: true, available: true, delivery: 35, minimum: 100, freeAbove: 499, hours: '8:00 AM – 9:00 PM' }

export function StoreEditor() {
  const { storeId } = useParams()
  const { tenants } = useDb()
  const tenant = tenants.find(item => item.id === storeId)
  if (storeId && !tenant) return <Empty title="Store unavailable"/>
  return <StoreForm key={storeId ?? 'new'} tenant={tenant}/>
}
function StoreForm({ tenant }: { tenant?: Tenant }) {
  const navigate = useNavigate()
  const site = useTenantSite()
  const { tenants } = useDb()
  const [storeId] = useState(() => tenant?.id ?? makeId())
  const [manualSlug, setManualSlug] = useState(!!tenant)
  const [slug, setSlug] = useState(tenant?.slug ?? '')
  const [logo, setLogo] = useState(tenant?.logo ?? '')
  const [banner, setBanner] = useState(tenant?.banner ?? '')
  const [theme, setTheme] = useState<StoreThemeId>(defaultStoreTheme)
  const [themeDraft, setThemeDraft] = useState(theme)
  const [previousTheme, setPreviousTheme] = useState<StoreThemeId>()
  const [modules, setModules] = useState<ShopModule[]>(() =>
    tenant ? shopModules.filter(module => hasShopAccess(tenant, module.key)).map(module => module.key) : [])
  const { name, owner, mobile, email, whatsapp, address, username, active, adminEnabled = true } = tenant ?? initialTenant
  const slugProblem = validateStoreSlug(slug, tenants, tenant?.id)
  const editorSchema = schema.extend({
    adminPassword: tenant ? z.union([z.literal(''), password]) : password,
    adminEmail: tenant && !tenant.adminEmail ? z.union([z.literal(''), customerEmail]) : customerEmail,
  })
    .superRefine((values, context) => {
      const message = validateStoreSlug(values.slug, tenants, tenant?.id)
      if (message) context.addIssue({ code: 'custom', path: ['slug'], message })
    })
  const slugHint = slug && !slugProblem ? new URL(storeUrls(slug).production.storefront).hostname : undefined
  const fields = [...storeFields.map(field => field.name === 'slug' ? { ...field, disabled: !!tenant, hint: slugHint } : field),
    { name: 'adminPassword', label: tenant ? 'New Shop Admin password (optional)' : 'Shop Admin password', type: 'password' as const,
      autoComplete: 'new-password', hint: 'Set the initial password for direct creation. The owner also receives a secure setup link.' }]
  return <><PageHead title={tenant ? 'Edit store' : 'Create store'} detail="Configure store identity and assign Shop Admin access.">
    <Link className="btn secondary" to={joinRoute(site.superBase, tenant ? 'stores/' + tenant.id : 'stores')}>Cancel</Link>
  </PageHead><section className="panel editor-panel">
    <DataForm schema={editorSchema} initial={{ name, slug, owner, mobile, email, whatsapp, address, username, active, adminEnabled,
      adminPassword: '', adminEmail: tenant?.adminEmail ?? '' }} fields={fields}
      onFieldChange={(field, value, setValue) => {
        if (field === 'slug') { setManualSlug(true); setSlug(value) }
        if (field === 'name' && !manualSlug) {
          const next = suggestStoreSlug(value)
          setValue('slug', next)
          setSlug(next)
        }
      }} label={tenant ? 'Save changes' : 'Create store'} submit={async ({ adminPassword, ...values }) => {
      if (!tenant && themeDraft !== theme) return 'Save or cancel the theme preview before creating the store.'
      const item = { ...(tenant ?? initialTenant), ...values, id: storeId, logo, banner, adminModules: modules, theme: tenant ? tenant.theme : theme }
      const problem = await groceryApi.saveTenant(item, adminPassword)
      if (problem) return problem
      toast(tenant ? 'Store updated' : 'Store created')
      navigate(joinRoute(site.superBase, 'stores/' + item.id), { state: { created: !tenant } })
    }}>
      {slug && (slugProblem ? <div className="wide"><Problem>{slugProblem}</Problem></div> : <StoreUrlFields slug={slug} copy={false}/>)}
      {!tenant && <div className="wide"><StoreThemePicker value={themeDraft} change={setThemeDraft}>
        <ThemeActions current={theme} draft={themeDraft} previous={previousTheme}
          save={() => { setPreviousTheme(theme); setTheme(themeDraft) }}
          cancel={() => setThemeDraft(theme)}
          undo={() => {
            if (!previousTheme) return
            setTheme(previousTheme)
            setThemeDraft(previousTheme)
            setPreviousTheme(undefined)
          }}/>
      </StoreThemePicker></div>}
      <fieldset className="wide permission-panel">
        <legend>Shop Admin tab permissions</legend>
        <div className="between permission-header">
          <p className="muted">{modules.length} of {shopModules.length} tabs enabled</p>
          <div className="row">
            <button type="button" className="link-btn" disabled={modules.length === shopModules.length} onClick={() => setModules(shopModules.map(module => module.key))}>Enable all tabs</button>
            <button type="button" className="link-btn" disabled={!modules.length} onClick={() => setModules([])}>Disable all tabs</button>
          </div>
        </div>
        <div className="permission-grid">{shopModules.map(({ key, label }) =>
          <label className="permission-option" key={key}>
            <span>{label}</span>
            <input type="checkbox" role="switch" checked={modules.includes(key)} onChange={event => {
              const enabled = event.currentTarget.checked
              setModules(current => enabled ? [...current, key] : current.filter(module => module !== key))
            }}/>
          </label>,
        )}</div>
      </fieldset>
      <ImageField target={{ tenantId: storeId, purpose: "logo", platform: true }} label="Store logo" value={logo} change={setLogo}/><ImageField target={{ tenantId: storeId, purpose: "banner", platform: true }} label="Store banner" value={banner} change={setBanner}/>
    </DataForm>
  </section></>
}
export function StoreDetails() {
  const { storeId } = useParams()
  const db = useDb()
  const { tenants } = db
  const site = useTenantSite()
  const location = useLocation()
  const navigate = useNavigate()
  const [sendingInvite, setSendingInvite] = useState(false)
  const tenant = tenants.find(item => item.id === storeId)
  if (!tenant) return <Empty title="Store not found"/>
  const { slug } = tenant
  return <><PageHead title={tenant.name} detail={slug}><div className="row"><Link className="btn secondary" to={joinRoute(site.superBase, 'stores/' + tenant.id + '/edit')}>Edit store</Link>
    <Link className="btn secondary" to={joinRoute(site.superBase, 'themes') + '?store=' + encodeURIComponent(tenant.id)}>Change theme</Link>
    {tenant.active && <><Link className="btn primary" to={tenantHref(site, tenant)}>Preview Store</Link>
      <Link className="btn secondary" to={tenantHref(site, tenant, 'admin')}>Preview Shop Admin Portal</Link></>}</div></PageHead>
    <section className="panel editor-panel">
    <StoredImage className="store-logo" reference={tenant.logo} alt="Store logo"/>
    {tenant.banner && <StoredImage className="store-banner" reference={tenant.banner} alt={tenant.name + ' banner'}/>}
    <div className="row store-login-links">
      <Link className="text-link" to={tenantHref(site, tenant, 'admin/login')}>Shop Admin sign-in link</Link>
      <Link className="text-link" to={tenantHref(site, tenant, 'login')}>Customer sign-in and registration link</Link>
    </div>
    <StoreUrlFields slug={slug}/>
    {tenant.active && tenant.adminEnabled !== false && tenant.adminEmail &&
      <button type="button" className="btn secondary" disabled={sendingInvite} onClick={async () => {
        setSendingInvite(true)
        try {
          await api('/platform/stores/' + tenant.id + '/invitation', { method: 'POST', scope: { role: 'super-admin' } })
          toast('Setup email requested')
        } catch (error) {
          toast(errorMessage(error), 'error')
        } finally {
          setSendingInvite(false)
        }
      }}>{sendingInvite ? 'Requesting setup email?' : 'Resend setup email'}</button>}
    <dl className="details-grid">{Object.entries({
      Status: tenant.active ? 'Active' : 'Inactive', Theme: storeThemes[storeThemeId(tenant.theme)].name, Owner: tenant.owner, Email: tenant.email, Mobile: tenant.mobile, WhatsApp: tenant.whatsapp,
      'Tenant ID': tenant.id, Address: tenant.address, 'Shop Admin': tenant.username, 'Shop Admin access': tenant.active && tenant.adminEnabled !== false ? 'Enabled' : 'Disabled',
      'Enabled tabs': shopModules.filter(module => hasShopAccess(tenant, module.key)).map(module => module.label).join(', ') || 'None',
      Products: db.products.filter(item => item.tenantId === tenant.id && !item.archived).length,
      Categories: db.categories.filter(item => item.tenantId === tenant.id && !item.archived).length,
      'Created date': tenant.createdAt ? dateLabel(tenant.createdAt) : '—',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
    {location.state?.created && <Dialog title="Store created" close={() => navigate(location.pathname, { replace: true })}>
      <StoreUrlFields slug={slug}/>
      <button type="button" className="btn primary" onClick={() => navigate(location.pathname, { replace: true })}>Done</button>
    </Dialog>}</>
}

function StoreUrlFields({ slug, copy = true }: { slug: string; copy?: boolean }) {
  const { mode } = useTenantSite()
  const urls = storeUrls(slug, mode === 'path' ? window.location.origin : undefined)
  const active = mode === 'path' ? urls.local : urls.production
  const [problem, setProblem] = useState('')
  async function copyUrl(url: string, label: string) {
    try {
      await navigator.clipboard.writeText(url)
      setProblem('')
      toast(label + ' copied')
    } catch { setProblem('Clipboard access is unavailable. Select and copy the URL below.') }
  }
  return <div className="wide store-url-fields">
    {copy && <div className="row">
      <button type="button" className="btn secondary" onClick={() => void copyUrl(active.storefront, 'Customer URL')}>Copy Customer URL</button>
      <button type="button" className="btn secondary" onClick={() => void copyUrl(active.admin, 'Shop Admin URL')}>Copy Shop Admin URL</button>
      <Link className="btn secondary" to={active.storefront} target="_blank" rel="noopener noreferrer">Open storefront</Link>
      <Link className="btn secondary" to={active.admin} target="_blank" rel="noopener noreferrer">Open Shop Admin portal</Link>
    </div>}
    <Problem>{problem}</Problem>
    {Object.entries(urls).map(([key, group]) => <fieldset key={key}>
      <legend>{key === 'local' ? 'Local development URLs' : 'Future production URLs'}</legend>
      {Object.entries({ 'Customer storefront': group.storefront, 'Shop Admin portal': group.admin, 'Shop Admin login': group.adminLogin })
        .map(([label, url]) => <label className="field" key={label}><span>{label}</span><input readOnly value={url} onFocus={event => event.target.select()}/></label>)}
    </fieldset>)}
  </div>
}
export function Settings({ platform = false }: { platform?: boolean }) {
  const db = useDb()
  const tenant = useTenant()
  return <><PageHead title={platform ? 'Platform settings' : 'Store settings'}/><section className="panel editor-panel">
    {platform ? <DataForm schema={z.object({ name: required, email })} initial={db.superSettings} fields={[{ name: 'name', label: 'Platform name' }, { name: 'email', label: 'Support email', type: 'email' }]} label="Save settings" submit={async values => {
      const error = await groceryApi.saveSuperSettings(values)
      if (!error) toast('Settings saved')
      return error
    }}/> : <ShopSettings key={tenant.id} tenant={tenant}/>}
  </section>{platform ? <section className="panel editor-panel">
    <DataForm schema={z.object({ email: customerEmail })} initial={{ email: db.recoveryEmail ?? '' }}
      fields={[{ name: 'email', label: 'Super Admin recovery email', type: 'email' }]} label="Save recovery email"
      submit={async ({ email }) => {
        const error = await groceryApi.saveRecoveryEmail(email)
        if (!error) toast('Recovery email saved')
        return error
      }}/>
  </section> : <DeliveryZones key={tenant.id} tenant={tenant}/>}</>
}
function ShopSettings({ tenant }: { tenant: Tenant }) {
  const canEditBanner = hasShopAccess(tenant, 'banners')
  const [logo, setLogo] = useState(tenant.logo)
  const [banner, setBanner] = useState(tenant.banner ?? '')
  const shopSchema = schema.pick({ name: true, mobile: true, email: true, whatsapp: true, address: true }).extend({
    delivery: amount, minimum: amount, freeAbove: amount, hours: required.refine(value => !!businessHours(value), 'Enter distinct opening and closing times, such as 08:00 - 21:00.'),
    availability: z.enum(['automatic', 'open', 'closed']), nameTe: z.string().trim(),
  })
  const { name, mobile, email, whatsapp, address, delivery, minimum, freeAbove, hours, available } = tenant
  return <DataForm schema={shopSchema} initial={{ name, nameTe: tenant.nameTe ?? '', mobile, email, whatsapp, address, delivery, minimum, freeAbove, hours, availability: tenant.availability ?? (available ? 'automatic' : 'closed') }} fields={[
    ...storeFields.filter(item => ['name', 'mobile', 'email', 'whatsapp', 'address'].includes(item.name)),
    { name: 'nameTe', label: 'Store name in Telugu' },
    { name: 'delivery', label: 'Delivery charge (₹)', type: 'number' }, { name: 'minimum', label: 'Minimum order (₹)', type: 'number' },
    { name: 'freeAbove', label: 'Free delivery threshold (₹)', type: 'number' }, { name: 'hours', label: 'Business timings', hint: 'Daily, India time. Use 08:00 - 21:00 or 8:00 AM - 9:00 PM.' },
    { name: 'availability', label: 'Order availability', type: 'select', options: [
      { value: 'automatic', label: 'Follow business hours' }, { value: 'open', label: 'Always open' }, { value: 'closed', label: 'Manually closed' },
    ] },
  ]} label="Save settings" submit={async values => {
    const error = await groceryApi.saveStoreSettings(tenant.id, {
      ...values, available: values.availability !== 'closed', logo, ...(canEditBanner ? { banner } : {}),
    })
    if (!error) toast('Store settings saved')
    return error
  }}><ImageField target={{ tenantId: tenant.id, purpose: "logo" }} label="Store logo" value={logo} change={setLogo}/>{canEditBanner && <ImageField target={{ tenantId: tenant.id, purpose: "banner" }} label="Store banner" value={banner} change={setBanner}/>}</DataForm>
}

export function Banners() {
  const t = useTranslation()
  const tenant = useTenant()
  const [banner, setBanner] = useState(tenant.banner ?? '')
  const [problem, setProblem] = useState('')
  return <><PageHead title="Banners" detail="Manage the banner displayed on your storefront homepage."/>
    <section className="panel editor-panel">
      <ImageField target={{ tenantId: tenant.id, purpose: "banner" }} label="Store banner" value={banner} change={setBanner}/>
      <Problem>{problem}</Problem>
      <button className="btn primary" disabled={banner === (tenant.banner ?? '')} onClick={async () => {
        const error = await groceryApi.saveStoreSettings(tenant.id, { banner })
        setProblem(error)
        if (!error) toast('Store banner saved')
      }}>{t('Save banner')}</button>
    </section></>
}
