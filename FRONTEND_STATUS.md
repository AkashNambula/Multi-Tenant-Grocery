# Backend integration update

The current frontend uses the FastAPI backend. See BACKEND_STATUS.md for current results. The historical frontend-only verification follows.

# DailyBasket frontend status

## Business feature follow-up

- Product forms and CSV imports validate pack sizes. Stock badges account for minimum purchase quantities.
- Customers can cancel before dispatch. Admins follow the fulfillment sequence and can retry or cancel a failed delivery. Cancellation restores stock within the same local transaction.
- Delivery zones match area, city and PIN and define their own charge and minimum. The free-delivery threshold remains store-wide. Existing area-only configurations need city and PIN details before they can accept checkout.
- Store hours use daily India time, including overnight schedules, with always-open and manually closed overrides.
- Reorder adds eligible lines and lists skipped items. Product and inventory tables stack on narrow screens. Tenant records still use browser-local storage.


Verification for this update

| Check | Result |
| --- | --- |
| `npm run build` | Passed TypeScript and Vite production build. Vite reported Zod annotation and chunk-size warnings. |
| `npm run test:e2e` | Passed against the production preview. Covered pack validation, delivery-zone matching and pricing, customer cancellation, stock restoration, failed delivery, partial reorder, and mobile row actions. |
| `npm run test:tenancy` | Passed production portal isolation, tenant-specific delivery rules, minimum-based stock labels, and store hours and overrides. |

The audit covered the existing React source, routes, form schemas, mock transactions, seed records, responsive styles, and browser smoke suite. The original app already provided protected portals, storefront browsing, CRUD forms, checkout, and local persistence. The changes extend those entry points.

## Subdomain-ready frontend

- Centralized hostname and pathname resolution in `frontend/src/services/tenantResolver.ts`, URL generation in `tenantUrls.ts`, and resolved scope in `frontend/src/context/TenantSite.tsx`. The same React routes serve the business site, Super Admin, storefronts, and Shop Admin portals. Local path routing and legacy seeded links remain supported.
- Super Admin store creation suggests and validates a unique slug, reserves platform names, and locks the slug after creation. Store Details and the creation dialog show local and future production URLs. Local previews use the current development origin.
- Scoped Shop Admin routes check the assigned tenant and module permissions. Storefront catalogs, accounts, carts, orders, and reviews use tenant IDs. An unauthenticated Add to Cart or Buy Now records the exact selection for that store and restores it once after registration or sign-in.
- Hostname tests serve the same production build under simulated HTTPS origins. Mock records and images remain browser-origin local, and frontend guards simulate authorization. Real cross-origin sharing and deployment are outside this frontend phase.

### Current verification

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | Passed |
| `npm run build` | Passed. Vite reported non-blocking dependency annotation and bundle-size warnings. |
| `npm run test:tenancy` | Passed hostname resolution, reserved and duplicate slug rules, generated URLs, direct navigation, refresh, and portal isolation. |
| `npm test` | Passed against a fresh production preview on loopback using local paths. Covered dynamic store creation, URL copy/preview, tenant access, Add to Cart and Buy Now authentication handoff, checkout, and responsive regression checks. |

The carousel test now chooses its slide explicitly. During verification, an older preview process served the previous bundle, and the hostname test initially selected the wrong heading level on error pages. The current suites passed after those issues were corrected.

| Module | Feature | Existing status | Identified issue | Required improvement | Final status | Test result |
| --- | --- | --- | --- | --- | --- | --- |
| Workspace | Application layout | Root-level Vite project | Frontend and project docs shared the root | Move the app and build configuration | Source, dependencies, tests, and build output live in `frontend/` | Install, dev startup, type check, and build exercised |
| Auth | Super and Shop Admin login | Separate protected routes with shared demo credentials | Store state controlled access, and changing a username left an old session valid | Make assignment and access changes effective through route guards | Separate access switch and assigned username checks | Browser suite covers both roles, access disablement, and scoped routes |
| Super Admin | Shop Admin tab permissions | One account-wide access checkbox | No per-tab controls | Assign tabs independently for each store | Create and edit forms provide individual switches, bulk controls, filtered navigation, and direct route guards | Browser suite checks Inventory-only access, blocked nested URLs, restored access, and the all-off workspace |
| Super Admin | Operational data access | Platform-wide customer and order pages, totals, and charts | Super Admin could view store customers and orders | Keep customer and order administration with each store's assigned Shop Admin | Dashboard, reports, and store details show store setup and Shop Admin access. Former customer and order links display an access message | Browser suite checks direct links, portal navigation, and absence of operational data across platform pages |
| Super Admin | Stores and reports | Search, status filters, create/edit, dashboards, chart | Missing banner, URL copy, and Shop Admin count | Complete creation, branding, access, and storefront management | Added those controls and store pagination | Browser suite creates, edits, previews, copies URL, and changes activation |
| Shop Admin | Products and variants | CRUD, pack prices, single image, status and search | Archive deleted rows, removed packs lost stock targets, and subcategory choices crossed categories | Preserve inventory history and scope pack and category edits | Soft archive, variant retention, scoped subcategories, multi-image gallery, Dozen unit, and status filter | Browser suite creates and prices two packs, reloads images, archives a product, and cancels against an archived pack |
| Shop Admin | Category management | Category and comma-separated subcategory editing | Deletion blocked categories with products, and images were absent | Archive categories and support category images and display order | Archive hides category and its products. Category image, status, sort, and subcategory editing are available | Category creation, subcategory selection, and upload exercised. Category archive and rename branches were not individually exercised |
| Shop Admin | Inventory | Pack-level stock, filters, and a recent change log | No adjustment reasons | Explain manual and order-related changes | Reasoned adjustments and labeled order deductions and restorations | Browser suite updates pack stock and verifies cancellation history and quantity |
| Shop Admin | Orders and customers | Order details, status selector, and customer list | Cancellation was immediate. Customer rows lacked details and history | Confirm cancellations and expose customer history | Cancellation dialog, tenant-scoped customer details and search/filter, paginated order and customer tables | Browser suite verifies customer lists and history for two stores, updates order status, confirms cancellation, and checks cross-store order and product routes |
| Shop Admin | Branding and delivery | Basic contacts, logo, fees, hours, and availability | No banner editor or supported delivery areas | Add branded banners and enforce serviceable areas | Banners route, IndexedDB uploads, delivery area settings and checkout validation | Browser suite saves and renders a banner, chooses an area, and tests rejected and accepted checkout areas |
| Storefront | Merchandising and product browsing | Responsive listings, category/brand/price filters, product pages, and basic shelves | No discount filter, gallery, card-level pack selector, Bestseller or Recently added collection | Complete browsing and merchandising | Added collections, minimum discounts, stock filters, gallery, pack choices, location selector, and visible registration | Browser suite verifies browsing, category/brand changes, search, product details and gallery. Individual collection orderings and discount thresholds were not separately exercised |
| Customer | Registration, login and cart | Guest browsing and tenant-scoped carts | Guest add actions could proceed without authentication | Authenticate before adding an item | Store-specific registration or sign-in restores the item selection and destination | Browser suite exercises both auth paths, pack and quantity restoration, and tenant separation |
| Customer | Checkout and orders | Validated COD, local order, inventory deduction and cart clearing | Missing area policy and explicit service-level session check | Validate eligibility and protect stock on retry or cancellation | Session, store, form, area, minimum, and stock checks. Local checkout commit and guarded cancellation | Browser suite sends two submit clicks, sees one order, checks admin visibility, confirms cancellation, checks stock, and blocks inactive storefront checkout |
| Customer | Account and WhatsApp | Profiles, addresses, history, partial message preview | Missing reorder, password-change preview, clipboard action, and full message | Complete account tools and local order handoff | Validated simulated password change, atomic reorder, full order message and copy | Browser suite verifies saved address, history, reorder, and clipboard text. Password-change preview and address edit/remove branches were not separately exercised |
| Persistence | Local records and uploads | Redux with localStorage and sessionStorage | Image data URLs shared the mock database quota | Store new images separately and preserve older local records | IndexedDB for uploaded images, backward-compatible image references and optional fields, expanded seed for fresh browsers | Browser suite reloads product uploads and local cart data. Legacy data URL compatibility was checked in source |
| UI | Storefront and admin responsiveness | Existing green storefront, admin tables, mobile sidebar and loading states | Desktop sidebar could not collapse. Dialog titles and form labels lacked reliable accessible names | Improve responsive controls and accessible actions | Desktop collapse, labeled forms and dialogs, mobile layouts, responsive galleries, confirmations and toasts | Browser suite checks selected routes at 360, 768, and 1440 px and captures browser console errors |

## Verification and limits

- `npm install` completed in `frontend/` using the relocated dependency tree. `npm run dev` started on port 5173.
- `npm test` passed against both Vite development mode and the production preview on port 4173. Both runs passed the 360, 768, and 1440 px viewport checks and captured zero browser errors.
- `npm run build` passed TypeScript checking and wrote `frontend/dist/`. Rollup emitted two non-blocking annotation warnings from Zod.
- The seed check counted 3 stores, 216 products, 36 categories, and 24 sample orders.
- `frontend/tests/frontend-smoke.mjs` uses an isolated Chromium context. Assertions apply to the routes and workflows it visits.
- All records, auth, tenant isolation, and Cash on Delivery are browser simulations. Use fictional information. Existing profiles retain their stored catalogs. Clear site data to load all 216 seeded products.
- Seeded accounts use the shared demo password. Newly created Shop Admin and customer accounts save a browser-local password credential. WhatsApp previews and copies locally.
- Separate browser profiles and origins have separate records. Simultaneous edits across browser tabs have limited conflict handling. Image storage is subject to browser quota.

## Files changed

- Created `FRONTEND_STATUS.md`, `frontend/public/.gitkeep`, `frontend/src/constants/demo.ts`, `frontend/src/services/images.ts`, and `frontend/src/components/common/StoredImage.tsx`.
- Updated `README.md`, `.gitignore`, the frontend package scripts, and Vite configuration.
- Updated the domain types, seed, Redux store, mock services, cart handoff, routes, admin and store layouts, form and order components, product cards, styles, and the existing auth, platform, shop administration, and customer pages.
- Extended `frontend/tests/frontend-smoke.mjs` to exercise the additional workflows through the UI.

See [README.md](README.md) for commands, routes, and demo credentials.
