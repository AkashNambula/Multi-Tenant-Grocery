import type { Database, Session, Tenant } from '../types/domain'
import { emptyDatabase, store, workspaceLoaded } from '../store'
import { ApiError, api, getCredentials, restoreCredentials, type Scope } from './apiClient'
import { resolveTenant } from './tenantResolver'

type WorkspaceScope = { key: string; scope?: Scope }
export const workspaceUpdates = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('onevisit-data')
let generation = 0

export function workspaceScope(pathname: string): WorkspaceScope {
  const location = resolveTenant(window.location.hostname, pathname, [])
  if (location.application === 'unsupported') return { key: 'unsupported' }
  if (location.application === 'demo-store' || location.application === 'demo-admin') return { key: 'demo' }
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

async function identity(slug: string) {
  try {
    return await api<Tenant>(storePath(slug) + '/identity')
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 410) return { id: slug, slug, name: slug, active: false } as Tenant
    if (error.status !== 404) throw error
  }
}

async function load({ scope }: WorkspaceScope) {
  if (!scope) return { db: emptyDatabase, sessions: {} }
  if (scope.role === 'super-admin') {
    if (!await restoreCredentials(scope)) return { db: emptyDatabase, sessions: {} }
    try {
      return { db: await api<Database>('/platform/workspace', { scope }), sessions: sessionMap(getCredentials(scope)?.session) }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      return { db: emptyDatabase, sessions: {} }
    }
  }

  const selected = scope.slug ? await identity(scope.slug) : undefined
  const publicDb = selected ? { ...emptyDatabase, tenants: [selected] } : emptyDatabase
  if (scope.slug && !selected?.active) return { db: publicDb, sessions: {} }

  if (scope.role === 'shop-admin') {
    const assigned = await restoreCredentials({ role: scope.role })
    if (!assigned?.slug) return { db: publicDb, sessions: {} }
    if (selected && assigned.slug !== selected.slug) {
      const other = await identity(assigned.slug)
      return { db: { ...publicDb, tenants: other ? [selected, other] : [selected] }, sessions: sessionMap(assigned.session) }
    }
    const shopScope = { role: scope.role, slug: assigned.slug }
    try {
      const db = await api<Database>(storePath(assigned.slug) + '/admin/workspace', { scope: shopScope })
      return { db, sessions: sessionMap(getCredentials(shopScope)?.session) }
    } catch (error) {
      if (!(error instanceof ApiError) || ![401, 403, 404, 410].includes(error.status)) throw error
      return { db: publicDb, sessions: {} }
    }
  }
  if (!selected) return { db: publicDb, sessions: {} }
  const customerScope = { ...scope, slug: selected.slug }
  await restoreCredentials(customerScope)
  const db = await api<Database>(storePath(selected.slug), { scope: customerScope })
  return { db, sessions: sessionMap(getCredentials(customerScope)?.session) }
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
