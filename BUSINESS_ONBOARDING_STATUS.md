# Business onboarding status

## Implementation

- The OneVisit landing page shows customer and admin previews, a feature showcase, and a four-step onboarding timeline alongside contact and request sections. The public tenant list was removed. Known store URLs and the existing direct creation flow still work.
- The customer and Shop Admin demos load 12 categories, 24 products, sample stock, customers, and orders through dedicated GET endpoints. Customer demo products open on their own pages with related items below and Wishlist and Cart in the header. The admin demo uses the same workspace shell as Shop Admin. Cart, wishlist, and admin product changes share temporary state in the current tab. A reload clears the changes. The checkout preview submits no orders. They issue no sessions and have no database or SMTP access. The reserved demo slug cannot be provisioned as a real store. Demo browser requests are scoped away from real tenant endpoints.
- Store requests validate contact details, accept duplicate submissions idempotently, and use MySQL-backed rate limits. Super Admin reviews Pending, Approved, and Rejected requests with recorded reasons. Approval creates a store and Shop Admin in one transaction and can be safely retried.
- Store details provide local and production links with Copy and Open actions. Onboarding mail uses the existing SMTP service and sends a 24-hour setup link. Only its digest is stored. Redeeming it sets the password, verifies control of the registered email, and revokes existing sessions. Resending replaces the previous link.
- The migration adds `store_requests` and `shop_invitations`. Migration `20261231_0004` was applied to `onevisit_multitenant_grocery`. Store, user, product and order counts matched before and after.
- Use the existing `backend/.env` SMTP values. They were preserved. The business contact section displays the public support email when a real address is configured in Super Admin settings.

## Verification

- Backend with mocked SMTP: the onboarding run passed 20 MySQL and 3 focused SQLite tests. The expanded catalog passed all 3 focused MySQL tests.
- TypeScript and Vite build, Chromium smoke, and production hostname routing passed. Desktop and 360 px checks covered product details and recommendations, the sticky cart and wishlist, and navigation in the shared admin layout. Demo browser checks recorded zero write requests.
- Live Gmail accepted SMTP authentication. Automated onboarding delivery used mocked SMTP. Live inbox delivery was not tested.

## Remaining items

- Production hostnames were simulated in the browser. DNS and deployment were outside this change.
- SMTP sends after commit. If a notification is missed, a Super Admin can resend the setup email from Store details.

## Changed files

| Path | Added | Removed |
| --- | ---: | ---: |
| `backend/alembic/versions/20261231_0004_business_onboarding.py` | 47 | 0 |
| `backend/app/main.py` | 17 | 2 |
| `backend/app/models.py` | 28 | 0 |
| `backend/app/repositories.py` | 5 | 1 |
| `backend/app/routers/business.py` | 99 | 0 |
| `backend/app/routers/demo.py` | 82 | 0 |
| `backend/app/routers/platform.py` | 20 | 4 |
| `backend/app/routers/storefront.py` | 1 | 3 |
| `backend/app/schemas.py` | 28 | 0 |
| `backend/app/services/invitations.py` | 47 | 0 |
| `backend/app/services/stores.py` | 5 | 14 |
| `backend/app/services/views.py` | 4 | 10 |
| `backend/tests/test_business.py` | 133 | 0 |
| `BUSINESS_ONBOARDING_STATUS.md` | 61 | 0 |
| `frontend/src/assets/styles.css` | 1 | 0 |
| `frontend/src/config/appConfig.ts` | 3 | 1 |
| `frontend/src/layouts/AdminLayout.tsx` | 38 | 26 |
| `frontend/src/layouts/StoreLayout.tsx` | 2 | 23 |
| `frontend/src/pages/auth/AdminLogin.tsx` | 6 | 4 |
| `frontend/src/pages/auth/SetupPassword.tsx` | 43 | 0 |
| `frontend/src/pages/business/business.css` | 85 | 0 |
| `frontend/src/pages/business/Business.tsx` | 167 | 0 |
| `frontend/src/pages/business/demo.css` | 81 | 0 |
| `frontend/src/pages/business/Demo.tsx` | 326 | 0 |
| `frontend/src/pages/business/demoWorkspace.ts` | 69 | 0 |
| `frontend/src/pages/super-admin/StoreRequests.tsx` | 99 | 0 |
| `frontend/src/pages/super-admin/Stores.tsx` | 18 | 1 |
| `frontend/src/routes/index.tsx` | 14 | 2 |
| `frontend/src/services/apiClient.ts` | 6 | 6 |
| `frontend/src/services/tenantResolver.ts` | 4 | 3 |
| `frontend/src/services/tenantUrls.ts` | 6 | 1 |
| `frontend/src/services/workspace.ts` | 33 | 47 |
| `frontend/tests/frontend-smoke.mjs` | 97 | 5 |
| `frontend/tests/tenant-routing.mjs` | 10 | 2 |
| `README.md` | 19 | 1 |
