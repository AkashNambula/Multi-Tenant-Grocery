import { useState } from 'react'
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { ChevronDown, Heart, MapPin, Search, ShoppingBag, ShoppingBasket, Store, UserRound } from 'lucide-react'
import { BackButton } from '../components/common/BackButton'
import { Empty } from '../components/common/ui'
import { StoredImage } from '../components/common/StoredImage'
import { StoreBrand } from '../components/common/StoreBrand'
import { DeliveryZoneDialog } from '../components/storefront/DeliveryZoneDialog'
import { CustomerMenu } from '../components/storefront/CustomerMenu'
import { toast, useDb, useDeliveryZone, useSession, useTakingOrders } from '../hooks/useApp'
import { cartKey } from '../services/commerce'
import { whatsAppChatUrl } from '../services/orderWhatsApp'
import { takingOrders } from '../services/storeHours'
import { LanguageSwitch, useCatalogText, useTranslation } from '../components/common/Language'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute, tenantHref } from '../services/tenantUrls'

import { downloadLegacyData, hasLegacyData } from '../services/legacyExport'
import { errorMessage } from '../services/workspace'

export function Directory() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const db = useDb()
  const site = useTenantSite()
  return <main className="directory shell"><div className="between"><div className="wordmark"><span className="mark"><ShoppingBasket size={21}/></span>{db.superSettings.name}</div><LanguageSwitch/></div>
    <div className="directory-head"><h1>{t("Shop your local grocery store")}</h1><p>{t("Choose a store to browse groceries, kirana staples and daily essentials.")}</p></div>
    {hasLegacyData() && <button className="btn secondary" title="Contains private customer and order records"
      onClick={() => void downloadLegacyData().catch(error => toast(errorMessage(error), 'error'))}>Export previous browser data</button>}
    <div className="directory-grid">{db.tenants.filter(item => item.active).map(item => <Link key={item.id} className="directory-card panel" to={tenantHref(site, item)}>
      <StoredImage className="store-logo" reference={item.logo} alt="" fallback={<span className="stat-icon"><Store size={25}/></span>}/>
      <h2>{name(item)}</h2><p className="muted"><MapPin size={15}/>{t(item.address)}</p><span className="text-link">{takingOrders(item) ? t("Shop this store") : t("Browse catalog")}</span>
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
  const { pathname } = useLocation()
  const segments = pathname.slice(base.length).split('/').filter(Boolean)
  const section = segments[0]
  const backTo = section === 'checkout' ? base + '/cart'
    : section === 'addresses' || (section === 'my-orders' && segments.length === 1) ? base + '/profile'
      : section === 'my-orders' || section === 'order-success' ? base + '/my-orders'
        : section === 'category' ? base + '/categories' : joinRoute(base)
  const db = useDb()
  const session = useSession('customer:' + (tenant?.id ?? ''))
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [editingLocation, setEditingLocation] = useState(false)
  const selectedZone = useDeliveryZone(tenant)
  const open = useTakingOrders(tenant)
  if (!tenant) return null
  if (login || registrationRedirect || passwordReset) return <main className="customer-auth-main"><Outlet key={tenant.id} context={tenant}/></main>
  const categories = db.categories.filter(item => item.tenantId === tenant.id && item.active && !item.archived).sort((a, b) => a.sort - b.sort)
  const count = (db.carts[cartKey(tenant.id, session?.id)] ?? []).reduce((sum, item) => sum + item.quantity, 0)
  const phone = tenant.mobile.trim()
  const email = tenant.email.trim()
  const whatsapp = tenant.whatsapp.trim()
  const chat = whatsAppChatUrl(whatsapp)
  return <div className="store-layout"><div className="store-top"><div className="shell between"><Link to={businessHref(site)}><Store size={14}/> {t("Switch store")}</Link>
    <button type="button" className="link-btn location-btn" aria-haspopup="dialog" onClick={() => setEditingLocation(true)}>
      <MapPin size={15} aria-hidden="true"/>
      <span>{selectedZone ? <>{t(selectedZone.area)} <small>{t(selectedZone.city)}, {selectedZone.pin}</small></> : t("Set delivery area")}</span>
      <ChevronDown size={14} aria-hidden="true"/>
    </button>
    <div className="row store-language"><span>{open ? t(tenant.hours) : t("Temporarily closed for orders")}</span><LanguageSwitch/></div></div></div>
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
    <main className="shell store-main">
      {!home && section !== 'product' && section !== 'cart' && <BackButton to={backTo} history={section !== 'order-success'}/>}
      <Outlet key={tenant.id} context={tenant}/>
    </main>
    {home && <footer className="store-footer"><div className="shell footer-grid">
      <div><strong>{name(tenant)}</strong>{tenant.address.trim() && <p>{t(tenant.address)}</p>}</div>
      {tenant.hours.trim() && <div><strong>{t("Store hours")}</strong><p>{t(tenant.hours)}</p></div>}
      {(phone || email || chat) && <div><strong>{t("Contact details")}</strong>
        {email && <a href={'mailto:' + email}>{t("Email address")} · {email}</a>}
        {phone && <a href={'tel:' + phone}>{t("Mobile number")} · {phone}</a>}
        {chat && <a href={chat} target="_blank" rel="noopener noreferrer">{t("WhatsApp number")} · {whatsapp}</a>}
      </div>}
    </div></footer>}
    {editingLocation && <DeliveryZoneDialog key={tenant.id} tenant={tenant} current={selectedZone} close={() => setEditingLocation(false)}/>}
  </div>
}
