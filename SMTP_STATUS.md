# SMTP and OTP status

## Implementation coverage

| Flow | Behavior |
| --- | --- |
| Shared SMTP | All stores and roles use one Gmail account through TLS on port 465. |
| Forgot password | Super Admin, Shop Admin and customers request a code from their own sign-in page. A valid code is exchanged for a single-use reset token. Reset requires matching passwords and revokes that account’s access and refresh sessions. |
| Customer signup | Customers create an account and sign in immediately. OTP is used for password recovery. |
| Shop Admin onboarding | The Super Admin assigns a private recovery email in the store editor. The welcome email links to sign-in. Shop Admins can sign in immediately. |
| Order email | Confirmation on checkout, updates when status changes, and cancellation by the customer or Shop Admin. Idempotent checkout retries and repeated statuses create no additional notification. |
| Database | Revision `20261231_0003` adds `email_challenges`, `email_rate_limits`, and a nullable verification flag to `users`. The revision is applied to `onevisit_multitenant_grocery`. |

### Code protection and delivery

- Six-digit codes use a cryptographically secure random generator. The database stores a keyed SHA-256 digest bound to the role, store, email, purpose, and individual code request. Reset tokens also use secure randomness and are stored as keyed digests.
- A delivered code expires after five minutes and allows five verification attempts. Resends have a 60-second cooldown. The recovery form displays the time remaining reported by the server. A resend replaces the previous code and any reset token. A reset token expires five minutes after verification.
- Database-backed rate limits allow five sends per role, store, and email, and 30 send requests, 60 verifications, and 30 reset attempts per client IP, each over 15 minutes. The client IP comes from the application server’s request scope. Deployments behind a proxy need the server to trust forwarded client addresses only from the actual proxy.
- Request responses are generic across eligible, ineligible, and unknown addresses. Missing SMTP configuration returns HTTP 503 for all code requests. With SMTP configured, the request acknowledgment confirms receipt only. The code becomes usable only after Gmail accepts the message. SMTP failures are logged by event and exception type.
- Order and account emails run after the database transaction commits. A mail failure leaves the order or account change committed.

## Configure Gmail

1. Enable 2-Step Verification on the sending Google account and generate an App Password. [Google App Password setup](https://support.google.com/accounts/answer/185833)
2. Put the full Gmail address in `SMTP_USERNAME` and the App Password in `SMTP_APP_PASSWORD` in `backend/.env`. The example file contains blank placeholders. Keep the configured values private.
3. Restart the backend. A shared, stable `APP_JWT_SECRET` keeps active codes and reset tokens valid across worker processes and restarts.
4. Give each admin account a real recovery address. The Super Admin can save theirs in **Platform settings** and assign a Shop Admin’s address in the store editor. Demo `example.test` addresses are intended for mocked tests.

## Verification

Automated tests replace the Gmail SMTP connection with a local test mailbox. Test runs use disposable databases.

- MySQL API and regression suite with mocked SMTP: **17 passed**.
- MySQL coverage includes signup with SMTP disabled, the server-reported resend cooldown, session revocation, and failed delivery.
- Frontend TypeScript check and Vite production build: **passed**.
- Chromium smoke with direct signup, a live countdown, password recovery, responsive layout, and notification colors: **passed**. The prior standalone tenant-routing suite also passed.

## Remaining issues

- Gmail accepted SMTP authentication with the configured sender. Inbox delivery is separate and has yet to be verified for a new recovery request.
- Background email deliveries are best effort. A process stop or SMTP outage can cause a notification to be missed. OTP users can request another code after the cooldown.
- `alembic check` flags MySQL’s existing `product_reviews.tenant_id_2` foreign-key index. The email migration leaves that index intact.

## Modified paths

The private local configuration is tracked here for reporting only.

| Path | Added | Removed |
| --- | ---: | ---: |
| `backend/.env` | 2 | 0 |
| `backend/.env.example` | 3 | 0 |
| `backend/alembic/versions/20261231_0003_email_challenges.py` | 42 | 0 |
| `backend/app/cli.py` | 8 | 1 |
| `backend/app/config.py` | 2 | 0 |
| `backend/app/models.py` | 22 | 0 |
| `backend/app/routers/authentication.py` | 66 | 3 |
| `backend/app/routers/platform.py` | 16 | 4 |
| `backend/app/routers/shop.py` | 3 | 3 |
| `backend/app/routers/storefront.py` | 5 | 5 |
| `backend/app/schemas.py` | 30 | 0 |
| `backend/app/services/email.py` | 43 | 0 |
| `backend/app/services/orders.py` | 5 | 2 |
| `backend/app/services/otp.py` | 157 | 0 |
| `backend/app/services/stores.py` | 23 | 1 |
| `backend/app/services/views.py` | 4 | 1 |
| `backend/tests/browser_api.py` | 13 | 0 |
| `backend/tests/conftest.py` | 12 | 1 |
| `backend/tests/run_browser.py` | 3 | 1 |
| `backend/tests/smtp_mailbox.py` | 41 | 0 |
| `backend/tests/test_email.py` | 189 | 0 |
| `backend/tests/test_grocery.py` | 14 | 7 |
| `frontend/.env.example` | 1 | 1 |
| `frontend/src/assets/styles.css` | 41 | 7 |
| `frontend/src/components/common/Orders.tsx` | 1 | 1 |
| `frontend/src/components/common/ui.tsx` | 2 | 4 |
| `frontend/src/components/forms/Fields.tsx` | 3 | 3 |
| `frontend/src/components/storefront/WishlistButton.tsx` | 3 | 1 |
| `frontend/src/constants/telugu.ts` | 22 | 0 |
| `frontend/src/features/cart/useShopping.ts` | 1 | 1 |
| `frontend/src/pages/auth/AdminLogin.tsx` | 5 | 1 |
| `frontend/src/pages/auth/CustomerAuth.tsx` | 3 | 3 |
| `frontend/src/pages/auth/CustomerPasswordReset.tsx` | 118 | 13 |
| `frontend/src/pages/auth/EmailCodeForm.tsx` | 54 | 0 |
| `frontend/src/pages/customer/Account.tsx` | 4 | 3 |
| `frontend/src/pages/customer/Cart.tsx` | 3 | 1 |
| `frontend/src/pages/shop-admin/Catalog.tsx` | 2 | 2 |
| `frontend/src/pages/shop-admin/DeliveryZones.tsx` | 1 | 1 |
| `frontend/src/pages/shop-admin/Products.tsx` | 2 | 2 |
| `frontend/src/pages/super-admin/Stores.tsx` | 18 | 5 |
| `frontend/src/routes/index.tsx` | 3 | 0 |
| `frontend/src/services/apiClient.ts` | 3 | 2 |
| `frontend/src/services/groceryApi.ts` | 28 | 2 |
| `frontend/src/store/index.ts` | 3 | 3 |
| `frontend/src/types/domain.ts` | 2 | 1 |
| `frontend/tests/frontend-smoke.mjs` | 71 | 5 |
| `frontend/tests/tenant-routing.mjs` | 1 | 1 |
| `frontend/vite.config.ts` | 1 | 1 |
| `README.md` | 21 | 3 |
| `SMTP_STATUS.md` | 99 | 0 |
