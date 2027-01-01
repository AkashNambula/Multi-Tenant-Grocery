import { useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, Boxes, ClipboardList, Grid2X2, Heart, House, LayoutDashboard, Minus, Package, Plus, Search, ShoppingBag, ShoppingBasket, Store, Tags, Trash2, TriangleAlert, UserRound, Users } from 'lucide-react'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Problem } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { AdminFrame } from '../../layouts/AdminLayout'
import { MobileDashboard, MobileHeading, MobilePromotion, MobileSearch, MobileTabs, useMobileLayout } from '../../components/common/MobileApp'
import { useTenantSite } from '../../context/TenantSite'
import { toast } from '../../hooks/useApp'
import { businessHref, demoHref, joinRoute } from '../../services/tenantUrls'
import { makeId, money } from '../../utils/format'
import { required } from '../../validations/forms'
import {
  demoImage, saveDemoProduct, setQuantity, toggleSaved, useDemoState, usePublicData,
  type Catalog, type Dashboard, type Product,
} from './demoWorkspace'
import './business.css'
import './demo.css'

export function OrderTable({ data }: { data: Dashboard }) {
  return <Table mobileCards rows={data.orders} getKey={order => order.id} empty="No demo orders" columns={[
    { title: 'Order', cell: order => <strong>{order.id}</strong> },
    { title: 'Customer', cell: order => data.customers.find(customer => customer.id === order.customerId)?.name },
    { title: 'Status', cell: order => <Badge tone={order.status === 'Delivered' ? 'green' : 'amber'}>{order.status}</Badge> },
    { title: 'Total', cell: order => money(order.total) },
  ]}/>
}

function AddToCart({ product, quantity = 0, compact = false }: { product: Product; quantity?: number; compact?: boolean }) {
  return <button type="button" className={'btn primary' + (compact ? ' demo-card-add' : '')} aria-label={'Add ' + product.name + ' to cart'}
    disabled={quantity >= product.stock} onClick={() => {
      setQuantity(product, quantity + 1)
      toast('Added to demo cart')
    }}>{compact && quantity > 0 && <span>{quantity}</span>}<Plus size={16} aria-hidden="true"/>
    {!compact && (product.stock === 0 ? 'Out of stock' : quantity >= product.stock ? 'Stock limit' : 'Add to cart')}</button>
}

function WishlistAction({ product, saved, className }: { product: Product; saved: boolean; className: string }) {
  return <button type="button" className={className} aria-label={'Save ' + product.name + ' to wishlist'} aria-pressed={saved} onClick={() => {
    toggleSaved(product.id)
    if (saved) toast('Removed from demo wishlist', 'destructive')
    else toast('Saved to demo wishlist')
  }}><Heart size={18} aria-hidden="true" fill={saved ? 'currentColor' : 'none'}/></button>
}

function ProductCards({ products, href, compact }: { products: Product[]; href: (product: Product) => string; compact?: boolean }) {
  const { cart, saved } = useDemoState()
  return <div className="demo-product-grid">{products.map(product => <article key={product.id} className="demo-product">
    <Link to={href(product)} className="demo-product-photo" aria-label={'View ' + product.name}>
      <img src={demoImage(product.image)} alt="" width={240} height={180} loading="lazy"/>
    </Link>
    <WishlistAction product={product} saved={saved.has(product.id)} className="demo-keep"/>
    <div className="demo-product-body"><h3><Link to={href(product)}>{product.name}</Link></h3><p>{product.pack}{compact && product.stock === 0 && ' · Out of stock'}</p>
      <strong>{money(product.price)}</strong><AddToCart product={product} quantity={cart[product.id]} compact={compact}/></div>
  </article>)}</div>
}

const departments = [
  ['staples', 'spices', 'oils', 'flour'],
  ['produce', 'dairy'],
  ['snacks', 'drinks'],
  ['care', 'bath'],
  ['household', 'cleaning'],
]

function relatedProducts(product: Product, products: Product[]) {
  const department = departments.find(group => group.includes(product.category)) ?? []
  const categories = [product.category, ...department.filter(category => category !== product.category)]
  return categories.flatMap(category => products.filter(item => item.category === category && item.id !== product.id)).slice(0, 4)
}

function Storefront({ data }: { data: Catalog }) {
  const site = useTenantSite()
  const { productId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const mobile = useMobileLayout()
  const results = useRef<HTMLElement>(null)
  const { cart, saved } = useDemoState()
  const [panel, setPanel] = useState<'cart' | 'wishlist'>()
  const [accountOpen, setAccountOpen] = useState(false)
  const [detailSearch, setDetailSearch] = useState('')
  const category = params.get('category') ?? ''
  const query = params.get('q') ?? ''
  const names = Object.fromEntries(data.categories.map(item => [item.id, item.name]))
  const selected = data.products.find(product => product.id === productId)
  const related = selected ? relatedProducts(selected, data.products) : []
  const filtered = data.products.filter(product => (!category || product.category === category)
    && (product.name + ' ' + names[product.category]).toLowerCase().includes(query.trim().toLowerCase()))
  const lines = data.products.filter(product => cart[product.id])
  const wishlist = data.products.filter(product => saved.has(product.id))
  const units = lines.reduce((total, product) => total + cart[product.id], 0)
  const subtotal = lines.reduce((total, product) => total + product.price * cart[product.id], 0)
  const search = params.size ? '?' + params.toString() : ''
  const catalog = joinRoute(site.customerBase)
  const browsing = params.get('view') === 'categories'
  const scrollToResults = () => results.current?.scrollIntoView({ block: 'start' })
  const productLink = (product: Product) => joinRoute(site.customerBase, 'product/' + product.id) + search
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return <div className={mobile ? 'mobile-app demo-mobile-store' : 'demo-store-frame'}>
    {mobile ? <>
      <header className="mobile-app-header"><Link className="wordmark" to={catalog}>{data.name}</Link>
        <button type="button" className="mobile-header-action" aria-label="Open demo account" aria-haspopup="dialog" onClick={() => setAccountOpen(true)}><UserRound size={21}/></button>
      </header>
      <div className="mobile-search-wrap"><MobileSearch label="Search demo groceries" value={productId ? detailSearch : query}
        change={productId ? setDetailSearch : value => filter('q', value)} submit={() => {
          if (productId) { navigate(catalog + (detailSearch.trim() ? '?q=' + encodeURIComponent(detailSearch.trim()) : '')); setDetailSearch('') }
          else scrollToResults()
        }}/><p className="mobile-demo-notice"><strong>Demo mode</strong><span>Changes reset on reload</span></p></div>
    </> : <>
    <div className="demo-notice"><div className="shell"><strong>Demo mode</strong><span>Sample data &middot; Changes reset on reload</span>
      <Link to={businessHref(site)} className="demo-home-link"><ArrowLeft size={15}/> Back to OneVisit</Link>
    </div></div>
    <header className="demo-shop-bar"><div className="shell">
      <Link className="wordmark" to={catalog}><span className="mark"><ShoppingBasket size={20}/></span>{data.name}</Link>
      <div className="row">
        <Link className="btn secondary" to={demoHref(site, true)}>Shop Admin Demo <ArrowRight size={15}/></Link>
        <button type="button" className="btn secondary" onClick={() => setPanel('wishlist')}><Heart size={17}/> Wishlist <span>{saved.size}</span></button>
        <button type="button" className="btn primary" onClick={() => setPanel('cart')}><ShoppingBag size={17}/> Cart <span>{units}</span></button>
      </div>
    </div></header>
    </>}
    <main>
    {selected ? <div className="shell demo-shop-content">
      <Link className="btn secondary breadcrumb" to={catalog + search}><ArrowLeft size={16}/> Back to groceries</Link>
      <section className="panel product-detail demo-product-detail">
        <div><img className="demo-detail-photo" src={demoImage(selected.image)} alt={selected.name} width={400} height={400}/></div>
        <div>
          <p className="muted">{names[selected.category]}</p>
          <div className="between"><h1>{selected.name}</h1>
            <WishlistAction product={selected} saved={saved.has(selected.id)} className="btn secondary demo-detail-wishlist"/>
          </div>
          <p className="demo-detail-price">{money(selected.price)}</p>
          <p>{selected.pack} &middot; {selected.stock} units available</p>
          <div><Badge tone={selected.stock ? 'green' : 'red'}>{selected.stock ? 'In stock' : 'Out of stock'}</Badge></div>
          <div className="row"><AddToCart product={selected} quantity={cart[selected.id]}/>
            {cart[selected.id] && <span className="muted" role="status">{cart[selected.id]} in your cart</span>}</div>
        </div>
      </section>
      {related.length > 0 && <section className="demo-related" aria-labelledby="demo-related-title">
        <div className="demo-section-heading"><h2 id="demo-related-title">Related products</h2>
          <Link className="text-link workspace-link" to={catalog + '?category=' + encodeURIComponent(selected.category)}>See category <ArrowRight size={16}/></Link>
        </div>
        <ProductCards products={related} href={productLink} compact={mobile}/>
      </section>}
    </div> : productId ? <div className="shell demo-shop-content"><Empty title="Demo product unavailable">
      <Link className="btn secondary" to={catalog}>Back to groceries</Link>
    </Empty></div> : <>
      {!mobile && <section className="demo-shop-hero"><div className="shell">
        <div><h1>Customer Store Demo</h1><a className="btn business-light" href="#demo-catalog">Browse groceries <ArrowRight size={15}/></a></div>
        <img src={demoImage('/customer-registration.webp')} alt="" width={900} height={1125}/>
      </div></section>}
      <div className="shell demo-shop-content" id="demo-catalog">
        {mobile && <h1 className="sr-only">Customer Store Demo</h1>}
        {mobile && !browsing && !query && !category && <MobilePromotion to={catalog + '?view=categories'} title="Fresh groceries"
          detail="Browse sample groceries" art={<img src={demoImage(data.categories.find(item => item.id === 'produce')?.image ?? '/customer-registration.webp')} alt=""/>}/>}
        {(!mobile || browsing || !query) && <section className="demo-category-section">
        <div className="demo-section-heading"><div><h2>{mobile ? 'Categories' : 'Shop by category'}</h2>{!mobile && <p>{data.categories.length} sample categories</p>}</div>
          {mobile && !browsing && <Link className="text-link" to={catalog + '?view=categories'}>View all</Link>}</div>
        <div className={'demo-category-grid' + (mobile && !browsing ? ' mobile-demo-shortcuts' : '')} aria-label="Grocery categories">
          {(!mobile || browsing) && <button type="button" className="demo-category" aria-pressed={!category} onClick={() => filter('category', '')}>
            <span className="demo-category-icon"><ShoppingBasket size={28}/></span><span>All categories</span>
          </button>}
          {data.categories.map(item => <button type="button" key={item.id} className="demo-category"
            aria-pressed={category === item.id} onClick={() => { filter('category', item.id); if (mobile) scrollToResults() }}>
            <img src={demoImage(item.image)} alt="" width={68} height={68} loading="lazy"/><span>{item.name}</span>
          </button>)}
        </div></section>}
        <section className="demo-catalog" ref={results}>
          <div className="demo-section-heading"><div><h2>{names[category] || (mobile && !query && !browsing ? 'Shop groceries' : 'All groceries')}</h2>
            {(!mobile || query) && <p>{filtered.length} {filtered.length === 1 ? 'product' : 'products'}</p>}</div>
            {!mobile && <label className="demo-search"><Search size={18} aria-hidden="true"/>
              <input type="search" aria-label="Search demo groceries" placeholder="Search groceries" value={query} onChange={event => filter('q', event.target.value)}/>
            </label>}
          </div>
          {filtered.length ? <ProductCards products={filtered} href={productLink} compact={mobile}/>
            : <Empty title="No matching groceries" detail="Try another search or category."/>}
        </section>
      </div>
    </>}
    {panel && <Dialog title={panel === 'cart' ? 'Demo cart' : 'Demo wishlist'} close={() => setPanel(undefined)} restoreFocus={mobile}>
      {(panel === 'cart' ? lines : wishlist).length ? <div className="demo-basket-lines">
        {(panel === 'cart' ? lines : wishlist).map(product => <div key={product.id} className="demo-basket-line">
          <img src={demoImage(product.image)} alt="" width={52} height={52}/>
          <div><strong>{product.name}</strong><p>{product.pack} · {money(product.price)}</p></div>
          {panel === 'cart' ? <div className="demo-line-actions">
            <div className="stepper">
              <button type="button" aria-label={'Decrease ' + product.name + ' quantity'} disabled={cart[product.id] === 1} onClick={() => setQuantity(product, cart[product.id] - 1)}><Minus size={14}/></button>
              <span aria-label={'Quantity of ' + product.name}>{cart[product.id]}</span>
              <button type="button" aria-label={'Increase ' + product.name + ' quantity'} disabled={cart[product.id] >= product.stock} onClick={() => setQuantity(product, cart[product.id] + 1)}><Plus size={14}/></button>
            </div>
            <button type="button" className="icon-btn danger-text" aria-label={'Remove ' + product.name + ' from cart'} onClick={() => {
              setQuantity(product, 0)
              toast('Removed from demo cart', 'destructive')
            }}><Trash2 size={16}/></button>
          </div> : <div className="demo-line-actions">
            <AddToCart product={product} quantity={cart[product.id]}/>
            <button type="button" className="icon-btn danger-text" aria-label={'Remove ' + product.name + ' from wishlist'} onClick={() => {
              toggleSaved(product.id)
              toast('Removed from demo wishlist', 'destructive')
            }}><Trash2 size={16}/></button>
          </div>}
        </div>)}
      </div> : <Empty title={panel === 'cart' ? 'Your cart is empty' : 'Your wishlist is empty'}/>}
      {panel === 'cart' && lines.length > 0 && <>
        <p className="demo-subtotal"><strong>Subtotal</strong><strong>{money(subtotal)}</strong></p>
        <details className="demo-checkout-review"><summary>Review demo checkout</summary>
          <p>{units} {units === 1 ? 'item' : 'items'} · {money(subtotal)} before delivery</p><p>Checkout preview only. No order is submitted.</p>
        </details>
      </>}
    </Dialog>}
    </main>
    {mobile && <MobileTabs label="Store navigation" tabs={[
      { label: 'Home', icon: House, to: catalog, active: !productId && !browsing && !category && !query, activate: () => window.scrollTo(0, 0) },
      { label: 'Categories', icon: Grid2X2, to: catalog + '?view=categories', active: browsing || !!category || !!query || !!productId, activate: () => window.scrollTo(0, 0) },
      { label: 'Wishlist', icon: Heart, activate: () => setPanel('wishlist'), count: saved.size, active: panel === 'wishlist' },
      { label: 'Cart', icon: ShoppingBag, activate: () => setPanel('cart'), count: units, active: panel === 'cart' },
      { label: 'Account', icon: UserRound, activate: () => setAccountOpen(true), active: accountOpen },
    ]}/>}
    {mobile && accountOpen && <Dialog title="Demo account" close={() => setAccountOpen(false)} restoreFocus>
      <p className="muted">Browse and try checkout without signing in. Demo checkout creates no orders, and changes reset when you reload.</p>
      <nav className="mobile-sheet-links"><Link to={demoHref(site, true)}><Store size={18}/>Shop Admin Demo</Link>
        <Link to={businessHref(site)}><ArrowLeft size={18}/>Back to OneVisit</Link></nav>
    </Dialog>}
  </div>
}

const adminTabs = [
  { path: '', name: 'Dashboard', icon: LayoutDashboard }, { path: 'products', name: 'Products', icon: Package },
  { path: 'categories', name: 'Categories', icon: Tags }, { path: 'inventory', name: 'Inventory', icon: Boxes },
  { path: 'orders', name: 'Orders', icon: ClipboardList }, { path: 'customers', name: 'Customers', icon: Users },
] as const
const productSchema = z.object({
  name: required.max(100), category: required, pack: required.max(40),
  price: z.number().min(0.01).max(1_000_000).multipleOf(0.01),
  stock: z.number().int().min(0).max(10_000),
})

function ShopAdmin({ data }: { data: Dashboard }) {
  const site = useTenantSite()
  const mobile = useMobileLayout()
  const { '*': section } = useParams()
  const navigate = useNavigate()
  const tab = adminTabs.find(item => item.path === (section ?? ''))?.name ?? 'Dashboard'
  const [editing, setEditing] = useState<Product | 'new'>()
  const [query, setQuery] = useState('')
  const active = editing === 'new' ? undefined : editing
  const categories = Object.fromEntries(data.categories.map(category => [category.id, category]))
  const products = data.products.filter(product => product.name.toLowerCase().includes(query.trim().toLowerCase()))
  const out = data.products.filter(product => product.stock === 0)
  const low = data.products.filter(product => product.stock > 0 && product.stock <= 5)
  const open = data.orders.filter(order => order.status !== 'Delivered')
  const stats = [
    ['Open orders', open.length, ClipboardList],
    ['Awaiting packing', open.filter(order => order.status === 'Order received').length, Package],
    ['Low-stock packs', low.length, TriangleAlert],
    ['Out-of-stock packs', out.length, Boxes],
  ] as const
  const home = joinRoute(site.shopBase)
  const ordersPath = joinRoute(site.shopBase, 'orders')
  const inventoryPath = joinRoute(site.shopBase, 'inventory')

  return <AdminFrame role="shop-admin" title="Shop Admin" demo caption="Shop Admin Demo"
    brand={<Link to={home} className="wordmark" aria-label={data.name}><span className="mark"><ShoppingBasket size={20}/></span>
      <span className="sidebar-label">{data.name}</span></Link>}
    items={adminTabs.map(({ path, name, icon }) => ({ key: path || 'dashboard', label: name, icon, to: joinRoute(site.shopBase, path), end: !path }))}
    onNavigate={() => setQuery('')}
    footer={<Link to={businessHref(site)} className="sidebar-logout" aria-label="Back to OneVisit">
      <ArrowLeft size={18}/><span className="sidebar-label">Back to OneVisit</span></Link>}
    toolbar={<><span>Shop Admin</span><Badge tone="amber">Demo mode</Badge>
      <Link className="btn secondary" to={demoHref(site)}>Customer Store Demo</Link></>}
    mobileExtras={<Link to={demoHref(site)}><ShoppingBasket size={18}/>Customer Store Demo</Link>}>
    {!mobile && <PageHead title="Shop Admin Demo" detail={tab}>
      <button type="button" className="btn primary" onClick={() => setEditing('new')}><Plus size={17}/> Add product</button>
    </PageHead>}
    {mobile && tab !== 'Dashboard' && <div className="mobile-demo-admin-title"><MobileHeading title={tab}/>
      <button type="button" className="btn primary" onClick={() => setEditing('new')}><Plus size={17}/> Add product</button>
    </div>}
    {mobile && tab === 'Dashboard' && <MobileDashboard subtitle={data.name} stats={[
      { label: 'Orders', value: data.orders.length },
      { label: 'Revenue', value: money(data.orders.filter(order => order.status === 'Delivered').reduce((sum, order) => sum + order.total, 0)) },
      { label: 'Low stock', value: low.length }, { label: 'Products', value: data.products.length },
    ]}
      actions={<><button type="button" className="btn primary" onClick={() => setEditing('new')}><Plus size={17}/> Add product</button>
        <Link className="btn secondary" to={ordersPath}>View orders</Link></>}
      listTitle="Recent orders" empty="No demo orders" rows={data.orders.slice(0, 3).map(order => ({
        id: order.id, title: order.id, detail: order.status + ' · ' + money(order.total), to: ordersPath,
      }))}
      status="Demo changes reset when you reload."/>}
    {!mobile && tab === 'Dashboard' && <>
      <section className="workspace-banner">
        <div><p>Store operations</p><h2>{data.name}</h2></div>
        <span className="workspace-indicator">Sample data &middot; Reload to reset</span>
      </section>
      <div className="stats-grid workspace-stats">{stats.map(([label, count, Icon]) => <article className="stat" key={label}>
        <div className="stat-icon"><Icon size={19} aria-hidden="true"/></div><span>{label}</span><strong>{count}</strong>
      </article>)}</div>
      <div className="workspace-grid">
        <section className="panel workspace-panel">
          <div className="between"><h2>Fulfillment queue</h2><Link className="text-link workspace-link" to={ordersPath}>View orders<ArrowUpRight size={15}/></Link></div>
          {open.length ? <ul className="workspace-list">{open.map(order => <li key={order.id}>
            <div><strong>{data.customers.find(customer => customer.id === order.customerId)?.name}</strong><small>{order.id}</small></div>
            <div className="workspace-order-state"><Badge tone="amber">{order.status}</Badge><small>{money(order.total)}</small></div>
          </li>)}</ul> : <Empty title="No open orders"/>}
        </section>
        <section className="panel workspace-panel">
          <div className="between"><h2>Stock alerts</h2><Link className="text-link workspace-link" to={inventoryPath}>View inventory<ArrowUpRight size={15}/></Link></div>
          {out.length + low.length ? <ul className="workspace-list">{[...out, ...low].map(product => <li key={product.id}>
            <div><strong>{product.name}</strong><small>{product.pack} &middot; {product.stock} available</small></div>
            <Badge tone={product.stock ? 'amber' : 'red'}>{product.stock ? 'Low stock' : 'Out of stock'}</Badge>
          </li>)}</ul> : <Empty title="No stock alerts"/>}
        </section>
      </div>
    </>}
      {(tab === 'Products' || tab === 'Inventory') && <section className="panel">
        <div className="demo-section-heading"><h2>{tab === 'Products' ? 'Product catalog' : 'Inventory levels'}</h2>
          <label className="demo-search"><Search size={17}/><input type="search" aria-label="Search products" placeholder="Search products" value={query} onChange={event => setQuery(event.target.value)}/></label>
        </div>
        <Table mobileCards rows={products} getKey={product => product.id} empty="No matching products" columns={[
          { title: 'Product', cell: product => <span className="demo-table-product"><img src={demoImage(product.image)} alt="" width={36} height={36}/><strong>{product.name}</strong></span> },
          { title: 'Category', cell: product => categories[product.category]?.name },
          { title: 'Pack', cell: product => product.pack },
          { title: tab === 'Inventory' ? 'Available units' : 'Price', cell: product => tab === 'Inventory' ? product.stock : money(product.price) },
          { title: 'Action', cell: product => <button type="button" className="link-btn" onClick={() => setEditing(product)}>
            {tab === 'Inventory' ? 'Edit stock' : 'Edit product'}</button> },
        ]}/>
      </section>}
      {tab === 'Categories' && <section className="panel"><h2>Store categories</h2><Table mobileCards rows={data.categories} getKey={category => category.id}
        columns={[{ title: 'Category', cell: category => category.name }, { title: 'Products', cell: category => data.products.filter(product => product.category === category.id).length }]}/></section>}
      {tab === 'Orders' && <section className="panel"><h2>Sample orders</h2><OrderTable data={data}/></section>}
      {tab === 'Customers' && <section className="panel"><h2>Sample customers</h2><Table mobileCards rows={data.customers} getKey={customer => customer.id}
        columns={[{ title: 'Customer', cell: customer => customer.name }, { title: 'Orders', cell: customer => data.orders.filter(order => order.customerId === customer.id).length }]}/></section>}
    {editing && <Dialog title={active ? 'Edit demo product' : 'Add demo product'} close={() => setEditing(undefined)}>
      <p className="muted">The change applies to both demos in this tab until you reload.</p>
      <DataForm schema={productSchema} label={active ? 'Save changes' : 'Add to demo catalog'}
        initial={active ?? { name: '', category: data.categories[0].id, pack: '', price: 0, stock: 0 }}
        fields={[
          { name: 'name', label: 'Product name', wide: true },
          { name: 'category', label: 'Category', type: 'select', options: data.categories.map(item => ({ value: item.id, label: item.name })) },
          { name: 'pack', label: 'Pack size', placeholder: '500 g' },
          { name: 'price', label: 'Price (₹)', type: 'number' },
          { name: 'stock', label: 'Stock units', type: 'number' },
        ]} submit={values => {
          const category = categories[values.category]
          if (!category) return 'Choose a valid category.'
          saveDemoProduct({ ...values, id: active?.id ?? 'demo-new-' + makeId(), image: active?.image ?? category.image })
          if (!active) { setQuery(''); navigate(joinRoute(site.shopBase, 'products')) }
          setEditing(undefined)
          toast(active ? 'Demo product updated' : 'Demo product added')
        }}/>
    </Dialog>}
  </AdminFrame>
}

export function DemoPage({ admin = false }: { admin?: boolean }) {
  const site = useTenantSite()
  const source = usePublicData<Catalog | Dashboard>(admin ? '/demo/dashboard' : '/demo/catalog')
  const { products } = useDemoState()
  const data = source.data
  const merged = data && { ...data, products: Object.values({
    ...Object.fromEntries(data.products.map(product => [product.id, product])), ...products,
  }) }
  return <div className={'demo-page' + (admin ? ' demo-admin-page' : '')}>
    {source.error ? <div className="shell"><Problem>{source.error}</Problem><button className="btn secondary" onClick={source.retry}>Retry</button>
      <Link className="btn secondary" to={businessHref(site)}>Back to OneVisit</Link></div>
      : !merged ? <p className="loading" role="status">Loading demo?</p>
      : 'orders' in merged ? <ShopAdmin data={merged}/> : <Storefront data={merged}/>}
  </div>
}
