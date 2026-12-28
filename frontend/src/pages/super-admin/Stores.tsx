import { useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CircleCheck, CirclePause, Store, Users } from 'lucide-react'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { StoredImage } from '../../components/common/StoredImage'
import { DataForm, ImageField, options } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { mockApi } from '../../services/mockApi'
import { splitList } from '../../services/commerce'
import type { Tenant } from '../../types/domain'
import { makeId } from '../../utils/format'
import { amount, email, mobile, password, required } from '../../validations/forms'
import { hasShopAccess, shopModules, type ShopModule } from '../../constants/shopAccess'

export function PlatformOverview({ reports = false }: { reports?: boolean }) {
  const { tenants } = useDb()
  const active = tenants.filter(tenant => tenant.active).length
  const stats = [
    { label: 'Total stores', value: tenants.length, Icon: Store },
    { label: 'Active stores', value: active, Icon: CircleCheck },
    { label: 'Inactive stores', value: tenants.length - active, Icon: CirclePause },
    { label: 'Shop Admins with sign-in access', value: tenants.filter(tenant => tenant.active && tenant.adminEnabled !== false).length, Icon: Users },
  ]
  return <><PageHead title={reports ? 'Reports' : 'Dashboard'} detail="Store setup and Shop Admin access."/>
    <div className="stats-grid">{stats.map(({ label, value, Icon }) =>
      <article className="stat" key={label}><div className="stat-icon"><Icon size={19}/></div><span>{label}</span><strong>{value}</strong></article>,
    )}</div>
    <section className="panel"><div className="between"><h2>{reports ? 'Store account status' : 'Recent stores'}</h2><Link className="text-link" to="/super-admin/stores">Manage stores</Link></div>
      <Table rows={(reports ? [...tenants] : tenants.slice(-5)).reverse()} getKey={tenant => tenant.id} empty="No stores yet" columns={[
        { title: 'Store', cell: tenant => <Link className="text-link" to={'/super-admin/stores/' + tenant.id}>{tenant.name}</Link> },
        { title: 'Status', cell: tenant => <Badge tone={tenant.active ? 'green' : 'gray'}>{tenant.active ? 'Active' : 'Inactive'}</Badge> },
        { title: 'Shop Admin', cell: tenant => tenant.username },
        { title: 'Sign-in access', cell: tenant => tenant.active && tenant.adminEnabled !== false ? 'Enabled' : 'Disabled' },
      ]}/>
    </section></>
}

export function Stores({ admins = false }: { admins?: boolean }) {
  const { tenants } = useDb()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All statuses')
  const [confirm, setConfirm] = useState<Tenant>()
  const [problem, setProblem] = useState('')
  const [page, setPage] = useState(1)
  const rows = tenants.filter(item => [item.name, item.owner, item.username, item.slug].join(' ').toLowerCase().includes(search.toLowerCase()) &&
    (filter === 'All statuses' || (item.active && (!admins || item.adminEnabled !== false)) === (filter === 'Active')))
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={admins ? 'Shop administrators' : 'Stores'} detail={admins ? 'Review and assign store-level demo access.' : 'Manage your grocery store network.'}>
    <Link className="btn primary" to="/super-admin/stores/create">Create store</Link>
  </PageHead><div className="panel">
    <div className="toolbar"><input aria-label="Search stores" placeholder={admins ? 'Search administrators…' : 'Search stores…'} value={search} onChange={event => { setSearch(event.target.value); setPage(1) }}/>
      <select aria-label={admins ? 'Access status' : 'Store status'} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}>{options(['All statuses', 'Active', 'Inactive']).map(item => <option key={item.value}>{item.label}</option>)}</select></div>
    <Table rows={rows.slice((current - 1) * 12, current * 12)} getKey={item => item.id} columns={[
      { title: 'Store', cell: item => <Link className="text-link" to={'/super-admin/stores/' + item.id}>{item.name}</Link> },
      { title: admins ? 'Username' : 'Owner', cell: item => admins ? item.username : item.owner },
      { title: 'Contact', cell: item => admins ? item.email : item.mobile },
      { title: 'Status', cell: item => { const active = item.active && (!admins || item.adminEnabled !== false); return <Badge tone={active ? 'green' : 'gray'}>{active ? 'Active' : 'Inactive'}</Badge> } },
      { title: 'Actions', cell: item => <div className="row"><Link className="text-link" to={'/super-admin/stores/' + item.id + '/edit'}>{admins ? 'Edit access' : 'Edit'}</Link>
        {item.active && <Link className="text-link" to={'/store/' + item.slug}>Preview</Link>}
        {!admins && <button className="link-btn" onClick={() => { setProblem(''); setConfirm(item) }}>{item.active ? 'Deactivate' : 'Activate'}</button>}</div> },
    ]}/>
    <Pager page={current} size={12} count={rows.length} setPage={setPage}/></div>{confirm && <Dialog title={confirm.active ? 'Deactivate store?' : 'Activate store?'} close={() => setConfirm(undefined)}>
      <p>{confirm.name}</p><Problem>{problem}</Problem><div className="row"><button className="btn secondary" onClick={() => setConfirm(undefined)}>Cancel</button>
      <button className="btn primary" onClick={() => {
        const error = mockApi.setStoreActive(confirm.id, !confirm.active)
        if (error) { setProblem(error); return }
        toast(confirm.active ? 'Store deactivated' : 'Store activated'); setConfirm(undefined)
      }}>Confirm</button></div>
    </Dialog>}</>
}

const storeFields = [
  { name: 'name', label: 'Store name' }, { name: 'slug', label: 'Store slug' }, { name: 'owner', label: 'Owner name' },
  { name: 'mobile', label: 'Mobile number', type: 'tel' }, { name: 'email', label: 'Email address', type: 'email' },
  { name: 'whatsapp', label: 'WhatsApp number', type: 'tel' }, { name: 'address', label: 'Store address', type: 'textarea', wide: true },
  { name: 'username', label: 'Shop Admin username' },
  { name: 'active', label: 'Store is active', type: 'checkbox' },
  { name: 'adminEnabled', label: 'Allow Shop Admin access', type: 'checkbox' },
] as const
const schema = z.object({
  name: required, slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens.'),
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
  const [logo, setLogo] = useState(tenant?.logo ?? '')
  const [banner, setBanner] = useState(tenant?.banner ?? '')
  const [modules, setModules] = useState<ShopModule[]>(() =>
    tenant ? shopModules.filter(module => hasShopAccess(tenant, module.key)).map(module => module.key) : [])
  const { name, slug, owner, mobile, email, whatsapp, address, username, active, adminEnabled = true } = tenant ?? initialTenant
  const editorSchema = schema.extend({ adminPassword: tenant ? z.union([z.literal(''), password]) : password })
  const fields = [...storeFields, { name: 'adminPassword', label: tenant ? 'New Shop Admin password (optional)' : 'Shop Admin password', type: 'password' as const, autoComplete: 'new-password' }]
  return <><PageHead title={tenant ? 'Edit store' : 'Create store'} detail="Configure store identity and assign Shop Admin access."/><section className="panel editor-panel">
    <DataForm schema={editorSchema} initial={{ name, slug, owner, mobile, email, whatsapp, address, username, active, adminEnabled, adminPassword: '' }} fields={fields} label={tenant ? 'Save changes' : 'Create store'} submit={async ({ adminPassword, ...values }) => {
      const item = { ...(tenant ?? initialTenant), ...values, id: tenant?.id ?? makeId(), logo, banner, adminModules: modules }
      const problem = await mockApi.saveTenant(item, adminPassword)
      if (problem) return problem
      toast(tenant ? 'Store updated' : 'Store created')
      navigate('/super-admin/stores/' + item.id)
    }}>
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
      <ImageField label="Store logo" value={logo} change={setLogo}/><ImageField label="Store banner" value={banner} change={setBanner}/>
    </DataForm>
  </section></>
}
export function StoreDetails() {
  const { storeId } = useParams()
  const { tenants } = useDb()
  const tenant = tenants.find(item => item.id === storeId)
  const [showUrl, setShowUrl] = useState(false)
  if (!tenant) return <Empty title="Store unavailable"/>
  const storefront = '/store/' + tenant.slug
  const url = new URL(storefront, location.origin).href
  return <><PageHead title={tenant.name} detail={'/' + tenant.slug}><div className="row"><Link className="btn secondary" to={'/super-admin/stores/' + tenant.id + '/edit'}>Edit store</Link>
    {tenant.active && <Link className="btn primary" to={storefront}>Preview storefront</Link>}
    <button className="btn secondary" onClick={async () => { try { await navigator.clipboard.writeText(url); toast('Storefront URL copied') } catch { setShowUrl(true) } }}>Copy storefront URL</button></div></PageHead>
    <section className="panel editor-panel">{showUrl && <label className="field">Storefront URL<input readOnly value={url} onFocus={event => event.target.select()}/></label>}
    <StoredImage className="store-logo" reference={tenant.logo} alt="Store logo"/>
    {tenant.banner && <StoredImage className="store-banner" reference={tenant.banner} alt={tenant.name + ' banner'}/>}
    <div className="row store-login-links">
      <Link className="text-link" to={storefront + '/admin/login'}>Shop Admin sign-in link</Link>
      <Link className="text-link" to={storefront + '/login'}>Customer sign-in and registration link</Link>
    </div>
    <dl className="details-grid">{Object.entries({
      Status: tenant.active ? 'Active' : 'Inactive', Owner: tenant.owner, Email: tenant.email, Mobile: tenant.mobile, WhatsApp: tenant.whatsapp,
      'Tenant ID': tenant.id, Address: tenant.address, 'Shop Admin': tenant.username, 'Shop Admin access': tenant.active && tenant.adminEnabled !== false ? 'Enabled' : 'Disabled',
      'Enabled tabs': shopModules.filter(module => hasShopAccess(tenant, module.key)).map(module => module.label).join(', ') || 'None',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section></>
}
export function Settings({ platform = false }: { platform?: boolean }) {
  const db = useDb()
  const tenant = useTenant()
  return <><PageHead title={platform ? 'Platform settings' : 'Store settings'}/><section className="panel editor-panel">
    {platform ? <DataForm schema={z.object({ name: required, email })} initial={db.superSettings} fields={[{ name: 'name', label: 'Platform name' }, { name: 'email', label: 'Support email', type: 'email' }]} label="Save settings" submit={values => {
      const error = mockApi.saveSuperSettings(values)
      if (!error) toast('Settings saved')
      return error
    }}/> : <ShopSettings key={tenant.id} tenant={tenant}/>}
  </section></>
}
function ShopSettings({ tenant }: { tenant: Tenant }) {
  const canEditBanner = hasShopAccess(tenant, 'banners')
  const [logo, setLogo] = useState(tenant.logo)
  const [banner, setBanner] = useState(tenant.banner ?? '')
  const shopSchema = schema.pick({ name: true, mobile: true, email: true, whatsapp: true, address: true }).extend({
    delivery: amount, minimum: amount, freeAbove: amount, hours: required, available: z.boolean(), areas: z.string(), nameTe: z.string().trim(),
  })
  const { name, mobile, email, whatsapp, address, delivery, minimum, freeAbove, hours, available } = tenant
  return <DataForm schema={shopSchema} initial={{ name, nameTe: tenant.nameTe ?? '', mobile, email, whatsapp, address, delivery, minimum, freeAbove, hours, available, areas: tenant.deliveryAreas?.join(', ') ?? '' }} fields={[
    ...storeFields.filter(item => ['name', 'mobile', 'email', 'whatsapp', 'address'].includes(item.name)),
    { name: 'nameTe', label: 'Store name in Telugu' },
    { name: 'delivery', label: 'Delivery charge (₹)', type: 'number' }, { name: 'minimum', label: 'Minimum order (₹)', type: 'number' },
    { name: 'freeAbove', label: 'Free delivery threshold (₹)', type: 'number' }, { name: 'hours', label: 'Business timings' },
    { name: 'available', label: 'Accept customer orders', type: 'checkbox' },
    { name: 'areas', label: 'Delivery areas (comma-separated)', wide: true },
  ]} label="Save settings" submit={({ areas, ...values }) => {
    const error = mockApi.saveStoreSettings(tenant.id, { ...values, logo, ...(canEditBanner ? { banner } : {}), deliveryAreas: splitList(areas) })
    if (!error) toast('Store settings saved')
    return error
  }}><ImageField label="Store logo" value={logo} change={setLogo}/>{canEditBanner && <ImageField label="Store banner" value={banner} change={setBanner}/>}</DataForm>
}

export function Banners() {
  const t = useTranslation()
  const tenant = useTenant()
  const [banner, setBanner] = useState(tenant.banner ?? '')
  const [problem, setProblem] = useState('')
  return <><PageHead title="Banners" detail="Manage the banner displayed on your storefront homepage."/>
    <section className="panel editor-panel">
      <ImageField label="Store banner" value={banner} change={setBanner}/>
      <Problem>{problem}</Problem>
      <button className="btn primary" disabled={banner === (tenant.banner ?? '')} onClick={() => {
        const error = mockApi.saveStoreSettings(tenant.id, { banner })
        setProblem(error)
        if (!error) toast('Store banner saved')
      }}>{t('Save banner')}</button>
    </section></>
}
