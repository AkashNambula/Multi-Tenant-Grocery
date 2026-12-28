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
| Shop Admin, Sri Lakshmi Kirana Store | `/store/sri-lakshmi-kirana/admin/login` | `lakshmi.admin` |
| Shop Admin, Fresh Mart | `/store/fresh-mart/admin/login` | `fresh.admin` |
| Shop Admin, Venkateswara Supermarket | `/store/venkateswara-supermarket/admin/login` | `venkat.admin` |
| Customer, any seeded store | `/store/:storeSlug/login` | `asha@example.test` or `9000000001` |

The seeded demo accounts use `Demo1234!`. The public directory omits the Super Admin link. When the Super Admin creates a store, they set its Shop Admin password and get separate Shop Admin and customer links in Store Details. These links use the stores saved in the current browser profile. Shoppers can create an account from their store's sign-in page and return using their own password. Customers can change their password in their profile and use Remember me on the current browser.

The Shop Admin can upload a logo in Store settings. After saving, the logo appears in the Shop Admin workspace, the storefront header and homepage hero, and both store sign-in pages. Custom passwords use salted PBKDF2 via Web Crypto, which requires localhost or HTTPS.

The Super Admin sets **Shop Admin tab permissions** when creating or editing a store. New stores start with all tabs off. Existing stores without saved permissions retain full tab access. The Shop Admin opens the first enabled tab after signing in. Disabled tabs are hidden from the sidebar and their direct URLs display an access message. The separate **Allow Shop Admin access** checkbox controls sign-in for the whole account.

**Coupons** require an explicit grant from the Super Admin. The Shop Admin can set a coupon name, code, and fixed or percentage discount. Shoppers can apply one active coupon per order from checkout. Discounts apply to the merchandise total after product discounts. Delivery charges and minimum-order requirements use the pre-coupon merchandise total.

## Routes

- **Public** · `/` and `/store/:storeSlug`. Seeded slugs are `sri-lakshmi-kirana`, `fresh-mart`, and `venkateswara-supermarket`.
- **Super Admin** · Under `/super-admin`, use `login`, `dashboard`, `stores`, `stores/create`, `stores/:storeId`, `stores/:storeId/edit`, `shop-admins`, `reports`, and `settings`. Reports cover store status and Shop Admin sign-in access.
- **Shop Admin** · Sign in at `/store/:storeSlug/admin/login`. Under `/shop-admin`, use `dashboard`, `products`, `products/create`, `products/:productId`, `products/:productId/edit`, `categories`, `subcategories`, `inventory`, `orders`, `orders/:orderId`, `customers`, `offers`, `banners`, `reports`, and `settings`.
- **Storefront** · Under `/store/:storeSlug`, use `categories`, `category/:categoryId`, `products`, `product/:productId`, `offers`, `login`, `logout`, `cart`, `checkout`, `order-success/:orderId`, `my-orders`, `my-orders/:orderId`, `profile`, and `addresses`. The `login?mode=register` URL opens registration.

Within the admin portals, only the assigned Shop Admin can view a store's customer records and order history, subject to the Customers and Orders permissions. Customers can see their own orders from their storefront account.

## Features

- Platform dashboard, store creation and editing, storefront previews and URLs, store activation, independent Shop Admin access, and platform reports.
- Store-specific products, pack prices and stock, archived catalog records, category and subcategory editing, inventory history with adjustment reasons, customer details and history, offers, banners, and delivery settings.
- Three fictional stores with 72 grocery products each on a fresh browser profile, fictional customer accounts, and sample orders.
- Public storefront browsing with category, brand, price, availability, and discount filters, sorting, pagination, pack selectors, product galleries, and featured, best-selling, essential, offer, and recent-product shelves.
- Shoppers can build a guest basket and fill out checkout before signing in. Selecting Place order opens registration or sign-in and then returns to checkout with the basket, delivery details, and coupon.
- Validated Cash on Delivery checkout updates stock, writes an order, and clears the basket in one local commit. Simulated order cancellation restores stock for available catalog items.
- Customer profiles, saved delivery addresses, order history, reorder, and a copyable WhatsApp order preview.
- Redux Toolkit state with browser persistence and cross-tab refresh. Mock mutations are in `frontend/src/services/mockApi.ts`.

## Browser smoke test

Run `npm test` or `npm run test:e2e` from `frontend` while the dev server is running. The suite uses installed Chrome, Chromium, or Edge in headless mode. Set `CHROME_PATH` for another browser executable and `FRONTEND_URL` for another server URL, such as a production preview. The suite uses a fresh browser context. See [FRONTEND_STATUS.md](FRONTEND_STATUS.md) for verification coverage.

## Demo limitations

Authentication, authorization, tenant isolation, inventory, orders, and payments are browser-only simulations. Use fictional customer details and addresses. Each browser profile and origin has its own records, and simultaneous tab edits have limited conflict handling. Existing local records are preserved when the seed changes. Clearing site data removes local changes and reloads the expanded demo seed.

Uploads accept PNG, JPEG, WebP, or GIF files up to 2 MB each, with up to eight product images. IndexedDB is subject to browser quota and can retain unreferenced uploads until site data is cleared. Cash on Delivery is simulated. The WhatsApp workflow previews and copies text locally. Checkout matches configured delivery areas by name, ignoring case. A blank delivery-area list accepts any area.
