export const demoSlug = 'demo'

export const reservedSubdomains = new Set([
  demoSlug, 'admin', 'api', 'www', 'mail', 'smtp', 'ftp', 'support', 'help', 'auth', 'login', 'dashboard',
  'assets', 'static', 'cdn', 'dev', 'staging', 'test', 'localhost', 'status', 'app', 'portal',
])

export type RoutingMode = 'auto' | 'path' | 'subdomain'

const mode = import.meta.env.VITE_TENANT_ROUTING_MODE
export const appConfig = {
  baseDomain: (import.meta.env.VITE_BASE_DOMAIN || 'onevisit.site').trim().toLowerCase().replace(/\.$/, ''),
  routingMode: (mode === 'path' || mode === 'subdomain' ? mode : 'auto') as RoutingMode,
}
