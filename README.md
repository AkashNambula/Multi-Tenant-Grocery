# OneVisit Grocery

React, TypeScript and Vite storefronts and administration with a shared FastAPI and MySQL backend.

## Local setup

Run these PowerShell commands from the repository root. Python 3.14 was used for verification.

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

The existing backend/.env already has the requested localhost MySQL settings. Set DB_PASSWORD manually before initialization. SQLAlchemy URL.create handles special characters. Keep .env private.

```powershell
cd backend
.venv/Scripts/python.exe -m app.cli init-db
.venv/Scripts/python.exe -m app.cli seed-demo
.venv/Scripts/python.exe -m app.cli serve
```

The initialization command creates the configured database if absent and applies Alembic migrations. Demo seeding is insert-only and records its completion. Run migrations directly with .venv/Scripts/python.exe -m alembic upgrade head.

In another terminal run the frontend.

```powershell
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The backend launch command listens on port 8001, and both Vite development and preview proxy `/api` to http://127.0.0.1:8001 by default. Swagger is available at http://127.0.0.1:8001/docs and the API schema at /openapi.json.


Development mode accepts HTTP origins on localhost, 127.0.0.1 and [::1] at any local port, including Vite fallback ports such as 5174. Production uses the explicit APP_ALLOWED_ORIGINS list and the configured platform domain.

## Business onboarding

The landing page shows working storefront and Shop Admin previews. Use **Request a Store** to submit owner and store details. In **Super Admin ? Store Requests**, review the request, enter a reason, and approve it with a unique slug and Shop Admin username or reject it. Direct creation in **Stores** is still available.

Approved owners receive their storefront and Shop Admin URLs plus a 24-hour, single-use password setup link through the existing SMTP service. **Store details** offers copy and open actions and **Resend setup email**. A resend replaces the previous link. Use the password setup link before signing in to a newly approved store. Direct creation still supports setting an initial password.

| Portal | Local path | Production |
| --- | --- | --- |
| Business | `/` | `onevisit.site` |
| Super Admin | `/super-admin` | `admin.onevisit.site` |
| Customer demo | `/store/demo` | `demo.onevisit.site` |
| Shop Admin demo | `/store/demo/admin` | `demo.onevisit.site/admin` |
| Customer storefront | `/store/:slug` | `{slug}.onevisit.site` |
| Shop Admin | `/store/:slug/admin` | `{slug}.onevisit.site/admin` |
| API | `127.0.0.1:8001` | `api.onevisit.site` |

The demos load synthetic data from a read-only API. Browse 12 grocery categories, open product pages with related items, and access Wishlist and Cart from the storefront header. Shop Admin Demo shares the live admin layout and lets you add or edit sample products and stock. These changes are shared by the two demos in the current tab until it reloads. The demos submit no orders and send no mail. The public landing page and directory endpoint expose no tenant list. Apply Alembic revision `20261231_0004` with `.venv/Scripts/python.exe -m alembic upgrade head` from `backend`. See [BUSINESS_ONBOARDING_STATUS.md](BUSINESS_ONBOARDING_STATUS.md) for verification.

## Accounts and routing

Explicit demo seeding creates superadmin, lakshmi.admin, fresh.admin and venkat.admin. Customers use asha@example.test separately in each store. The fictional demo password is Demo1234!.

Local paths include /super-admin/login, /store/lakshmi, /store/lakshmi/admin/login, /store/freshmart and /store/venkateswara. Previous seeded slugs remain aliases. Production URLs use onevisit.site, admin.onevisit.site, {storeSlug}.onevisit.site and api.onevisit.site. Configure VITE_API_BASE_URL and VITE_BASE_DOMAIN through frontend environment variables.

For initial accounts without demo records, use python -m app.cli create-admin USERNAME from the backend virtual environment. The command prompts for a password. APP_ENV=production requires APP_JWT_SECRET of at least 32 random characters and APP_COOKIE_SECURE=true. Set APP_ALLOWED_ORIGINS for permitted browser origins. Development generates an ephemeral signing secret when none is configured. Set a stable secret when running multiple workers.

## Email and password recovery

Set these two values in the existing `backend/.env` and restart the backend. All stores and roles use the same Gmail sender through `smtp.gmail.com:465` with TLS.

```dotenv
SMTP_USERNAME=
SMTP_APP_PASSWORD=
```

Enable 2-Step Verification on the sender’s Google account and generate a Google App Password for `SMTP_APP_PASSWORD`. Set `SMTP_USERNAME` to the full Gmail address. [Google App Password setup](https://support.google.com/accounts/answer/185833)

- Each sign-in page has **Forgot password?**. Enter the registered email, verify the six-digit code, and set and confirm the new password. A completed reset revokes all sessions for that account.
- Set a Super Admin’s recovery email in **Platform settings**. Set a Shop Admin’s email in the store editor. New Shop Admins use **Verify email** on their own store’s sign-in page before signing in.
- Customers can create an account and sign in immediately. Forgot password uses the email registered at the same store and shows a live resend countdown. Demo addresses under `example.test` are for automated tests.
- The application emails order confirmations, status changes and cancellations, and sends a welcome message for new Shop Admins. Orders commit before email delivery is attempted.

Apply Alembic revision `20261231_0003` with `.venv/Scripts/python.exe -m alembic upgrade head` from `backend`. See [SMTP_STATUS.md](SMTP_STATUS.md) for security, verification results, and delivery behavior.

## Browser data migration

If previous records exist in this browser, the business landing page provides Export previous browser data. It includes IndexedDB images and excludes password credentials. Treat the downloaded file as private customer data.

Import into the intended database before demo seeding when preserving modified demo records from the browser.

```powershell
cd backend
.venv/Scripts/python.exe -m app.cli import-legacy PATH_TO_PRIVATE_EXPORT.json
```

Imports insert missing records and retain existing database values. Imported legacy accounts start with sign-in disabled because browser password hashes cannot become Argon2id hashes. Use python -m app.cli set-password USER_ID to set their passwords interactively. Guest wishlist records and pending browser actions remain in the private export for manual reconciliation. Existing browser storage remains available after export.

## Tests and build

```powershell
cd backend
$env:TEST_MYSQL='1'
.venv/Scripts/python.exe -m pytest -q --basetemp=.test-runtime/pytest
cd ../frontend
npm run build
npm run test:e2e
npm run test:tenancy
```

MySQL tests create and remove uniquely named onevisit_pytest_* databases. Browser runners create and remove onevisit_e2e_* databases, apply migrations, seed data, start temporary services and run Chromium through Playwright. The configured application database is preserved. Test credentials must have permission to create disposable databases. Set DB_HOST and DB_PORT in the test process to use a separate test server.

Without TEST_MYSQL=1, backend tests use an isolated SQLite file and skip the MySQL concurrency check. Browser tests require MySQL and an installed Chrome or Edge executable. CHROME_PATH can select another Chromium executable.

## Data and operations

The backend keeps authentication, prices, inventory, addresses and orders in MySQL. Access tokens stay in memory and refresh tokens use HttpOnly cookies. Tenant-qualified foreign keys and backend authorization enforce store ownership. Monetary columns use DECIMAL. Mutations lock the store row to serialize cart, inventory and order operations. This favors consistency with modest per-store write throughput.

Uploads use APP_UPLOAD_DIR, defaulting to backend/uploads, and tenant directories. The API verifies image content and re-encodes accepted images as WebP. Database records retain references. Back up MySQL and uploads together.

See BACKEND_STATUS.md for coverage, API endpoints, verification results and remaining work.
