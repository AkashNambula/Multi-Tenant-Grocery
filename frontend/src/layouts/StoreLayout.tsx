import { useState } from 'react'
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { ChevronDown, ClipboardList, Grid2X2, Heart, House, MapPin, Search, ShoppingBag, Store, UserRound } from 'lucide-react'
import { BackButton } from '../components/common/BackButton'
import { StoreBrand } from '../components/common/StoreBrand'
import { DeliveryZoneDialog } from '../components/storefront/DeliveryZoneDialog'
import { CustomerMenu } from '../components/storefront/CustomerMenu'
import { useDb, useDeliveryZone, useSession, useTakingOrders } from '../hooks/useApp'
import { cartKey } from '../services/commerce'
import { whatsAppChatUrl } from '../services/orderWhatsApp'
import { LanguageSwitch, useCatalogText, useTranslation } from '../components/common/Language'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute } from '../services/tenantUrls'
import { Dialog } from '../components/common/ui'
import { MobileSearch, MobileTabs, useMobileLayout } from '../components/common/MobileApp'

const mobileTabs = [
  ['', 'Home', House, [undefined]],
  ['categories', 'Categories', Grid2X2, ['categories', 'category', 'products', 'product', 'offers']],
  ['wishlist', 'Wishlist', Heart, ['wishlist']],
  ['cart', 'Cart', ShoppingBag, ['cart', 'checkout']],
] as const

export function StoreLayout() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const site = useTenantSite()
  const { tenant, customerBase: base } = site
  const login = useMatch(joinRoute(base, 'login'))
  const registrationRedirect = useMatch(joinRoute(base, 'register'))
  const passwordReset = useMatch(joinRoute(base, 'forgot-password'))
  const home = useMatch({ path: joinRoute(base), end: true })
  const { pathname, search: routeSearch } = useLocation()
  const segments = pathname.slice(base.length).split('/').filter(Boolean)
  const section: string | undefined = segments.at(0)
  const backTo = section === 'checkout' ? base + '/cart'
    : section === 'addresses' || (section === 'my-orders' && segments.length === 1) ? base + '/profile'
      : section === 'my-orders' || section === 'order-success' ? base + '/my-orders'
        : section === 'category' ? base + '/categories' : joinRoute(base)
  const db = useDb()
  const session = useSession('customer:' + (tenant?.id ?? ''))
  const navigate = useNavigate()
  const [desktopSearch, setDesktopSearch] = useState('')
  const currentSearch = new URLSearchParams(routeSearch).get('q') ?? ''
  const [searchDraft, setSearchDraft] = useState<{ query: string; value: string }>()
  const search = searchDraft?.query === currentSearch ? searchDraft.value : currentSearch
  const [editingLocation, setEditingLocation] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const mobile = useMobileLayout()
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
  const searchFor = (query: string) => navigate(base + '/products' + (query.trim() ? '?q=' + encodeURIComponent(query.trim()) : ''))
  return <div className={'store-layout' + (mobile ? ' mobile-app' : '')}>{mobile ? <>
    <header className="mobile-app-header">
      <Link className="wordmark" to={joinRoute(base)}><StoreBrand tenant={tenant}/></Link>
      <button type="button" className="mobile-header-action" aria-haspopup="dialog"
        aria-label={selectedZone ? [t(selectedZone.area), t(selectedZone.city), selectedZone.pin].join(', ') : t('Set delivery area')}
        onClick={() => setEditingLocation(true)}><MapPin size={21} aria-hidden="true"/></button>
    </header>
    <div className="mobile-search-wrap"><MobileSearch label={t('Search store products')} value={search}
      change={value => setSearchDraft({ query: currentSearch, value })} submit={() => searchFor(search)}/>
      {!open && <p className="mobile-store-status">{t('Temporarily closed for orders')}</p>}
    </div>
  </> : <><div className="store-top"><div className="shell between"><Link to={businessHref(site)} aria-label={t('OneVisit home')}><Store size={14} aria-hidden="true"/> <span>{t("OneVisit home")}</span></Link>
    <button type="button" className="link-btn location-btn" aria-haspopup="dialog" onClick={() => setEditingLocation(true)}>
      <MapPin size={15} aria-hidden="true"/>
      <span>{selectedZone ? <>{t(selectedZone.area)} <small>{t(selectedZone.city)}, {selectedZone.pin}</small></> : t("Set delivery area")}</span>
      <ChevronDown size={14} aria-hidden="true"/>
    </button>
    <div className="row store-language"><span className={open ? 'store-hours' : 'store-closed'}>{open ? t(tenant.hours) : t("Temporarily closed for orders")}</span><LanguageSwitch/></div></div></div>
    <header className="store-header"><div className="shell header-grid">
      <Link className="wordmark" to={joinRoute(base)}><StoreBrand tenant={tenant}/></Link>
      <form className="search-box" role="search" onSubmit={event => { event.preventDefault(); searchFor(desktopSearch) }}>
        <Search size={19} aria-hidden="true"/><input aria-label={t("Search store products")} enterKeyHint="search" value={desktopSearch} onChange={event => setDesktopSearch(event.target.value)} placeholder={t("Search groceries, brands and essentials")}/><button type="submit">{t("Search")}</button></form>
      <div className="header-actions">{session ? <CustomerMenu key={tenant.id} base={base}/> : <Link to={base + '/login'} className="header-action" aria-label={t('Sign in')}><UserRound size={20} aria-hidden="true"/><span>{t('Sign in')}</span></Link>}
        <Link to={base + '/wishlist'} className="header-action" aria-label={t('Wishlist')} aria-current={section === 'wishlist' ? 'page' : undefined}><Heart size={20} aria-hidden="true"/><span>{t('Wishlist')}</span></Link>
        <Link to={base + '/cart'} className="header-action cart-link"><ShoppingBag size={19}/><span>{t("Cart")}</span><strong>{count}</strong></Link></div>
    </div></header>
    <nav className="store-nav"><div className="shell"><Link to={base + '/categories'}>{t("All categories")}</Link>
      {categories.map(item => <Link key={item.id} to={base + '/category/' + item.id}>{name(item)}</Link>)}<Link className="offer-link" to={base + '/offers'}>{t("Offers")}</Link>
    </div></nav></>}
    <main className="shell store-main">
      {!home && section !== 'product' && section !== 'cart' && (!mobile || !['categories', 'wishlist', 'profile', 'my-orders'].includes(section ?? '') || segments.length > 1)
        && <BackButton to={backTo} history={section !== 'order-success'}/>}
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
    {mobile && <MobileTabs label={t('Store navigation')} tabs={[
      ...mobileTabs.map(([path, label, icon, sections]) => ({ label: t(label), icon, to: joinRoute(base, path),
        active: sections.some(item => item === section), count: path === 'cart' ? count : undefined })),
      { label: t('Account'), icon: UserRound, active: ['profile', 'addresses', 'my-orders', 'order-success'].some(item => item === section), activate: () => setAccountOpen(true) },
    ]}/>}
    {mobile && accountOpen && <Dialog title={t('Account')} close={() => setAccountOpen(false)} restoreFocus>
      <nav className="mobile-sheet-links">
        <Link to={base + (session ? '/profile' : '/login')} onClick={() => setAccountOpen(false)}><UserRound size={19}/>{t(session ? 'My profile' : 'Sign in')}</Link>
        <Link to={base + '/my-orders'} onClick={() => setAccountOpen(false)}><ClipboardList size={19}/>{t('Orders')}</Link>
        {session && <Link to={base + '/addresses'} onClick={() => setAccountOpen(false)}><MapPin size={19}/>{t('Saved addresses')}</Link>}
        <Link to={businessHref(site)} onClick={() => setAccountOpen(false)}><Store size={19}/>{t('OneVisit home')}</Link>
      </nav>
      <div className="mobile-sheet-secondary"><LanguageSwitch/></div>
    </Dialog>}
    {editingLocation && <DeliveryZoneDialog key={tenant.id} tenant={tenant} current={selectedZone} close={() => setEditingLocation(false)}/>}
  </div>
}
