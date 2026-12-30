# Backend implementation status

Verified on 30 December 2026.

The application now uses FastAPI, SQLAlchemy 2, PyMySQL, Alembic, Argon2id and JWT authentication. Existing React screens use the centralized API client and scoped workspace reads. The previous browser mock database service has been removed.

## Coverage checklist

| Frontend workflow | Backend support | Integration |
| --- | --- | --- |
| Super Admin login, logout, settings | Auth sessions, rotating refresh tokens, platform settings | Connected |
| Stores, Shop Admin assignment, activation, tab access | Store and user records with server permission checks | Connected |
| Slugs, dynamic URLs, themes and undo | Unique store slug and stored theme history | Connected |
| Platform dashboard, search, filters and pagination | Platform workspace and statistics | Connected |
| Categories, subcategories, images and archiving | Tenant category operations | Connected |
| Products, packs, pricing, discounts and CSV import | Validated product and variant operations | Connected |
| Inventory adjustments, overrides and history | Inventory and transaction records | Connected |
| Shop dashboard, customers and order history | Permission-scoped workspace | Connected |
| Delivery zones and business hours | Area, city, PIN matching, charges, minimums and India time schedules | Connected |
| Availability, branding and WhatsApp configuration | Store settings and secure uploads | Connected |
| Reports | Server aggregation with date ranges | Connected |
| Guest catalog, categories, filtering and search | Public scoped catalog | Connected |
| Registration, login, profile, addresses and password | Authenticated customer operations | Connected |
| Add to Cart and Buy Now authentication handoff | Idempotent action records | Connected and browser verified |
| Cart, checkout, coupon quotes and COD | Backend calculations, locks and request idempotency | Connected and browser verified |
| Cancellation, retry delivery, tracking and reorder | Status transition and stock restoration transactions | Connected |
| Reviews and photos | Delivered-order validation and upload ownership | Connected |
| Wishlists | Guest cookie and customer records, login merge | Connected |
| WhatsApp preview and copy | Uses persisted order snapshots | Connected |
| Old browser records | Private export and insert-only CLI importer | Implemented, insert-only import tested |

## Tables and relationships

All tenants use the same tables. Store child primary keys begin with tenant_id. Category, product, pack, inventory, cart, order, address, review and wishlist foreign keys include tenant_id. Uploads may be staged by Super Admin before store creation and retain their intended tenant ID.

- audit_logs
- auth_sessions
- cart_actions
- cart_items
- carts
- catalog_sample_reviews
- categories
- coupons
- customer_addresses
- delivery_zones
- guest_wishlist_items
- import_records
- inventory
- inventory_transactions
- order_items
- order_status_history
- orders
- payments
- platform_settings
- product_images
- product_reviews
- product_variants
- products
- refresh_tokens
- roles
- store_business_hours
- store_settings
- store_users
- stores
- uploads
- users
- wishlist_items

## API endpoints

All paths below include the /api prefix. Swagger provides request field details and response schemas.

- GET /api/health
- GET /api/ready
- POST /api/auth/login
- POST /api/auth/{slug}/register
- POST /api/auth/refresh
- POST /api/auth/logout
- GET /api/auth/session
- GET /api/auth/profile
- PATCH /api/auth/profile
- POST /api/auth/password
- GET /api/platform/workspace
- GET /api/platform/stores
- PUT /api/platform/stores/{store_id}
- PATCH /api/platform/stores/{store_id}/activation
- PATCH /api/platform/stores/{store_id}/theme
- PUT /api/platform/settings
- GET /api/platform/statistics
- GET /api/stores/{slug}/admin/workspace
- GET /api/stores/{slug}/admin/reports
- GET /api/stores/{slug}/admin/orders
- GET /api/stores/{slug}/admin/orders/{order_id}
- PATCH /api/stores/{slug}/admin/orders/{order_id}/status
- PUT /api/stores/{slug}/admin/categories/{category_id}
- DELETE /api/stores/{slug}/admin/categories/{category_id}
- PUT /api/stores/{slug}/admin/products/{product_id}
- DELETE /api/stores/{slug}/admin/products/{product_id}
- POST /api/stores/{slug}/admin/product-import
- PATCH /api/stores/{slug}/admin/products/{product_id}/activation
- PATCH /api/stores/{slug}/admin/products/{product_id}/variants/{variant_id}/stock
- PATCH /api/stores/{slug}/admin/products/{product_id}/variants/{variant_id}/stock-status
- PATCH /api/stores/{slug}/admin/settings
- PATCH /api/stores/{slug}/admin/zones
- POST /api/stores/{slug}/admin/coupons
- PUT /api/stores/{slug}/admin/coupons/{coupon_id}
- GET /api/directory
- GET /api/stores/{slug}
- GET /api/stores/{slug}/identity
- GET /api/stores/{slug}/products
- GET /api/stores/{slug}/products/{product_id}
- GET /api/stores/{slug}/delivery
- PUT /api/stores/{slug}/profile
- GET /api/stores/{slug}/cart
- POST /api/stores/{slug}/cart/items
- PATCH /api/stores/{slug}/cart/items
- POST /api/stores/{slug}/checkout/quote
- POST /api/stores/{slug}/checkout
- GET /api/stores/{slug}/orders
- GET /api/stores/{slug}/orders/{order_id}
- POST /api/stores/{slug}/orders/{order_id}/cancel
- POST /api/stores/{slug}/orders/{order_id}/reorder
- PUT /api/stores/{slug}/wishlist/{product_id}
- PUT /api/stores/{slug}/reviews/{product_id}
- POST /api/platform/uploads/{tenant_id}/{purpose}
- POST /api/stores/{slug}/uploads/{purpose}
- GET /api/media/{tenant_id}/{image_id}

## Verification

- The configured application database onevisit_multitenant_grocery initialized successfully using the supplied local environment. Alembic revision is 20261230_0002.
- Demo seeding completed and an idempotent rerun preserved 3 stores, 216 products, 36 categories and 24 orders.
- The backend MySQL suite passed 8 tests in 128.06 seconds using disposable databases on the configured MySQL service. Coverage includes migrations, seed idempotency, all roles, tenant boundaries, stock concurrency, cancellation, uploads, delivery retry, coupons, reviews and legacy import constraints.
- TypeScript and Vite production build passed. The last build completed in 21.08 seconds. Dependency annotation and bundle-size warnings remain.
- The hostname routing and tenant portal isolation suite PASSED against the configured MySQL service through an isolated test database, including canonical and legacy slugs, store isolation and cross-domain sign-in behavior.
- Browser authentication binds production storefront origins to the intended tenant. Cross-store refresh and logout attempts are rejected.
- Actual application frontend catalog browsing and page refresh PASSED for all 3 stores, independently of the disposable test databases.
- An API process restart against the actual application database preserved a customer profile and saved address. Its HttpOnly refresh cookie restored the session after restart. One verification customer and saved test address remain in the actual database.
- The original weight checkout, cancellation, Shop Admin edit and partial reorder browser sequence passed after adding keepalive to token refresh requests. This lets a refresh finish when a page navigates away.
- Review validation, photos and cross-tab updates passed in the browser sequence. Mutations now notify other tabs to refresh their API data.
- The full browser smoke suite PASSED against the production frontend and real FastAPI/MySQL services. It exercised the original session/reorder failure, review photos and cross-tab changes, Super Admin restrictions, store lifecycle and access changes, products and packs, image persistence after refresh, delivery zones, coupons, COD checkout, duplicate-submit protection, addresses, password changes, cancellation and stock restoration, partial reorder, failed delivery, CSV import, WhatsApp preview/copy and responsive screens at 360, 768 and 1440 pixels. The suite reported zero unexpected browser errors.

## Demo access

After explicit demo seeding, use superadmin for the platform, lakshmi.admin, fresh.admin or venkat.admin for Shop Admin, and asha@example.test for customers. The fictional demo password is Demo1234!.

## Remaining issues and operational notes

- No remaining blocker was found in the requested application workflows. All requested test commands completed successfully. Test results cover their executed scenarios.
- Legacy import retains database records on conflicts. Import browser data before demo seeding to preserve browser edits to demo identifiers. A user-specific historical browser export was not supplied for additional data-specific verification.
- Legacy accounts require an interactive password assignment through the CLI. Guest wishlist migration is preserved in the export for manual reconciliation.
- Per-store write serialization can limit throughput for a busy store.
- Runtime upload files from abandoned forms can remain orphaned. Automated retention cleanup and distributed API rate limiting remain operational follow-up work.

## Local registration origin fix

Registration from http://localhost:5174 was rejected when Vite selected a fallback development port. CORS preflight and mutation origin checks now share Settings.allows_origin. Development permits HTTP loopback origins on local ports, while production keeps explicit origins and the configured platform domain.

Verification completed after this change. The backend suite passed 9 tests in 57.87 seconds. An additional MySQL-backed registration check from Origin http://localhost:5174 returned HTTP 201. Production rejection and lookalike-host rejection were verified. Live requests through the user's port 5174 passed the origin gate and reached registration validation. The running backend picked up the change.

## Back navigation and automatic totals

Added a shared Back control to customer, Shop Admin and Super Admin subpages where it was missing. Existing product and cart Back controls remain. Direct entry uses a parent-page fallback, and account recovery retains its authentication state.

Cart and checkout now show the discounted items total immediately before delivery selection. The cart responds to quantity changes and selected delivery zones. Checkout shows the backend delivery-inclusive total when its location quote is eligible. The pending delivery state is labeled Items total, with a note explaining when delivery is added.

Verification passed the TypeScript/Vite production build, the complete existing browser smoke suite, focused total and delivery calculations, the checkout-to-cart-to-product Back sequence, customer subpage control checks, and Shop Admin/Super Admin parent-navigation and mobile checks. Focused calculations verified the example items total of 215 and a delivery-inclusive quote of 257 with a test-only delivery charge of 42. Tests used disposable databases.

## File change counts

Snapshot against Git HEAD, including untracked source files. Runtime and ignored files are excluded.

| File | Added | Removed |
| --- | --- | --- |
| .gitignore | 7 | 0 |
| BACKEND_STATUS.md | 259 | 0 |
| FRONTEND_STATUS.md | 81 | 77 |
| README.md | 82 | 123 |
| backend/.env.example | 12 | 0 |
| backend/alembic.ini | 4 | 0 |
| backend/alembic/env.py | 27 | 0 |
| backend/alembic/script.py.mako | 21 | 0 |
| backend/alembic/versions/20261230_0001_shared_schema.py | 430 | 0 |
| backend/alembic/versions/20261230_0002_timestamp_precision.py | 25 | 0 |
| backend/app/auth.py | 197 | 0 |
| backend/app/cli.py | 90 | 0 |
| backend/app/config.py | 70 | 0 |
| backend/app/database.py | 42 | 0 |
| backend/app/dependencies.py | 28 | 0 |
| backend/app/main.py | 74 | 0 |
| backend/app/models.py | 364 | 0 |
| backend/app/repositories.py | 85 | 0 |
| backend/app/routers/authentication.py | 93 | 0 |
| backend/app/routers/media.py | 47 | 0 |
| backend/app/routers/platform.py | 89 | 0 |
| backend/app/routers/shop.py | 161 | 0 |
| backend/app/routers/storefront.py | 143 | 0 |
| backend/app/schemas.py | 305 | 0 |
| backend/app/seed.py | 243 | 0 |
| backend/app/services/catalog.py | 142 | 0 |
| backend/app/services/customers.py | 108 | 0 |
| backend/app/services/orders.py | 262 | 0 |
| backend/app/services/stores.py | 184 | 0 |
| backend/app/services/uploads.py | 67 | 0 |
| backend/app/services/views.py | 208 | 0 |
| backend/data/demo.json | 8263 | 0 |
| backend/requirements.txt | 14 | 0 |
| backend/tests/conftest.py | 57 | 0 |
| backend/tests/run_browser.py | 115 | 0 |
| backend/tests/test_grocery.py | 315 | 0 |
| frontend/.env.example | 2 | 0 |
| frontend/package.json | 35 | 35 |
| frontend/src/App.tsx | 41 | 24 |
| frontend/src/components/common/BackButton.tsx | 14 | 0 |
| frontend/src/components/common/Orders.tsx | 9 | 4 |
| frontend/src/components/common/StoredImage.tsx | 3 | 19 |
| frontend/src/components/forms/Fields.tsx | 10 | 10 |
| frontend/src/components/forms/ProductImport.tsx | 3 | 3 |
| frontend/src/components/storefront/WishlistButton.tsx | 3 | 3 |
| frontend/src/constants/demo.ts | 0 | 3 |
| frontend/src/constants/telugu.ts | 3 | 0 |
| frontend/src/features/cart/checkoutState.ts | 3 | 0 |
| frontend/src/features/cart/useShopping.ts | 11 | 4 |
| frontend/src/layouts/AdminLayout.tsx | 16 | 8 |
| frontend/src/layouts/StoreLayout.tsx | 19 | 3 |
| frontend/src/mocks/demoPhotoKeys.ts | 0 | 11 |
| frontend/src/mocks/seed.ts | 0 | 135 |
| frontend/src/pages/auth/AdminLogin.tsx | 6 | 7 |
| frontend/src/pages/auth/CustomerAuth.tsx | 41 | 32 |
| frontend/src/pages/auth/CustomerPasswordReset.tsx | 2 | 0 |
| frontend/src/pages/customer/Account.tsx | 10 | 10 |
| frontend/src/pages/customer/Cart.tsx | 74 | 40 |
| frontend/src/pages/customer/Catalog.tsx | 12 | 11 |
| frontend/src/pages/customer/OrderReviews.tsx | 4 | 4 |
| frontend/src/pages/shop-admin/Catalog.tsx | 10 | 10 |
| frontend/src/pages/shop-admin/Coupons.tsx | 3 | 3 |
| frontend/src/pages/shop-admin/DeliveryZones.tsx | 8 | 8 |
| frontend/src/pages/shop-admin/Overview.tsx | 34 | 42 |
| frontend/src/pages/shop-admin/Products.tsx | 7 | 7 |
| frontend/src/pages/super-admin/StoreThemes.tsx | 3 | 3 |
| frontend/src/pages/super-admin/Stores.tsx | 15 | 14 |
| frontend/src/routes/index.tsx | 3 | 2 |
| frontend/src/services/apiClient.ts | 93 | 0 |
| frontend/src/services/commerce.ts | 1 | 22 |
| frontend/src/services/coupons.ts | 16 | 29 |
| frontend/src/services/credentials.ts | 0 | 25 |
| frontend/src/services/groceryApi.ts | 219 | 0 |
| frontend/src/services/images.ts | 26 | 27 |
| frontend/src/services/legacyExport.ts | 40 | 0 |
| frontend/src/services/mockApi.ts | 0 | 486 |
| frontend/src/services/persistence.ts | 0 | 48 |
| frontend/src/services/reviews.ts | 1 | 1 |
| frontend/src/services/workspace.ts | 106 | 0 |
| frontend/src/store/index.ts | 9 | 31 |
| frontend/src/types/domain.ts | 8 | 7 |
| frontend/tests/frontend-smoke.mjs | 73 | 51 |
| frontend/tests/run-api-suite.mjs | 12 | 0 |
| frontend/tests/tenant-routing.mjs | 163 | 162 |
| frontend/vite.config.ts | 7 | 2 |


### Customer order detail layout verification (30 December 2026)

- Replaced the oversized order-ID heading with Order details and a selectable, wrapping full reference. Grouped cancel/reorder controls and placed status/date in a compact metadata row.
- Scoped customer summary spacing, separated address/payment sections, and simplified WhatsApp action layout with responsive wrapping. Existing order amounts, API operations, cancellation, reorder, reviews, and sharing handlers are retained.
- Added Telugu labels and updated browser assertions for the new heading, full reference, delivery address, and payment section.
- Production build passed (11.93s), with existing bundle-size and Zod annotation warnings.
- Focused browser verification against an isolated MySQL-backed application passed: order reference, address/payment sections, WhatsApp preview dialog, session restoration after refresh, and no horizontal overflow at 1440, 768 and 390 pixels. Screenshot inspected at backend/.test-runtime/order-ui.png (ignored diagnostic artifact).
- Backend MySQL tests passed: 9 passed in 114.86s, one existing Starlette deprecation warning. Tenant browser suite passed hostname resolution, slug validation, URL generation, refresh, and production portal isolation.
- Full smoke suite did not complete. Initial attempt was invalidated by rebuilding served assets during execution. The subsequent untouched-build attempt stopped at Orchard Grocery admin login with Chromium ERR_NETWORK_IO_SUSPENDED and a request-idle timeout (frontend-smoke.mjs:517); no successful full smoke result is claimed for this change. Diagnostics are in ignored backend/.test-runtime/onevisit_e2e_c380320504124d5c81e1e65ec210cd08/.
- No application database reset, commit, or push was performed.

Current UI-change diff against HEAD:

| File | Added | Removed |
| --- | ---: | ---: |
| frontend/src/assets/styles.css | 28 | 0 |
| frontend/src/components/common/Orders.tsx | 4 | 4 |
| frontend/src/constants/telugu.ts | 4 | 0 |
| frontend/src/pages/customer/Account.tsx | 5 | 4 |
| frontend/tests/frontend-smoke.mjs | 6 | 3 |
