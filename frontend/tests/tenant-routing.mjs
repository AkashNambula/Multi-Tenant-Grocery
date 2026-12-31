import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, cacheDir: '.vite/tenant-tests', appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false, watch: null, preTransformRequests: false },
})
try {
  const { migrateSeedSlugs, resolveTenant, suggestStoreSlug, validateStoreSlug } = await vite.ssrLoadModule('/src/services/tenantResolver.ts')
  const { storeUrls } = await vite.ssrLoadModule('/src/services/tenantUrls.ts')
  const { tenants, products } = JSON.parse(readFileSync(new URL('../../backend/data/demo.json', import.meta.url), 'utf8'))
  const { takingOrders } = await vite.ssrLoadModule('/src/services/storeHours.ts')
  const { packStockStatus, deliveryRule } = await vite.ssrLoadModule('/src/services/commerce.ts')
  assert.equal(takingOrders(tenants[0], new Date('2026-12-30T02:29:00Z')), false)
  assert.equal(takingOrders(tenants[0], new Date('2026-12-30T02:30:00Z')), true)
  const shop = { ...tenants[0], hours: '22:00 - 06:00' }
  assert.equal(takingOrders(shop, new Date('2026-12-30T16:30:00Z')), true)
  assert.equal(takingOrders(shop, new Date('2026-12-31T00:30:00Z')), false)
  assert.equal(takingOrders({ ...shop, availability: 'open' }, new Date('2026-12-31T00:30:00Z')), true)
  assert.equal(takingOrders({ ...shop, availability: 'closed' }, new Date('2026-12-30T16:30:00Z')), false)
  assert.equal(packStockStatus({ ...products[0].variants[0], stock: 1, stockOverride: 'In stock' }, 0, 2), 'Out of stock')
  const zone = { area: 'Green Park', city: 'Hyderabad', pin: '500081', delivery: 42, minimum: 115 }
  shop.deliveryRules = [zone]
  assert.equal(deliveryRule(shop, { ...zone, area: ' green park ' }), zone)
  assert.equal(deliveryRule(tenants[1], zone), undefined)
  const config = { baseDomain: 'onevisit.site', routingMode: 'auto' }
  const resolveSite = (host, pathname = '/', options = config) => resolveTenant(host, pathname, tenants, options)
  assert.equal(resolveSite('onevisit.site').application, 'business')
  assert.equal(resolveSite('www.onevisit.site').application, 'business')
  assert.equal(resolveSite('admin.onevisit.site', '/stores').application, 'super-admin')
  assert.equal(resolveSite('Lakshmi.onevisit.site.', '/admin/orders').tenant.id, 'lakshmi')
  assert.equal(resolveSite('lakshmi.onevisit.site', '/admin/orders').application, 'shop-admin')
  assert.equal(resolveSite('venkateswara.onevisit.site', '/products').tenant.id, 'venkat')
  assert.equal(resolveSite('freshmart.onevisit.site').tenant.id, 'fresh')
  assert.equal(resolveSite('localhost', '/store/lakshmi/admin').application, 'shop-admin')
  assert.equal(resolveSite('127.0.0.1', '/store/sri-lakshmi-kirana/products').tenant.id, 'lakshmi')
  assert.equal(resolveSite('localhost', '/super-admin').application, 'super-admin')
  assert.equal(resolveSite('localhost', '/store/', config).application, 'not-found')
  assert.equal(resolveSite('localhost', '/store/bad_slug').application, 'not-found')
  assert.equal(resolveSite('missing.onevisit.site').application, 'not-found')
  for (const host of ['api.onevisit.site', 'assets.onevisit.site', 'mail.onevisit.site', 'deep.lakshmi.onevisit.site', 'lakshmi.onevisit.site.invalid']) {
    assert.equal(resolveSite(host).application, 'unsupported')
  }
  assert.equal(resolveSite('preview.example.test', '/store/lakshmi', { ...config, routingMode: 'path' }).tenant.id, 'lakshmi')
  assert.equal(resolveSite('localhost', '/store/lakshmi', { ...config, routingMode: 'subdomain' }).application, 'unsupported')
  tenants.find(item => item.id === 'venkat').active = false
  assert.equal(resolveSite('venkateswara.onevisit.site', '/admin').application, 'unavailable')
  assert.equal(resolveSite('localhost', '/store/venkateswara').application, 'unavailable')
  assert.equal(suggestStoreSlug('  North & Fresh  '), 'north-fresh')
  assert.equal(validateStoreSlug('north-fresh-2', tenants), '')
  assert.match(validateStoreSlug('', tenants), /Enter/)
  for (const slug of ['lakshmi', 'LAKSHMI', 'sri-lakshmi-kirana']) assert.match(validateStoreSlug(slug, tenants), /already in use/)
  for (const slug of ['admin', 'API', 'smtp', 'status']) assert.match(validateStoreSlug(slug, tenants), /reserved/)
  for (const slug of ['bad slug', 'bad_slug', '-bad', 'bad-', 'Bad']) assert.match(validateStoreSlug(slug, tenants), /lowercase/)
  assert.match(validateStoreSlug('a'.repeat(64), tenants), /63/)
  assert.equal(validateStoreSlug('a'.repeat(63), tenants), '')
  const legacy = [{ ...tenants[0], slug: 'sri-lakshmi-kirana' }]
  migrateSeedSlugs(legacy)
  assert.equal(legacy[0].slug, 'lakshmi')
  assert.equal(legacy[0].id, tenants[0].id)
  const conflict = [{ ...legacy[0], slug: 'sri-lakshmi-kirana' }, { ...legacy[0], id: 'other-store', slug: 'lakshmi' }]
  migrateSeedSlugs(conflict)
  assert.equal(conflict[0].slug, 'sri-lakshmi-kirana')
  assert.equal(resolveTenant('lakshmi.onevisit.site', '/', conflict, config).tenant.id, 'other-store')
  assert.deepEqual(storeUrls('north-fresh', 'http://127.0.0.1:5199'), {
    local: { storefront: 'http://127.0.0.1:5199/store/north-fresh', admin: 'http://127.0.0.1:5199/store/north-fresh/admin', adminLogin: 'http://127.0.0.1:5199/store/north-fresh/admin/login' },
    production: { storefront: 'https://north-fresh.onevisit.site', admin: 'https://north-fresh.onevisit.site/admin', adminLogin: 'https://north-fresh.onevisit.site/admin/login' },
  })
} finally {
  await vite.close()
}

const chrome = [
  process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(file => file && existsSync(file))
assert(chrome, 'Set CHROME_PATH to a Chrome, Chromium or Edge executable.')
const dist = resolve('dist')
assert(existsSync(resolve(dist, 'index.html')), 'Run npm run build before testing tenant hostnames.')
const browser = await chromium.launch({ executablePath: chrome })
try {
  const context = await browser.newContext()
  const apiUpstream = process.env.API_UPSTREAM ?? 'http://127.0.0.1:8001'
  // Serve the build at simulated hostnames and forward API requests to the local service.
  await context.route('**/*', async route => {
    const { hostname, pathname, search } = new URL(route.request().url())
    if (hostname === 'api.onevisit.site' && pathname.startsWith('/api/')) return route.fulfill({ response: await route.fetch({ url: apiUpstream + pathname + search }) })
    const path = resolve(dist, '.' + pathname)
    const asset = path.startsWith(dist + (process.platform === 'win32' ? '\\' : '/')) && existsSync(path) && extname(path)
    if (asset) return route.fulfill({ path })
    if (route.request().isNavigationRequest()) return route.fulfill({ path: resolve(dist, 'index.html') })
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const heading = name => page.getByRole('heading', { name, exact: true })
  const visit = async (url, title) => { await page.goto(url); await heading(title).waitFor() }
  const signIn = async (username, destination) => {
    await page.getByLabel('Username', { exact: true }).fill(username)
    await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(destination)
  }
  await visit('https://onevisit.site/', 'Take your grocery store online.')
  assert.equal(await page.getByRole('link', { name: /Sri Lakshmi Kirana Store/ }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'Customer Store Demo' }).getAttribute('href'), 'https://demo.onevisit.site')
  await visit('https://demo.onevisit.site/', 'Customer Store Demo')
  await page.getByRole('link', { name: 'View Toor dal', exact: true }).click()
  await page.waitForURL('https://demo.onevisit.site/product/demo-dal')
  await heading('Toor dal').waitFor()
  await page.getByRole('region', { name: 'Related products' }).getByRole('link', { name: 'View Basmati rice', exact: true }).waitFor()
  await visit('https://demo.onevisit.site/admin/inventory', 'Shop Admin Demo')
  await heading('Inventory levels').waitFor()
  await visit('https://admin.onevisit.site/', 'Super Admin sign in')
  await signIn('superadmin', 'https://admin.onevisit.site/dashboard')
  await page.getByRole('link', { name: 'Stores', exact: true }).click()
  await page.waitForURL('https://admin.onevisit.site/stores')
  await heading('Stores').waitFor()
  await page.getByRole('link', { name: 'Venkateswara Supermarket', exact: true }).click()
  await heading('Venkateswara Supermarket').waitFor()
  assert.equal(await page.getByRole('link', { name: 'Preview Shop Admin Portal', exact: true }).getAttribute('href'), 'https://venkateswara.onevisit.site/admin')
  await visit('https://lakshmi.onevisit.site/products', 'All groceries')
  await page.reload()
  await heading('All groceries').waitFor()
  await page.getByRole('link', { name: 'Basmati Rice', exact: true }).first().click()
  await page.waitForURL('https://lakshmi.onevisit.site/product/lakshmi-grains-0?*')
  await heading('Basmati Rice').waitFor()
  const heart = page.getByRole('button', { name: 'Save Basmati Rice to wishlist', exact: true })
  await heart.click()
  await page.locator('button[aria-pressed="true"][aria-label="Save Basmati Rice to wishlist"]').waitFor()
  await page.getByRole('link', { name: 'Wishlist', exact: true }).click()
  await heading('Wishlist').waitFor()
  await page.reload()
  await heart.waitFor()
  assert.equal(await heart.getAttribute('aria-pressed'), 'true')
  await visit('https://venkateswara.onevisit.site/wishlist', 'Wishlist')
  await page.getByRole('heading', { name: 'Your wishlist is empty' }).waitFor()
  await visit('https://lakshmi.onevisit.site/wishlist', 'Wishlist')
  await heart.click()
  await page.getByRole('heading', { name: 'Your wishlist is empty' }).waitFor()
  await visit('https://lakshmi.onevisit.site/admin', 'Shop Admin sign in')
  await page.getByLabel('Username', { exact: true }).fill('venkat.admin')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'access is disabled' }).waitFor()
  await signIn('lakshmi.admin', 'https://lakshmi.onevisit.site/admin/dashboard')
  await page.getByRole('link', { name: 'Orders', exact: true }).click()
  await page.waitForURL('https://lakshmi.onevisit.site/admin/orders')
  await page.getByRole('link', { name: 'DB-1000', exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'DB-1200', exact: true }).count(), 0)
  await visit('https://venkateswara.onevisit.site/admin', 'Shop Admin sign in')
  await signIn('venkat.admin', 'https://venkateswara.onevisit.site/admin/dashboard')
  await page.getByRole('link', { name: 'Orders', exact: true }).click()
  await page.getByRole('link', { name: 'DB-1200', exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'DB-1000', exact: true }).count(), 0)
  for (const path of ['/', '/admin', '/admin/orders']) await visit('https://missing.onevisit.site' + path, 'Store not found')
  await visit('https://api.onevisit.site/', 'Unsupported hostname')
  await visit('https://lakshmi.onevisit.site.invalid/', 'Unsupported hostname')
  await visit('https://onevisit.site/super-admin', 'Page unavailable')
  await visit('https://freshmart.onevisit.site/login', 'Welcome back')
  assert.deepEqual(errors, [])
  console.log('Passed hostname resolution, slug validation, URL generation, refresh, and production portal isolation.')
} finally {
  await browser.close()
}
