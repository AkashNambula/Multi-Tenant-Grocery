# DailyBasket

DailyBasket is a local React and TypeScript demo for a network of independent grocery stores. It includes a platform portal, a tenant-scoped shop portal, and public customer storefronts.

## Technology and layout

React, TypeScript, Vite, Tailwind CSS, React Router, Redux Toolkit, React Hook Form, Zod, Lucide, and Recharts. Browser storage uses localStorage for mock records, sessionStorage for active sign-ins, and IndexedDB for new image uploads.

```text
Multi-Tenant Grocery/
  frontend/
    public/
    src/
      assets/ components/ constants/ features/ hooks/ layouts/
      mocks/ pages/{auth,customer,shop-admin,super-admin}/ routes/
      services/ store/ types/ utils/ validations/
      App.tsx main.tsx
    tests/
    index.html package.json package-lock.json tsconfig.json vite.config.ts
  .gitignore
  README.md
  FRONTEND_STATUS.md
```

## Run locally

Use Node.js 20.19+ or 22.12+.

```sh
cd frontend
npm install
npm run dev
npm run build
npm run preview
```

Open http://localhost:5173 for the store directory. On PowerShell systems that block npm's script shim, use `npm.cmd` in place of `npm`.

## Demo accounts

| Role | Login | Username or email |
| --- | --- | --- |
| Super Admin | `/super-admin/login` | `superadmin` |
| Shop Admin, Sri Lakshmi Kirana Store | `/store/lakshmi/admin/login` | `lakshmi.admin` |
| Shop Admin, Fresh Mart | `/store/freshmart/admin/login` | `fresh.admin` |
| Shop Admin, Venkateswara Supermarket | `/store/venkateswara/admin/login` | `venkat.admin` |
| Customer, any seeded store | `/store/:storeSlug/login` | `asha@example.test` or `9000000001` |

The seeded demo accounts use `Demo1234!`. The public directory omits the Super Admin link. When the Super Admin creates a store, they set its Shop Admin password and get separate Shop Admin and customer links in Store Details. These links use the stores saved in the current browser profile. Shoppers can create an account from their store's sign-in page and return using their own password. Customers can change their password in their profile and use Remember me on the current browser.

The Shop Admin can upload a logo in Store settings. After saving, the logo appears in the Shop Admin workspace, the storefront header and homepage hero, and both store sign-in pages. Custom passwords use salted PBKDF2 via Web Crypto, which requires localhost or HTTPS.

The Super Admin sets **Shop Admin tab permissions** when creating or editing a store. New stores start with all tabs off. Existing stores without saved permissions retain full tab access. The Shop Admin opens the first enabled tab after signing in. Disabled tabs are hidden from the sidebar and their direct URLs display an access message. The separate **Allow Shop Admin access** checkbox controls sign-in for the whole account.

**Coupons** require an explicit grant from the Super Admin. The Shop Admin can set a coupon name, code, and fixed or percentage discount. Shoppers can apply one active coupon per order from checkout. Discounts apply to the merchandise total after product discounts. Delivery charges and minimum-order requirements use the pre-coupon merchandise total.

The Super Admin can choose one of 12 color palettes during store creation or from **Store themes**. The palette applies to that store's storefront, customer sign-in, Shop Admin sign-in, and Shop Admin portal. Theme changes support a preview, cancellation before saving, and restoration of the previous saved palette.

## Tenant routing

The same React application handles every URL. Set public Vite configuration in `frontend/.env.local` using `frontend/.env.example` as a template.

| Setting | Default | Behavior |
| --- | --- | --- |
| `VITE_BASE_DOMAIN` | `onevisit.site` | Root domain used for hostname validation and future store links. |
| `VITE_TENANT_ROUTING_MODE` | `auto` | Uses path routing on localhost and loopback, and validates production hosts on the base domain. Set `path` for another development hostname or `subdomain` to require production hosts. |

| Surface | Local path on the current development origin | Future production address |
| --- | --- | --- |
| Main website and store directory | `/` | `https://onevisit.site` |
| Super Admin | `/super-admin` | `https://admin.onevisit.site` |
| Super Admin sign-in | `/super-admin/login` | `https://admin.onevisit.site/login` |
| Customer storefront | `/store/:storeSlug` | `https://<store-slug>.onevisit.site` |
| Shop Admin | `/store/:storeSlug/admin` | `https://<store-slug>.onevisit.site/admin` |
| Shop Admin sign-in | `/store/:storeSlug/admin/login` | `https://<store-slug>.onevisit.site/admin/login` |

The frontend resolves the complete hostname and route before loading a portal. Unknown stores and inactive stores render distinct pages. Shop Admin routes enforce the assigned tenant and its enabled modules. Tenant settings and records are keyed by the immutable tenant ID. Existing paths under `/shop-admin` remain available for local compatibility, and old seeded links using `sri-lakshmi-kirana`, `fresh-mart`, and `venkateswara-supermarket` still resolve.

Create a store from Super Admin → Stores → Create store. The form suggests a slug from the name and previews its hostname. Slugs use lowercase ASCII letters, digits and internal hyphens, with a limit of 63 characters. Reserved names and case-insensitive duplicates are rejected. The slug stays fixed after creation, including when the display name changes. The creation dialog and Store Details provide copyable customer and Shop Admin links. Local preview buttons use your current development origin.

Under each storefront base, use `products`, `product/:productId`, `categories`, `login`, `register`, `cart`, `checkout`, and `my-orders`. The registration alias opens `login?mode=register`. Under each Shop Admin base, use `products`, `categories`, `inventory`, `orders`, `customers`, `coupons`, and `settings`, subject to store permissions.

Within the admin portals, only the assigned Shop Admin can view a store's customer records and order history, subject to the Customers and Orders permissions. Customers can see their own orders from their storefront account.

## Features

- Platform dashboard, store creation and editing, storefront previews and URLs, store activation, independent Shop Admin access, and platform reports.
- Store-specific products, pack prices and stock, archived catalog records, category editing, inventory history with adjustment reasons, customer details and history, per-pack discounts in Edit product, banners, and delivery settings.
- Three fictional stores with 72 grocery products each, demo prices and stock, generated product photos, fictional customer accounts, and sample orders. Selected products show a labeled demo review until they receive a customer review.
- Public storefront browsing with category, brand, price, availability, and discount filters, sorting, pagination, pack selectors, product galleries, and featured, best-selling, essential, offer, and recent-product shelves.
- Shoppers can browse as guests. Confirming Add to Cart or choosing Buy Now opens that store's registration page with a sign-in option. Successful authentication restores the selected pack, quantity, or custom weight once. Add to Cart returns to the original page, and Buy Now opens checkout.
- Validated Cash on Delivery checkout updates stock, writes an order, and clears the basket in one local commit. Simulated order cancellation restores stock for available catalog items.
- Customer profiles, saved delivery addresses, order history, and reorder. Shoppers can opt into WhatsApp at checkout. After the order is saved, the store's WhatsApp chat opens with a numbered order summary ready to send.
- Verified product reviews after delivery, with 1–5 stars, written feedback, and up to three optional photos. Reviews appear on the product page for shoppers using the same browser profile.
- Redux Toolkit state with browser persistence and cross-tab refresh. Mock mutations are in `frontend/src/services/mockApi.ts`.

## Browser smoke test

Run `npm test` or `npm run test:e2e` from `frontend` while the dev server is running. The suite uses installed Chrome, Chromium, or Edge in headless mode. Set `CHROME_PATH` for another browser executable and `FRONTEND_URL` for another server URL, such as a production preview. The suite uses a fresh browser context. See [FRONTEND_STATUS.md](FRONTEND_STATUS.md) for verification coverage.

Run `npm run build` followed by `npm run test:tenancy` to exercise hostname resolution, slug validation, and portal navigation. Playwright serves the built files locally under simulated HTTPS hostnames, so this test runs without contacting the domain or changing DNS.

## Future deployment requirements

These are design notes for a later deployment. The current application runs entirely in the browser.

| Example DNS record | Name | Target |
| --- | --- | --- |
| A | `@` | `SERVER_IP` |
| A | `*` | `SERVER_IP` |
| A | `admin` | `SERVER_IP` |
| A | `api` | `SERVER_IP` |

- Use a host that accepts wildcard domains. One wildcard DNS record allows new first-level store subdomains to resolve to the same server. Keep platform names reserved for their own entries and services.
- In a future Nginx configuration, route the root, admin host, and store wildcard to one built React bundle. Use an SPA fallback such as `try_files $uri $uri/ /index.html` for frontend routes. Put the future API host in its own virtual host and preserve the incoming host for server-side tenant resolution. [Nginx server names](https://nginx.org/en/docs/http/server_names.html) · [Nginx try_files](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)
- Use a TLS certificate covering both `onevisit.site` and `*.onevisit.site`. The wildcard only covers the subdomains. Plan for renewal automation. Let's Encrypt documents DNS validation for wildcard certificates. [Let's Encrypt challenge types](https://letsencrypt.org/docs/challenge-types/)
- A future shared service can use `api.onevisit.site`, FastAPI, and MongoDB when approved. It must resolve the tenant, authenticate users, enforce tenant authorization on every data operation, and use explicit CORS rules for trusted frontend origins. Then creating a tenant record will make its store reachable through the existing wildcard without a new frontend deployment.

## Demo limitations

Authentication, authorization, tenant isolation, inventory, orders, and payments are browser-only simulations. Use fictional customer details and passwords. Same-origin local routing supports the full store creation workflow. Each subdomain has separate localStorage and IndexedDB, so a mock store created on the admin origin does not appear on a separate origin. The production host checks simulate routing with origin-local fixtures. Existing local records are preserved when the seed changes, and simultaneous tab edits have limited conflict handling.

Uploads accept PNG, JPEG, WebP, or GIF files up to 2 MB each, with up to eight product images. IndexedDB is subject to browser quota and can retain unreferenced uploads until site data is cleared. Cash on Delivery is simulated. Shoppers tap Send in WhatsApp to share the message. If the chat does not open, they can open it from the order confirmation. Checkout matches configured delivery areas by name, ignoring case. A blank delivery-area list accepts any area.
