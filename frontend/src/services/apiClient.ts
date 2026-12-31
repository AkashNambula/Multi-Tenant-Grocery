import { appConfig } from '../config/appConfig'
import type { Role, Session } from '../types/domain'

const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
export const apiBase = (import.meta.env.VITE_API_BASE_URL || (local ? '/api' : 'https://api.' + appConfig.baseDomain + '/api')).replace(/\/$/, '')
export type Scope = { role: Role; slug?: string }
type Credentials = { accessToken: string; session: Session; slug?: string }
type ApiOptions = { method?: string; body?: unknown; scope?: Scope; credentials?: RequestCredentials }

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfter?: number) { super(message) }
}

const credentials = new Map<string, Credentials>()
const attempted = new Set<string>()
const refreshing = new Map<string, Promise<Credentials | undefined>>()
const scopeKey = (scope: Scope) => scope.role === 'shop-admin' ? scope.role : scope.role + ':' + (scope.slug ?? '')
const matches = (entry: Credentials | undefined, scope: Scope) =>
  entry && (scope.role !== 'shop-admin' || !scope.slug || entry.slug === scope.slug) ? entry : undefined

async function send<T>(path: string, method: string, body?: unknown, token?: string, credentials: RequestCredentials = 'include'): Promise<T> {
  try {
    const headers = new Headers()
    if (token) headers.set('Authorization', 'Bearer ' + token)
    if (body !== undefined && !(body instanceof FormData)) headers.set('Content-Type', 'application/json')
    const response = await fetch(apiBase + path, { method, headers, credentials,
      keepalive: path.startsWith('/auth/refresh'),
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body) })
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      const detail = payload.detail
      const message = typeof detail === 'string' ? detail : detail?.[0]?.msg
      const retryAfter = typeof payload.retryAfter === 'number' ? payload.retryAfter : undefined
      throw new ApiError(response.status, message || 'The API could not complete this request.', retryAfter)
    }
    return response.status === 204 ? undefined as T : await response.json() as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'Could not reach the grocery API. Check the connection and try again.')
  }
}

export function getCredentials(scope: Scope) {
  return matches(credentials.get(scopeKey(scope)), scope)
}

export function acceptCredentials(scope: Scope, result: Credentials) {
  credentials.set(scopeKey(scope), result)
  attempted.add(scopeKey(scope))
}

export function forgetCredentials(scope: Scope) {
  credentials.delete(scopeKey(scope))
  attempted.add(scopeKey(scope))
}

export async function restoreCredentials(scope: Scope, force = false) {
  const key = scopeKey(scope)
  if (!force && attempted.has(key)) return getCredentials(scope)
  const pending = refreshing.get(key)
  if (pending) return matches(await pending, scope)
  const run = async () => {
    try {
      const result = await send<Credentials | undefined>('/auth/refresh?restore=true', 'POST', scope.role === 'shop-admin' ? { role: scope.role } : scope)
      if (result) acceptCredentials(scope, result)
      else forgetCredentials(scope)
      return result
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) {
        forgetCredentials(scope)
        return
      }
      throw error
    }
  }
  const refresh = (async () => navigator.locks ? await navigator.locks.request('onevisit-refresh:' + key, run) : await run())()
  refreshing.set(key, refresh)
  try { return matches(await refresh, scope) }
  finally { refreshing.delete(key) }
}

export async function api<T>(path: string, { method = 'GET', body, scope, credentials }: ApiOptions = {}): Promise<T> {
  const token = scope && getCredentials(scope)?.accessToken
  try { return await send<T>(path, method, body, token, credentials) }
  catch (error) {
    if (!scope || !token || !(error instanceof ApiError) || error.status !== 401) throw error
    const current = getCredentials(scope)
    const result = current && current.accessToken !== token ? current : await restoreCredentials(scope, true)
    if (!result && method !== 'GET') throw error
    return send<T>(path, method, body, result?.accessToken, credentials)
  }
}

export const imageUrl = (reference: string) => reference.startsWith('/api/media/') ? apiBase + reference.slice(4) : reference
