import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Boxes, ClipboardList, FileText, Heart, LayoutDashboard, Link2, Mail, Menu, PackageCheck, ShoppingBag, ShoppingBasket, Store, X } from 'lucide-react'
import { z } from 'zod'
import { Badge, Problem } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'
import { useTenantSite } from '../../context/TenantSite'
import { downloadLegacyData, hasLegacyData } from '../../services/legacyExport'
import { api, ApiError } from '../../services/apiClient'
import { demoHref } from '../../services/tenantUrls'
import { errorMessage } from '../../services/workspace'
import { toast } from '../../hooks/useApp'
import { customerEmail, mobile, required } from '../../validations/forms'
import { money } from '../../utils/format'
import { demoImage, usePublicData, type Dashboard, type Product } from './demoWorkspace'
import './business.css'

const requestSchema = z.object({
  owner: required.max(200), storeName: required.max(200), email: customerEmail, phone: mobile,
  location: required.max(200), message: z.string().trim().max(4000),
})

function RequestStore() {
  const [sent, setSent] = useState(false)
  return sent ? <div className="business-receipt success-text" role="status"><PackageCheck size={28}/>
    <div><h3>Request received</h3><p>We'll follow up at the email address you provided.</p></div></div>
    : <DataForm schema={requestSchema} label="Submit store request" initial={{ owner: '', storeName: '', email: '', phone: '', location: '', message: '' }}
      fields={[
        { name: 'owner', label: 'Owner name', autoComplete: 'name' },
        { name: 'storeName', label: 'Store name', autoComplete: 'organization' },
        { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
        { name: 'phone', label: 'Phone', type: 'tel', autoComplete: 'tel' },
        { name: 'location', label: 'Location', autoComplete: 'address-level2', wide: true },
        { name: 'message', label: 'Message (optional)', type: 'textarea', wide: true },
      ]} submit={async values => {
        try {
          await api('/business/store-requests', { method: 'POST', body: values, credentials: 'omit' })
          setSent(true)
        } catch (error) {
          return error instanceof ApiError && error.status === 429 ? 'Too many requests. Please try again in 15 minutes.' : errorMessage(error)
        }
      }}/>
}

function ProductGrid({ products }: { products: Product[] }) {
  return <div className="demo-products">{products.map(product => <article key={product.id}>
    <img src={demoImage(product.image)} alt="" width={240} height={160} loading="lazy"/>
    <div><h3>{product.name}</h3><p>{product.pack}<strong>{money(product.price)}</strong></p></div>
  </article>)}</div>
}

function StorefrontPreview({ data }: { data?: Dashboard }) {
  if (!data) return null
  const products = data.products.filter(product => ['demo-rice', 'demo-apples', 'demo-milk'].includes(product.id))
  return <div className="business-preview-surface">
    <div className="business-preview-bar"><strong>{data.name}</strong><span aria-hidden="true"><Heart size={16}/><ShoppingBag size={16}/></span></div>
    <div className="business-preview-categories" aria-label="Sample grocery categories">
      {data.categories.slice(0, 3).map(category => <span key={category.id}>{category.name}</span>)}
    </div>
    <ProductGrid products={products}/>
  </div>
}

const sections = [['home', 'Home'], ['features', 'Features'], ['how-it-works', 'How it works'],
  ['live-demo', 'Live Demo'], ['contact', 'Contact']] as const

export function Landing() {
  const site = useTenantSite()
  const contact = usePublicData<{ email: string }>('/business')
  const preview = usePublicData<Dashboard>('/demo/dashboard')
  const [showNavigation, setShowNavigation] = useState(false)
  const navigationToggle = useRef<HTMLButtonElement>(null)
  const supportEmail = contact.data?.email && !contact.data.email.endsWith('.test') ? contact.data.email : undefined
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1))
    if (!target) return
    const frame = window.requestAnimationFrame(() => target.scrollIntoView())
    return () => window.cancelAnimationFrame(frame)
  }, [])
  return <main className="business-site" id="home">
    <header className="business-header" onKeyDown={event => {
      if (event.key === 'Escape' && showNavigation) {
        setShowNavigation(false)
        navigationToggle.current?.focus()
      }
    }}><div className="shell">
      <a className="wordmark" href="#home" onClick={() => setShowNavigation(false)}><span className="mark"><ShoppingBasket size={20}/></span>OneVisit</a>
      <button ref={navigationToggle} type="button" className="icon-btn business-menu-toggle" aria-controls="business-navigation"
        aria-expanded={showNavigation} aria-label={showNavigation ? 'Close navigation' : 'Open navigation'}
        onClick={() => setShowNavigation(!showNavigation)}>{showNavigation ? <X size={22}/> : <Menu size={22}/>}</button>
      <nav id="business-navigation" className={showNavigation ? 'business-menu-open' : undefined} aria-label="Business navigation">
        {sections.map(([id, label]) => <a key={id} href={'#' + id} onClick={() => setShowNavigation(false)}>{label}</a>)}
      </nav>
      <a className="btn primary" href="#request-store" onClick={() => setShowNavigation(false)}>Request a Store</a>
    </div></header>
    <section className="business-hero">
      <div className="shell business-hero-grid">
        <div>
          <h1>Take your grocery store online.</h1>
          <p>Give customers a storefront of your own. Manage products, stock, and orders from one Shop Admin dashboard.</p>
          <div className="row"><a className="btn business-light" href="#live-demo">Explore Live Demo <ArrowRight size={17}/></a>
            <a className="btn business-outline" href="#request-store">Request a Store</a></div>
        </div>
        <img src={import.meta.env.BASE_URL + 'customer-registration.webp'} alt="Fresh groceries in a paper shopping bag" width={900} height={1125} fetchPriority="high"/>
      </div>
    </section>
    <section id="features" className="shell business-section">
      <div className="business-section-heading">
        <h2>Built for local grocery stores</h2>
        <p>A storefront customers can shop and a dashboard your team can run.</p>
      </div>
      <div className="business-feature-grid">
        <article className="business-feature-store">
          <div className="business-feature-copy"><span className="business-feature-icon"><Store size={22}/></span>
            <h3>Give shoppers a store worth coming back to</h3>
            <p>Group groceries into categories, offer familiar pack sizes, and let customers build a basket or save their favourites.</p>
            <Link className="text-link" to={demoHref(site)}>Try the storefront <ArrowRight size={16}/></Link>
          </div>
        </article>
        <article className="business-feature-support"><span className="business-feature-icon"><Boxes size={22}/></span>
          <h3>Keep shelves up to date</h3><p>Add products, set prices and pack sizes, and see what needs restocking.</p>
          <Link className="text-link" to={demoHref(site, true)}>Explore Shop Admin <ArrowRight size={16}/></Link>
        </article>
        <article className="business-feature-support"><span className="business-feature-icon"><ClipboardList size={22}/></span>
          <h3>Manage local orders</h3><p>Define delivery areas, follow each order from received to delivered, and keep customers informed.</p>
        </article>
      </div>
    </section>
    <section id="how-it-works" className="business-band workflow-band"><div className="shell business-section business-workflow">
      <div className="business-workflow-side"><h2>How it works</h2>
        <p>From your request to a storefront you can share with customers.</p>
        <a className="btn business-light" href="#request-store">Request a Store <ArrowRight size={17}/></a>
      </div>
      <ol className="business-steps">
        <li><span><FileText size={20}/></span><div><h3>Tell us about your store</h3><p>Share your store name, location, and contact details for review.</p></div></li>
        <li><span><Mail size={20}/></span><div><h3>Set up your Shop Admin account</h3><p>After approval, use the secure setup link in your welcome email. Your storefront and Shop Admin links are included.</p></div></li>
        <li><span><Boxes size={20}/></span><div><h3>Add products and delivery areas</h3><p>Organise your catalog and set prices, stock, and local delivery coverage.</p></div></li>
        <li><span><Link2 size={20}/></span><div><h3>Share your storefront</h3><p>Send customers your store link and manage incoming orders from your dashboard.</p></div></li>
      </ol>
    </div></section>
    <section id="live-demo" className="shell business-section">
      <div className="business-section-heading"><h2>Explore the live demo</h2>
        <p>Try both sides of the store. Your changes apply in this tab and reset when you reload.</p></div>
      {preview.error && <><Problem>{preview.error}</Problem><button className="btn secondary" onClick={preview.retry}>Retry previews</button></>}
      <div className="business-previews">
        <article className="panel">
          <div className="business-preview-title"><ShoppingBasket size={21}/><h3>Customer storefront</h3></div>
          <p>Browse categories, save favourites, and build a sample cart.</p>
          <StorefrontPreview data={preview.data}/>
          <Link className="btn primary" to={demoHref(site)}>Customer Store Demo <ArrowRight size={16}/></Link>
        </article>
        <article className="panel">
          <div className="business-preview-title"><LayoutDashboard size={21}/><h3>Shop Admin dashboard</h3></div>
          <p>Add a sample product, edit inventory, and inspect orders.</p>
          <div className="business-preview-surface">
            <div className="business-preview-bar"><strong>Overview</strong><span>Sample data</span></div>
            {preview.data && <>
              <div className="business-preview-stats"><div><strong>{preview.data.products.length}</strong> Products</div>
                <div><strong>{preview.data.orders.length}</strong> Orders</div><div><strong>{preview.data.categories.length}</strong> Categories</div></div>
              <ul className="business-preview-orders">{preview.data.orders.slice(0, 2).map(order => <li key={order.id}>
                <strong>{order.id}</strong><Badge tone={order.status === 'Delivered' ? 'green' : 'amber'}>{order.status}</Badge>
                <span>{money(order.total)}</span></li>)}</ul>
            </>}
          </div>
          <Link className="btn primary" to={demoHref(site, true)}>Shop Admin Demo <ArrowRight size={16}/></Link>
        </article>
      </div>
    </section>
    <section className="business-band"><div className="shell business-section business-request">
      <div id="contact"><Mail size={27}/><h2>Let's talk about your store</h2><p>Tell us where you operate and how to reach you.</p>
        {supportEmail && <a className="text-link" href={'mailto:' + supportEmail}>{supportEmail}</a>}</div>
      <div id="request-store" className="panel"><h2>Request a Store</h2><RequestStore/></div>
    </div></section>
    <footer className="shell business-footer"><a className="wordmark" href="#home">OneVisit</a><a className="text-link" href="#contact">Contact</a>
      {hasLegacyData() && <button className="link-btn" onClick={() => void downloadLegacyData().catch(error => toast(errorMessage(error), 'error'))}>Export previous browser data</button>}
    </footer>
  </main>
}
