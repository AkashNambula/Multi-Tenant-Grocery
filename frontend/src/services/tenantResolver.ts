import { appConfig, demoSlug, reservedSubdomains } from '../config/appConfig'
import type { Tenant } from '../types/domain'

const seedAliases: Record<string, { legacy: string; canonical: string }> = {
  lakshmi: { legacy: 'sri-lakshmi-kirana', canonical: 'lakshmi' },
  fresh: { legacy: 'fresh-mart', canonical: 'freshmart' },
  venkat: { legacy: 'venkateswara-supermarket', canonical: 'venkateswara' },
}
const slugPattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const validSlug = (slug: string) => slug.length <= 63 && slugPattern.test(slug)

export function migrateSeedSlugs(tenants: Tenant[]) {
  for (const tenant of tenants) {
    const alias = seedAliases[tenant.id]
    if (alias?.legacy === tenant.slug && !tenants.some(item => item.slug.toLowerCase() === alias.canonical)) {
      tenant.slug = alias.canonical
    }
  }
}

function tenantSlugs(tenant: Pick<Tenant, 'id' | 'slug'>) {
  const alias = seedAliases[tenant.id]
  return alias && (alias.canonical === tenant.slug || alias.legacy === tenant.slug) ? [alias.canonical, alias.legacy] : [tenant.slug]
}

export function validateStoreSlug(value: string, tenants: readonly Tenant[] = [], currentId?: string) {
  const slug = value.trim()
  if (!slug) return 'Enter a store slug.'
  if (slug.length > 63) return 'Store slug must be 63 characters or fewer.'
  const normalized = slug.toLowerCase()
  if (reservedSubdomains.has(normalized)) return 'This subdomain is reserved for platform services.'
  if (tenants.some(tenant => tenant.id === currentId && tenant.slug === slug)) return ''
  if (tenants.some(tenant => tenant.id !== currentId && tenantSlugs(tenant).some(item => item.toLowerCase() === normalized))) return 'This store slug is already in use.'
  if (Object.values(seedAliases).some(alias => alias.legacy === normalized)) return 'This slug is reserved for an existing store link.'
  if (!validSlug(slug)) return 'Use lowercase letters, numbers and hyphens. Start and end with a letter or number.'
  return ''
}

export function suggestStoreSlug(name: string) {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 63).replace(/-$/, '')
}

type Application = 'business' | 'demo-store' | 'demo-admin' | 'super-admin' | 'storefront' | 'shop-admin' | 'not-found' | 'unavailable' | 'unsupported'
export type TenantResolution = {
  hostname: string; pathname: string
  mode: 'path' | 'subdomain'; application: Application
  slug?: string; tenant?: Tenant; customerBase: string; shopBase: string; superBase: string
}

export function resolveTenant(hostname: string, pathname: string, tenants: readonly Tenant[], config = appConfig): TenantResolution {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)
  const mode = config.routingMode === 'path' || (config.routingMode === 'auto' && local) ? 'path' : 'subdomain'
  const result: TenantResolution = {
    hostname: host, pathname, mode, application: 'business', customerBase: '',
    shopBase: mode === 'path' ? '/shop-admin' : '/admin', superBase: mode === 'path' ? '/super-admin' : '',
  }
  const [root, slugSegment, section] = pathname.split('/').slice(1)
  function resolveStore(slug: string, application: 'shop-admin' | 'storefront') {
    if (slug === demoSlug) return { ...result, slug, application: application === 'shop-admin' ? 'demo-admin' : 'demo-store' } satisfies TenantResolution
    const tenant = validSlug(slug) && !reservedSubdomains.has(slug)
      ? tenants.find(item => item.slug === slug) ?? tenants.find(item => tenantSlugs(item).includes(slug)) : undefined
    return { ...result, slug, tenant, application: !tenant ? 'not-found' : tenant.active ? application : 'unavailable' } satisfies TenantResolution
  }
  if (mode === 'path') {
    if (root === 'super-admin') return { ...result, application: 'super-admin' }
    if (root === 'shop-admin') return { ...result, application: 'shop-admin' }
    if (root !== 'store') return result
    const slug = slugSegment ?? ''
    result.customerBase = '/store/' + slug
    result.shopBase = result.customerBase + '/admin'
    return resolveStore(slug, section === 'admin' ? 'shop-admin' : 'storefront')
  }
  if (host === config.baseDomain || host === 'www.' + config.baseDomain) return result
  if (host === 'admin.' + config.baseDomain) return { ...result, application: 'super-admin' }
  const suffix = '.' + config.baseDomain
  const slug = host.endsWith(suffix) ? host.slice(0, -suffix.length) : ''
  if (!validSlug(slug) || (reservedSubdomains.has(slug) && slug !== demoSlug)) return { ...result, application: 'unsupported' }
  return resolveStore(slug, root === 'admin' ? 'shop-admin' : 'storefront')
}
