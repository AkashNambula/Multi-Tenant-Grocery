import type { Tenant } from '../types/domain'

export const shopModules = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'products', label: 'Products' },
  { key: 'categories', label: 'Categories' },
  { key: 'subcategories', label: 'Subcategories' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'orders', label: 'Orders' },
  { key: 'customers', label: 'Customers' },
  { key: 'offers', label: 'Offers' },
  { key: 'coupons', label: 'Coupons' },
  { key: 'banners', label: 'Banners' },
  { key: 'reports', label: 'Reports' },
  { key: 'settings', label: 'Store settings' },
] as const

export type ShopModule = typeof shopModules[number]['key']

export function hasShopAccess(tenant: Tenant, module: ShopModule) {
  return tenant.adminModules?.includes(module) ?? module !== 'coupons'
}

export function shopAdminHome(tenant: Tenant, base: string) {
  const first = shopModules.find(module => hasShopAccess(tenant, module.key))
  return first ? base + '/' + first.key : base
}
