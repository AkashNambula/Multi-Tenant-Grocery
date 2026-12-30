import type { Database, Session, Tenant } from '../types/domain'
import { emptyDatabase, store, workspaceLoaded } from '../store'
import { ApiError, api, getCredentials, restoreCredentials, type Scope } from './apiClient'
import { resolveTenant } from './tenantResolver'

type WorkspaceScope = { key: string; scope?: Scope }
type Directory = Database
export const workspaceUpdates = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('onevisit-data')
let generation = 0

export function workspaceScope(pathname: string): WorkspaceScope {
  const location = resolveTenant(window.location.hostname, pathname, [])
  if (location.application === 'unsupported') return { key: 'unsupported' }
  if (location.application === 'super-admin') return { key: 'platform', scope: { role: 'super-admin' } }
  if (location.slug !== undefined) {
    const shop = pathname === location.shopBase || pathname.startsWith(location.shopBase + '/')
    return { key: (shop ? 'shop:' : 'store:') + location.slug,
      scope: { role: shop ? 'shop-admin' : 'customer', slug: location.slug } }
  }
  if (location.application === 'shop-admin') return { key: 'shop-directory', scope: { role: 'shop-admin' } }
  return { key: 'directory' }
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'The API could not complete this request.'
export const storePath = (slug: string) => '/stores/' + encodeURIComponent(slug)

function sessionMap(...values: (Session | undefined)[]): Record<string, Session> {
  return Object.fromEntries(values.flatMap(session => session ?
    [[session.role === 'customer' ? 'customer:' + session.tenantId : session.role, session]] : []))
}

function mergeTenants(directory: Tenant[], selected: Tenant[]) {
  const current = new Set(selected.map(tenant => tenant.id))
  return [...directory.filter(tenant => !current.has(tenant.id)), ...selected]
}

async function load({ key, scope }: WorkspaceScope) {
  if (key === 'unsupported') return { db: emptyDatabase, sessions: {} }
  if (key === 'directory') return { db: await api<Database>('/directory'), sessions: {} }
  if (scope?.role === 'super-admin') {
    const credentials = await restoreCredentials(scope)
    if (!credentials) return { db: await api<Database>('/directory'), sessions: {} }
    try {
      return { db: await api<Database>('/platform/workspace', { scope }), sessions: sessionMap(getCredentials(scope)?.session) }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      return { db: await api<Database>('/directory'), sessions: {} }
    }
  }

  const directory = await api<Directory>('/directory')
  const site = resolveTenant(window.location.hostname, window.location.pathname, directory.tenants)
  const slug = site.tenant?.slug ?? scope?.slug
  if (scope?.role === 'shop-admin') {
    const assigned = await restoreCredentials({ role: 'shop-admin' })
    if (!slug && !assigned?.slug) return { db: directory, sessions: {} }
    if (!assigned?.slug || (slug && assigned.slug !== slug)) {
      if (slug && !site.tenant) {
        try { await api(storePath(slug) + '/identity') }
        catch (error) {
          if (error instanceof ApiError && error.status === 410) {
            const unavailable = { id: slug, slug, name: slug, active: false } as Tenant
            return { db: { ...directory, tenants: [...directory.tenants, unavailable] }, sessions: {} }
          }
          if (!(error instanceof ApiError) || error.status !== 404) throw error
        }
      }
      return { db: directory, sessions: sessionMap(assigned?.session) }
    }
    const shopScope = { role: 'shop-admin', slug: assigned.slug } as const
    try {
      const data = await api<Database>(storePath(assigned.slug) + '/admin/workspace', { scope: shopScope })
      return { db: { ...data, tenants: mergeTenants(directory.tenants, data.tenants) }, sessions: sessionMap(getCredentials(shopScope)?.session) }
    } catch (error) {
      if (!(error instanceof ApiError) || ![401, 403, 404, 410].includes(error.status)) throw error
      return { db: directory, sessions: {} }
    }
  }
  if (!slug || !scope || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) return { db: directory, sessions: {} }
  const customerScope = { ...scope, slug }
  try {
    await restoreCredentials(customerScope)
    const data = await api<Database>(storePath(slug), { scope: customerScope })
    return { db: { ...data, tenants: mergeTenants(directory.tenants, data.tenants) }, sessions: sessionMap(getCredentials(customerScope)?.session) }
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 410].includes(error.status)) throw error
    if (error.status === 410 && !site.tenant) {
      const unavailable = { id: slug, slug, name: slug, active: false } as Tenant
      return { db: { ...directory, tenants: [...directory.tenants, unavailable] }, sessions: {} }
    }
    return { db: directory, sessions: {} }
  }
}

export async function refreshWorkspace(pathname = window.location.pathname) {
  const request = workspaceScope(pathname)
  const running = ++generation
  try {
    const result = await load(request)
    if (running === generation) store.dispatch(workspaceLoaded({ key: request.key, ready: true, error: '', ...result }))
  } catch (error) {
    if (running === generation) store.dispatch(workspaceLoaded({
      key: request.key, ready: false, error: errorMessage(error), db: emptyDatabase, sessions: {},
    }))
  }
}
