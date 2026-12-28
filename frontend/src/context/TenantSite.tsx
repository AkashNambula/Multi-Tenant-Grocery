import { createContext, useContext } from 'react'
import type { TenantResolution } from '../services/tenantResolver'
import { storeUrls } from '../services/tenantUrls'

export function createTenantSite(resolution: TenantResolution, origin: string) {
  const { tenant, application, mode } = resolution
  const slug = tenant?.slug ?? resolution.slug
  const urls = tenant ? storeUrls(tenant.slug, mode === 'path' ? origin : undefined) : undefined
  const selectedUrls = urls?.[mode === 'path' ? 'local' : 'production']
  return {
    ...resolution,
    tenantId: tenant?.id, storeSlug: slug, storeName: tenant?.name, storeStatus: tenant ? tenant.active ? 'active' : 'inactive' : undefined,
    storeLogo: tenant?.logo, storeBanner: tenant?.banner, storeSettings: tenant,
    currentRole: application === 'storefront' ? 'customer' : application === 'shop-admin' || application === 'super-admin' ? application : undefined,
    customerStoreUrl: selectedUrls?.storefront, shopAdminUrl: selectedUrls?.admin, localPreviewUrl: urls?.local.storefront,
  } as const
}

export const TenantSiteContext = createContext<ReturnType<typeof createTenantSite> | undefined>(undefined)

export function useTenantSite() {
  const site = useContext(TenantSiteContext)
  if (!site) throw new Error('Tenant routing context is unavailable.')
  return site
}
