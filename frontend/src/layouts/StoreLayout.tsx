import { useState } from 'react'
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom'
import { Heart, MapPin, Search, ShoppingBag, ShoppingBasket, Store, UserRound } from 'lucide-react'
import { Dialog, Empty } from '../components/common/ui'
import { StoredImage } from '../components/common/StoredImage'
import { StoreBrand } from '../components/common/StoreBrand'
import { CustomerMenu } from '../components/storefront/CustomerMenu'
import { useDb, useSession } from '../hooks/useApp'
import { cartKey, deliversTo } from '../services/commerce'
import { loadDeliveryArea, saveDeliveryArea } from '../services/persistence'
import { DataForm, options } from '../components/forms/Fields'
import { z } from 'zod'
import { required } from '../validations/forms'
import { LanguageSwitch, useCatalogText, useTranslation } from '../components/common/Language'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute, tenantHref } from '../services/tenantUrls'

export function Directory() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const db = useDb()
  const site = useTenantSite()
  return <main className="directory shell"><div className="between"><div className="wordmark"><span className="mark"><ShoppingBasket size={21}/></span>{db.superSettings.name}</div><LanguageSwitch/></div>
    <div className="directory-head"><h1>{t("Shop your local grocery store")}</h1><p>{t("Choose a store to browse groceries, kirana staples and daily essentials.")}</p></div>
    <div className="directory-grid">{db.tenants.filter(item => item.active).map(item => <Link key={item.id} className="directory-card panel" to={tenantHref(site, item)}>
      <StoredImage className="store-logo" reference={item.logo} alt="" fallback={<span className="stat-icon"><Store size={25}/></span>}/>
      <h2>{name(item)}</h2><p className="muted"><MapPin size={15}/>{t(item.address)}</p><span className="text-link">{item.available ? t("Shop this store") : t("Browse catalog")}</span>
    </Link>)}</div>{!db.tenants.some(item => item.active) && <Empty title={t("No stores available")}/>}
  </main>
}

export function StoreLayout() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const site = useTenantSite()
  const { tenant, customerBase: base } = site
  const login = useMatch(joinRoute(base, 'login'))
  const registrationRedirect = useMatch(joinRoute(base, 'register'))
  const passwordReset = useMatch(joinRoute(base, 'forgot-password'))
  const home = useMatch({ path: joinRoute(base), end: true })
  const db = useDb()
  const session = useSession('customer:' + (tenant?.id ?? ''))
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [editingLocation, setEditingLocation] = useState(false)
  const [selectedAreas, setSelectedAreas] = useState<Record<string, string>>({})
  if (!tenant) return null
  if (login || registrationRedirect || passwordReset) return <main className="customer-auth-main"><Outlet key={tenant.id} context={tenant}/></main>
  const categories = db.categories.filter(item => item.tenantId === tenant.id && item.active && !item.archived).sort((a, b) => a.sort - b.sort)
  const area = selectedAreas[tenant.id] ?? loadDeliveryArea(tenant.id)
  const count = (db.carts[cartKey(tenant.id, session?.id)] ?? []).reduce((sum, item) => sum + item.quantity, 0)
  const phone = tenant.mobile.trim()
  const email = tenant.email.trim()
  const showPhone = phone && !/^900000010[0-2]$/.test(phone)
  const showEmail = email && !/@(?:[^@]+\.)?(?:test|example|localhost|invalid)$|@example\.(?:com|net|org)$/i.test(email)
  return <div className="store-layout"><div className="store-top"><div className="shell between"><Link to={businessHref(site)}><Store size={14}/> {t("Switch store")}</Link>
    <button className="link-btn location-btn" onClick={() => setEditingLocation(true)}><MapPin size={15}/>{t(area) || t("Set delivery area")}</button>
    <div className="row store-language"><span>{tenant.available ? t(tenant.hours) : t("Temporarily closed for orders")}</span><LanguageSwitch/></div></div></div>
    <header className="store-header"><div className="shell header-grid">
      <Link className="wordmark" to={joinRoute(base)}><StoreBrand tenant={tenant}/></Link>
      <form className="search-box" onSubmit={event => { event.preventDefault(); navigate(base + '/products' + (search.trim() ? '?q=' + encodeURIComponent(search.trim()) : '')) }}>
        <Search size={19}/><input aria-label={t("Search store products")} value={search} onChange={event => setSearch(event.target.value)} placeholder={t("Search groceries, brands and essentials")}/><button type="submit">{t("Search")}</button></form>
      <div className="header-actions">{session ? <CustomerMenu key={tenant.id} base={base}/> : <Link to={base + '/login'} className="header-action" aria-label={t('Sign in')}><UserRound size={20} aria-hidden="true"/><span>{t('Sign in')}</span></Link>}
        <Link to={base + '/wishlist'} className="header-action" aria-label={t('Wishlist')}><Heart size={20} aria-hidden="true"/><span>{t('Wishlist')}</span></Link>
        <Link to={base + '/cart'} className="header-action cart-link"><ShoppingBag size={19}/><span>{t("Cart")}</span><strong>{count}</strong></Link></div>
    </div></header>
    <nav className="store-nav"><div className="shell"><Link to={base + '/categories'}>{t("All categories")}</Link>
      {categories.map(item => <Link key={item.id} to={base + '/category/' + item.id}>{name(item)}</Link>)}<Link className="offer-link" to={base + '/offers'}>{t("Offers")}</Link>
    </div></nav>
    <main className="shell store-main"><Outlet key={tenant.id} context={tenant}/></main>
    {home && <footer className="store-footer"><div className="shell footer-grid">
      <div><strong>{name(tenant)}</strong>{tenant.address.trim() && <p>{t(tenant.address)}</p>}</div>
      {tenant.hours.trim() && <div><strong>{t("Store hours")}</strong><p>{t(tenant.hours)}</p></div>}
      {(showPhone || showEmail) && <div><strong>{t("Contact details")}</strong>
        {showPhone && <a href={'tel:' + phone}>{phone}</a>}
        {showEmail && <a href={'mailto:' + email}>{email}</a>}
      </div>}
    </div></footer>}
    {editingLocation && <Dialog title={t("Delivery area")} close={() => setEditingLocation(false)}>
      <DataForm schema={z.object({ area: required })} initial={{ area: deliversTo(tenant, area) ? area : '' }}
        fields={[{ name: 'area', label: 'Area', wide: true, ...(tenant.deliveryAreas?.length ? { type: 'select', options: [{ value: '', label: 'Choose an area' }, ...options(tenant.deliveryAreas)] } : {}) }]}
        label={t("Save delivery area")} submit={({ area }) => {
          if (!deliversTo(tenant, area)) return 'This store does not deliver to that area.'
          if (!saveDeliveryArea(tenant.id, area)) return 'Browser storage is unavailable.'
          setSelectedAreas(current => ({ ...current, [tenant.id]: area }))
          setEditingLocation(false)
        }}/>
    </Dialog>}
  </div>
}
