import { appConfig, demoSlug } from '../config/appConfig'
import type { TenantResolution } from './tenantResolver'
import type { Tenant } from '../types/domain'

export const joinRoute = (base: string, suffix = '') => (base + (suffix ? '/' + suffix : '')) || '/'

export function storeUrls(slug: string, origin?: string) {
  const path = '/store/' + slug
  const local = origin ? new URL(path, origin).href : path
  const production = 'https://' + slug + '.' + appConfig.baseDomain
  return {
    local: { storefront: local, admin: local + '/admin', adminLogin: local + '/admin/login' },
    production: { storefront: production, admin: production + '/admin', adminLogin: production + '/admin/login' },
  }
}

export function tenantHref(site: TenantResolution, tenant: Tenant, suffix = '') {
  if (site.tenant?.id === tenant.id) return joinRoute(site.customerBase, suffix)
  const { slug } = tenant
  return site.mode === 'path' ? joinRoute('/store/' + slug, suffix) :
    joinRoute(storeUrls(slug).production.storefront, suffix)
}

export function demoHref(site: TenantResolution, admin = false) {
  const urls = storeUrls(demoSlug)[site.mode === 'path' ? 'local' : 'production']
  return admin ? urls.admin : urls.storefront
}

export function businessHref(site: TenantResolution) {
  return site.mode === 'path' ? '/' : 'https://' + appConfig.baseDomain
}

export function customerReturnPath(site: TenantResolution, path: unknown) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return
  const pathname = new URL(path, 'https://example.invalid').pathname
  const within = (base: string) => pathname === base || pathname.startsWith(base + '/')
  if (within(site.customerBase) && !within(site.shopBase) && (site.mode !== 'subdomain' || !within('/super-admin'))) return path
}
