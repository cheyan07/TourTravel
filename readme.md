# TourTravel — Guided Expedition & Private Group Booking Platform

A full-stack MERN application built for booking independently organized **private group expeditions**. Built with **React 19 + Vite + Tailwind CSS v4** (`frontend/`, deployed on Vercel) and **Node.js + Express 5 + MongoDB/Mongoose 9** (`backend/`, deployed on Render), featuring hardened cross-origin authentication, idempotent Stripe Checkout payments, crash-recoverable webhooks, persistent MongoDB rate limiting, and durable transactional email delivery.

---

## 1. Business Model & Architecture Overview

### Private Group Tour Model

TourTravel operates on a **private group tour booking model**:

- Each customer books an independently organized tour for themselves and their chosen group of travelers (1 up to the tour's `maxGroupSize`).
- `maxGroupSize` represents the **maximum number of travelers permitted within an individual booking**, rather than shared departure seat inventory across different customers.
- There is no global shared seat locking or cross-customer capacity contention; instead, backend integrity guarantees ensure every individual booking stores an immutable snapshot of its SPOC contact details, traveler manifest (`name`, `age`), server-computed `pricePerPerson`, `totalPrice`, and `currency`.

### Modular Monolithic MERN Stack

- **Frontend (`frontend/`)** — Deployed independently on **Vercel** (`vercel.json` SPA rewrites + security headers): React 19 SPA, Axios client with hybrid auth + CSRF interceptor (`src/services/api.js`), Mapbox GL JS route visualization, debounced tour search/filtering, Checkout initiation with stable client idempotency keys, and read-only session polling + explicit POST payment verification.
- **Backend (`backend/`)** — Deployed independently on **Render**: Express 5 REST API (`app.js`, `server.js`) organized into thin controllers, focused domain services (`services/booking/*`, `services/rateLimit/*`, `services/email/*`, `services/tour/*`), Mongoose models, Helmet/CORS/Origin/CSRF security middleware, and React Email (`emails/*.tsx`) templates bundled with esbuild (`dist/emails/index.js`).

---

## 2. Authentication, Cross-Origin Architecture & Security Trade-Offs

### Hybrid Cross-Origin Authentication (`HttpOnly` Cookie + `localStorage` Bearer Fallback)

Because the frontend (Vercel) and backend (Render) live on **different origins** (`https://<app>.vercel.app` and `https://<api>.onrender.com`), strict privacy browsers (Safari ITP, Firefox ETP, incognito Chromium) may block third-party `SameSite=None; Secure` cookies.

To preserve reliability across all browsers without introducing a custom reverse proxy:

1. **Primary Transport (`HttpOnly` JWT Cookie)**: Login and OTP signup completion set an `HttpOnly` `jwt` cookie (`SameSite=None; Secure` on HTTPS/production, `SameSite=Lax` on local HTTP) plus an `HttpOnly` `tt_csrf` nonce cookie.
2. **Fallback Transport (`localStorage` Bearer Token)**: Responses also return the signed `HS256` JWT in JSON (`token`). `frontend/src/services/api.js` stores this token as a fallback and sends `Authorization: Bearer <token>` on Axios requests.
3. **Strict Transport Precedence (`authController.protect`)**: When an explicit `Authorization: Bearer ...` header is present, it takes strict precedence and **never silently falls back** to the `jwt` cookie if invalid or malformed.
4. **Password-Change Session Invalidation**: Both `updateMyPassword` and `resetPassword` update `passwordChangedAt` (rejecting older JWTs whose `iat` precedes the password change) and issue fresh tokens.

#### Security Trade-Offs of the `localStorage` Fallback

- **Trade-off**: Unlike `HttpOnly` cookies, any token stored in `localStorage` can be read by JavaScript executing in the same origin if an XSS vulnerability occurs.
- **Compensating Controls**:
  - Zero `dangerouslySetInnerHTML` in React components and automatic React JSX escaping.
  - Backend input sanitization (`express-mongo-sanitize`, custom HTML entity encoder `xssSanitize`, `hpp`).
  - Strict Helmet CSP (`frameAncestors: ['none']`, `formAction: ['self']`, `objectSrc: ['none']`, no insecure `http:` script sources) plus Vercel frontend headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).
  - Bounded JWT lifetime (`JWT_EXPIRES_IN=90d`) and immediate logout clearing (`POST /api/v1/users/logout` clears cookies on server and removes cached client tokens).

### CSRF & Origin Protection (`csrfProtection.js`, `originPolicy.js`)

- Every browser request with an `Origin` (or `Referer`) header is checked against explicit trusted origins (`FRONTEND_URL` and comma-separated `CORS_ORIGINS`). **Permissive production wildcards are disabled**: if `FRONTEND_URL`/`CORS_ORIGINS` are empty in `production`, CORS and Origin checks reject cross-origin browser requests (`403`).
- Cookie-authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE` using `jwt` cookie without an explicit Bearer header) must supply a matching HMAC-SHA256 `X-CSRF-Token` derived from the `HttpOnly` `tt_csrf` nonce cookie (`crypto.timingSafeEqual`).
- The SPA captures `X-CSRF-Token` from login, signup completion, `/api/v1/users/me`, or bootstraps it via `GET /api/v1/csrf-token` before issuing cookie-authenticated mutations.
- Raw-body Stripe webhooks (`/webhook-checkout`, `/api/v1/webhook-checkout`) bypass CSRF/Origin browser checks and rely strictly on Stripe's cryptographic `Stripe-Signature` verification.

---

## 3. Stripe Payment Architecture, Idempotency & State Machine

### Checkout Session Idempotency (`checkoutService.js`)

- Legacy `GET /api/v1/bookings/checkout-session/:tourId` has been **removed**; checkout sessions are created exclusively via `POST /api/v1/bookings/checkout-session/:tourId`.
- Clients pass a validated `Idempotency-Key` header or body (`8–128` characters matching `^[A-Za-z0-9_.:-]+$`). `GroupBookingModal.jsx` persists one attempt fingerprint + key across retries of the same reservation payload.
- **Canonical Payload Hashing (`requestHash`)**: Server computes a SHA-256 hash across `{ tourId, userId, numberOfTravelers, pricePerPerson, totalPrice, currency, spoc, travelers }`. Reusing an existing `idempotencyKey` with different booking details or pricing returns **`409 Conflict`**.
- **Booking-First Atomic Persistence & Timeout Recovery**:
  1. Server allocates the MongoDB `Booking._id` upfront and sets deterministic `stripeIdempotencyKey = chk_<bookingId>`.
  2. Server inserts the `Booking` (guarded by unique partial index `{ user: 1, idempotencyKey: 1 }`; concurrent `E11000` duplicates gracefully load the winning record).
  3. Server safely supersedes older open pending sessions for that `(user, tour)` — expiring open Stripe sessions or fulfilling them immediately if a race already completed payment on Stripe.
  4. Stripe session creation runs with `{ idempotencyKey: "chk_<bookingId>" }`. If a network timeout happens after Stripe created the session (before MongoDB stores `stripeCheckoutSessionId`), retrying the checkout request recovers the **exact same Stripe session** using `chk_<bookingId>` rather than double-charging or creating duplicate bookings.

### Payment Integrity Validation (`paymentStateService.js`)

Before any booking transitions to `paid` (via webhook, `POST /verify-session`, or `POST /:bookingId/reconcile`), `verifyPaymentIntegrity` validates:

1. `session.mode === 'payment'` and `session.payment_status === 'paid'`.
2. **Expected Amount in Minor Units**: `session.amount_total === rupeesToPaise(booking.totalPrice)`. Server **never overwrites** booking prices with Stripe's returned amount.
3. **Expected Currency**: `session.currency.toLowerCase() === booking.currency.toLowerCase()`.
4. **Session Identity**: Matches persisted `booking.stripeCheckoutSessionId`.
5. **Booking, User & Tour Identity**: Matches `metadata.bookingId`, `client_reference_id`, `metadata.userId`/`customer_email`, and `metadata.tourId`.

Any mismatch preserves original financial records untouched, creates a persistent **`PaymentDiscrepancy`** document (`amount_mismatch`, `currency_mismatch`, `session_mismatch`, `identity_mismatch`, `duplicate_payment_conflict`, `refunded_booking_conflict`, `unmapped_paid_session`, `refund_amount_mismatch`, `refund_currency_mismatch`, `refund_state_conflict`, or `unmapped_refund_event`), sets `hasPaymentDiscrepancy: true`, and returns `409 Conflict` for manual/admin reconciliation.

### Payment Lifecycle States, Refunds & Cancellation (`refundService.js`, `paymentStateService.js`)

Allowed transitions enforced by `paymentStateService.js`:

- `pending` -> `paid` | `failed` | `expired`
- `failed` | `expired` -> `paid` (only when a verified paid Stripe session matching the immutable snapshot arrives)
- `paid` -> `refund_pending` | `refunded`
- `refund_pending` -> `refunded` | `refund_failed`
- `refund_failed` -> `refund_pending` | `refunded` (preserves `paid: true`, `bookingStatus: 'confirmed'`, and `capacityRestored: false` so failed refunds never corrupt booking/capacity state and remain retryable)
- `refunded` -> terminal (`paid: false`, `bookingStatus: 'cancelled'`, `capacityRestored: true`; stale paid or delayed refund-pending/failed events cannot overwrite `refunded`)

#### Stripe Refund Execution & Idempotency

- `POST /api/v1/bookings/:id/refund` (and `POST /api/v1/bookings/:id/cancel` for paid bookings) authorizes strictly the **booking owner or an admin** (`403` otherwise), verifies cancellation policy eligibility, derives the refund amount exclusively from trusted backend `Booking` totals (never frontend input), and guards against exceeding the Stripe PaymentIntent captured amount.
- Atomically claims `{ _id, paymentStatus: { $in: ['paid', 'refund_failed'] } }` -> `refund_pending`, incrementing `refundAttemptCount` and persisting deterministic `refundIdempotencyKey` (`refund_<bookingId>_a<attempt>`) **before** calling `stripe.refunds.create(..., { idempotencyKey })`.
- If Stripe succeeds synchronously (`refund.status === 'succeeded'`), transitions atomically to `refunded`, releases reservation capacity strictly once (`capacityRestored: { $ne: true }`), resolves open discrepancies, and enqueues an idempotent refund confirmation email (`booking_refund:<bookingId>`).
- If Stripe creates the refund asynchronously (`pending`), keeps `refund_pending` until webhook settlement (`refund.updated` / `charge.refunded`). If the database update fails or times out after Stripe created the refund, webhooks or `POST /:bookingId/reconcile` / retry recover the exact refund cleanly from Stripe without duplicate refunds.

Delayed `checkout.session.expired` or `checkout.session.async_payment_failed` events cannot overwrite `paid` bookings (`ignored_stale`). Generic CRUD `PATCH /api/v1/bookings/:id` blocks all protected financial/refund/cancellation fields, and `DELETE /api/v1/bookings/:id` blocks deletion of `paid`, `refund_pending`, `refund_failed`, or `refunded` bookings.

### Durable Webhook Deduplication & Recovery (`webhookService.js`)

- Mounted **before** `express.json()` with `express.raw({ type: 'application/json', limit: '256kb' })` so raw bytes pass signature validation (`stripe.webhooks.constructEvent`).
- **Lease-Based Processing State Machine (`StripeEvent`)**:
  - Each event starts as `processing` with a 60-second `leaseExpiresAt`.
  - A `StripeEvent` is marked `completed` **only after** durable booking fulfillment/refund settlement finishes.
  - On transient failure, `StripeEvent` transitions to `failed` and the endpoint returns **`500`** so Stripe retries delivery cleanly.
  - On retry (or if a worker crashes and `leaseExpiresAt` expires), the event is atomically reclaimed and resumed.
  - Concurrent duplicate deliveries for an in-flight event return **`503`** with `Retry-After: 5`; already-completed duplicates return **`200 { received: true, duplicate: true }`**.
- **Supported Required Stripe Events**:
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.async_payment_failed`
  - `checkout.session.expired`
  - `refund.created`
  - `refund.updated`
  - `charge.refund.updated`
  - `charge.refunded`

### Durable Confirmation & Refund Email Outbox (`emailOutbox.service.js`)

- Payment and refund confirmation emails (`BookingConfirmationEmail.tsx`, `RefundConfirmationEmail.tsx`) are enqueued into the MongoDB **`EmailDelivery`** collection keyed by unique `dedupeKey` (`booking_confirmation:<bookingId>`, `booking_refund:<bookingId>`).
- Email delivery runs non-blocking **after** fulfillment/refund completion succeeds; SMTP/SendGrid outages never invalidate a confirmed payment or completed refund.
- A background worker (`startEmailRetryWorker`) retries `failed` or stale `processing` deliveries every 30s with bounded exponential backoff (`[15s, 60s, 3m, 10m]`, `maxAttempts: 5`).

---

## 4. API Endpoints Reference

### System & Security

| Method | Path                 | Auth          | Purpose                                                        |
| ------ | -------------------- | ------------- | -------------------------------------------------------------- |
| `GET`  | `/`                  | Public        | API status banner                                              |
| `GET`  | `/api/v1/health`     | Public        | Readiness check (`200` when MongoDB connected, `503` degraded) |
| `GET`  | `/api/v1/csrf-token` | Public/Cookie | Issues `tt_csrf` nonce cookie + `X-CSRF-Token` header/JSON     |

### Authentication & Users (`/api/v1/users`)

| Method             | Path                     | Auth     | Purpose                                                                |
| ------------------ | ------------------------ | -------- | ---------------------------------------------------------------------- |
| `POST`             | `/signup/request-otp`    | Public   | Issues 6-digit OTP email for registration                              |
| `POST`             | `/signup/resend-otp`     | Public   | Resends OTP (enforces 60s cooldown & 5/1h cap)                         |
| `POST`             | `/signup/complete`       | Public   | Verifies OTP atomically & completes verified account                   |
| `POST`             | `/signup`                | Public   | Disabled (`400`) — directs clients to OTP signup flow                  |
| `POST`             | `/login`                 | Public   | Authenticates user with atomic brute-force reservation (`5/15m` combo) |
| `POST`             | `/logout`                | Public   | Clears `jwt` and `tt_csrf` cookies (`GET /logout` removed -> `404`)    |
| `POST`             | `/forgotPassword`        | Public   | Sends password reset token (`3/1h` email, `10/1h` IP)                  |
| `PATCH`            | `/resetPassword/:token`  | Public   | Resets password and invalidates prior JWTs                             |
| `GET`              | `/me`                    | User JWT | Returns current user + refreshes CSRF header                           |
| `PATCH`            | `/updateMe`              | User JWT | Updates name/email/phone and optional profile image upload             |
| `PATCH`            | `/updateMyPassword`      | User JWT | Updates password cleanly & rotates tokens                              |
| `DELETE`           | `/deleteMe`              | User JWT | Deactivates account (`active: false`)                                  |
| `DELETE`           | `/photo`, `/deletePhoto` | User JWT | Removes profile photo from Cloudinary & user doc                       |
| `GET/POST`         | `/`                      | Admin    | Lists or creates user accounts                                         |
| `GET/PATCH/DELETE` | `/:id`                   | Admin    | Inspects, updates, or deletes user by ID                               |

### Tours & Reviews (`/api/v1/tours`, `/api/v1/reviews`)

| Method                  | Path                                                                       | Auth                     | Purpose                                           |
| ----------------------- | -------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------- |
| `GET`                   | `/api/v1/tours`                                                            | Public                   | Filterable, sortable, paginated tour catalog      |
| `GET`                   | `/api/v1/tours/top-5-cheap`                                                | Public                   | Top 5 high-rated affordable tours alias           |
| `GET`                   | `/api/v1/tours/tour-stats`                                                 | Public                   | Aggregate difficulty statistics                   |
| `GET`                   | `/api/v1/tours/tours-within/:distance/center/:latlng/unit/:unit`           | Public                   | Geospatial radius query                           |
| `GET`                   | `/api/v1/tours/distances/:latlng/unit/:unit`                               | Public                   | Geospatial distance calculation                   |
| `GET`                   | `/api/v1/tours/slug/:slug`                                                 | Public                   | Single tour lookup by slug with populated reviews |
| `GET`                   | `/api/v1/tours/:id`                                                        | Public                   | Single tour lookup by ID                          |
| `GET`                   | `/api/v1/tours/monthly-plan/:year`                                         | Admin, Lead-Guide, Guide | Monthly itinerary plan breakdown                  |
| `POST`                  | `/api/v1/tours`                                                            | Admin, Lead-Guide        | Creates tour                                      |
| `PATCH/DELETE`          | `/api/v1/tours/:id`                                                        | Admin, Lead-Guide        | Updates or deletes tour                           |
| `GET/POST/DELETE/PATCH` | `/api/v1/tours/:id/image-config`, `/image-cover`, `/images`, `/image-urls` | Admin, Lead-Guide        | Cloudinary cover & gallery asset management       |
| `GET`                   | `/api/v1/reviews`, `/api/v1/tours/:tourId/reviews`                         | Public                   | Reads reviews                                     |
| `POST`                  | `/api/v1/reviews`, `/api/v1/tours/:tourId/reviews`                         | User (Paid booking)      | Creates verified customer review                  |
| `PATCH/DELETE`          | `/api/v1/reviews/:id`, `/api/v1/tours/:tourId/reviews/:id`                 | Author or Admin          | Updates or deletes review                         |

### Bookings & Stripe Webhooks (`/api/v1/bookings`, `/webhook-checkout`)

| Method             | Path                                                    | Auth              | Purpose                                                                                                                             |
| ------------------ | ------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `POST`             | `/api/v1/bookings/checkout-session/:tourId`             | Verified User     | Creates or idempotently recovers Stripe Checkout session (`GET` removed -> `404`)                                                   |
| `POST`             | `/api/v1/bookings/verify-session`                       | User/Admin        | Verifies Stripe session integrity & fulfills booking if valid (`409` on discrepancy)                                                |
| `POST`             | `/api/v1/bookings/:bookingId/reconcile`                 | Owner/Admin       | Reconciles pending or discrepancy-flagged bookings against Stripe                                                                   |
| `GET`              | `/api/v1/bookings/session-status/:sessionId`            | Owner/Admin       | **Strictly read-only** payment & Stripe session status check                                                                        |
| `GET`              | `/api/v1/bookings/my-bookings`, `/my-tours`             | User JWT          | Lists authenticated customer's bookings                                                                                             |
| `GET`              | `/api/v1/bookings/discrepancies`                        | Admin             | Lists `open` (or `all`/`resolved`/`ignored`) payment discrepancies                                                                  |
| `PATCH`            | `/api/v1/bookings/discrepancies/:discrepancyId/resolve` | Admin             | Marks a discrepancy `resolved` or `ignored`                                                                                         |
| `POST`             | `/api/v1/bookings/:id/refund`                           | Owner/Admin       | Initiates full Stripe refund (`refund_pending` -> `refunded` / `refund_failed`), restores capacity once, and enqueues receipt email |
| `POST`             | `/api/v1/bookings/:id/cancel`                           | Owner/Admin       | Cancels unpaid pending checkout or triggers Stripe full refund workflow for paid/failed-refund bookings                             |
| `GET/POST`         | `/api/v1/bookings`                                      | Admin, Lead-Guide | Operational list & protected admin booking creation (server pricing enforced)                                                       |
| `GET/PATCH/DELETE` | `/api/v1/bookings/:id`                                  | Admin, Lead-Guide | Inspects, updates non-financial metadata only (`400` on payment fields), or deletes unpaid bookings only                            |
| `POST`             | `/webhook-checkout`, `/api/v1/webhook-checkout`         | Stripe Signature  | Raw JSON webhook processor (`256kb` limit)                                                                                          |

---

## 5. Rate-Limiting Policies

Security-sensitive rolling-window rate limiters persist counters in MongoDB (`RateLimitBucket`, keyed by HMAC-SHA256 hashed identifiers) using atomic aggregation-pipeline updates:

- **Fail-Closed Outage Safety (`production`)**: When `NODE_ENV=production` and MongoDB is disconnected or rate-limit indexes are unready, persistent security rate limiters return **`503 Service Unavailable`** rather than silently falling back to process-local memory.
- **Trusted Proxy Defense (`TRUST_PROXY`)**: Express defaults `trust proxy` to `1` in production (single proxy hop on Render) and `false` otherwise unless explicitly configured — preventing `X-Forwarded-For` header spoofing.

| Operation / Scope                                           | Limit                  | Window       | Tracking Key     | Special Rules                                                                         |
| ----------------------------------------------------------- | ---------------------- | ------------ | ---------------- | ------------------------------------------------------------------------------------- |
| Global `/api` Traffic                                       | `600`                  | `15 minutes` | Client IP        | Skips Stripe webhook endpoints                                                        |
| Stripe Webhooks                                             | `60`                   | `1 minute`   | Client IP        | Counts invalid (`4xx`) requests only (`skipSuccessfulRequests` for `<400` or `>=500`) |
| Legacy `POST /signup`                                       | `5`                    | `1 hour`     | Client IP        | —                                                                                     |
| OTP Request / Resend (Email)                                | `5` (+ `60s` cooldown) | `1 hour`     | Email (HMAC)     | Atomic pre-dispatch reserve; released if mail provider errors                         |
| OTP Request / Resend (IP)                                   | `30`                   | `1 hour`     | Client IP (HMAC) | Atomic pre-dispatch reserve                                                           |
| OTP Verify Fail (Email)                                     | `10`                   | `1 hour`     | Email (HMAC)     | Max `5` wrong guesses per OTP; valid OTP releases reservation                         |
| OTP Verify Fail (IP)                                        | `30`                   | `1 hour`     | Client IP (HMAC) | Released on valid OTP                                                                 |
| Login Fail (Email + IP)                                     | `5`                    | `15 minutes` | Email\|IP (HMAC) | Reserved atomically **pre-bcrypt**; released on valid login/error                     |
| Login Fail (IP)                                             | `30`                   | `15 minutes` | Client IP (HMAC) | Reserved atomically **pre-bcrypt**; released on valid login/error                     |
| Login Distributed (Email)                                   | `15`                   | `15 minutes` | Email (HMAC)     | Rolling window across IPs; no permanent account lockout                               |
| Password Reset (Email)                                      | `3`                    | `1 hour`     | Email (HMAC)     | —                                                                                     |
| Password Reset (IP)                                         | `10`                   | `1 hour`     | Client IP (HMAC) | —                                                                                     |
| Checkout Creation (`POST /checkout-session/:tourId`)        | `5`                    | `10 minutes` | User ID (HMAC)   | Bypasses consumption on replay of existing `(user, idempotencyKey)` booking           |
| Payment Reconciliation (`POST /:bookingId/reconcile`)       | `10`                   | `1 minute`   | User ID (HMAC)   | Returns `429` + `Retry-After`                                                         |
| Payment Verification (`POST /verify-session`)               | `15`                   | `1 minute`   | User ID (HMAC)   | Returns `429` + `Retry-After`                                                         |
| Stripe Session Status (`GET /session-status/:sessionId`)    | `30`                   | `1 minute`   | User ID (HMAC)   | Debounced frontend polling safe                                                       |
| Refund / Cancel Request (`POST /:id/refund`, `/:id/cancel`) | `10`                   | `10 minutes` | User ID (HMAC)   | Atomic concurrency lock prevents duplicate Stripe refunds                             |
| Review Creation (`POST`)                                    | `5`                    | `1 hour`     | User ID (HMAC)   | Applied post-auth                                                                     |
| Review Updates (`PATCH`)                                    | `10`                   | `1 hour`     | User ID (HMAC)   | Applied post-auth                                                                     |
| Profile Image Upload (`PATCH /updateMe`)                    | `5`                    | `1 hour`     | User ID (HMAC)   | Only increments when `req.file` is present                                            |
| Tour Search & Filtering                                     | `60`                   | `1 minute`   | Client IP        | Applied with 300ms frontend price-slider debouncing                                   |

---

## 6. MongoDB Indexes & Atomic Operations

On startup, `server.js` invokes `ensureDatabaseIndexes()` (`init()` + `syncIndexes()` on `Booking` and `StripeEvent`) before binding HTTP:

| Collection                  | Key Indexes                                                                                                                                                                                                                                                                                                                             | Purpose                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `bookings`                  | `{ user: 1, idempotencyKey: 1 }` (`unique`, `partialFilterExpression: { idempotencyKey: { $type: 'string' } }`); `{ stripeCheckoutSessionId: 1 }` (`unique`, `sparse`); `{ stripePaymentIntentId: 1 }` (`sparse`); `{ stripeRefundId: 1 }` (`unique`, `sparse`); `{ user: 1, createdAt: -1 }`; `{ user: 1, tour: 1, paymentStatus: 1 }` | Prevents concurrent duplicate checkouts/refunds while enabling fast PaymentIntent webhook matching                                           |
| `stripeevents`              | `{ eventId: 1 }` (`unique`); `{ status: 1 }`; `{ leaseExpiresAt: 1 }`; `{ completedAt: 1 }` (`expireAfterSeconds: 2592000`, partial `status: 'completed'`)                                                                                                                                                                              | Guarantees idempotent event claims and lease-based crash recovery; TTL prunes completed records after 30 days while retaining failed records |
| `paymentdiscrepancies`      | `{ stripeCheckoutSessionId: 1, reason: 1 }` (`unique`, partial string filter); `{ booking: 1 }`; `{ user: 1 }`; `{ status: 1 }`                                                                                                                                                                                                         | Deduplicates identical mismatch reports per Stripe session for admin review                                                                  |
| `emaildeliveries`           | `{ dedupeKey: 1 }` (`unique`); `{ booking: 1 }`; `{ status: 1, nextRetryAt: 1 }`                                                                                                                                                                                                                                                        | Prevents duplicate booking confirmation emails and indexes outbox retry scans                                                                |
| `ratelimitbuckets`          | `{ keyHash: 1 }` (`unique`); `{ scope: 1 }`; `{ expiresAt: 1 }` (`expireAfterSeconds: 0`)                                                                                                                                                                                                                                               | Atomic single-document aggregation-pipeline sliding window updates & TTL cleanup                                                             |
| `pendingemailverifications` | `{ email: 1 }`; `{ expiresAt: 1 }`; `{ isUsed: 1 }`; `{ createdAt: 1 }` (`expireAfterSeconds: 3600`)                                                                                                                                                                                                                                    | Atomic OTP attempt locking and 1-hour TTL expiration                                                                                         |
| `reviews`                   | `{ tour: 1, user: 1 }` (`unique`)                                                                                                                                                                                                                                                                                                       | Enforces one review per user per tour                                                                                                        |
| `tours`                     | `{ name: 1 }` (`unique`); `{ slug: 1 }`; `{ price: 1, ratingsAverage: -1 }`; `{ startLocation: '2dsphere' }`                                                                                                                                                                                                                            | Catalog lookup, sorting, and geospatial filtering                                                                                            |
| `users`                     | `{ email: 1 }` (`unique`)                                                                                                                                                                                                                                                                                                               | Account lookup and uniqueness                                                                                                                |

---

## 7. Environment Variables & Deployment (Vercel + Render)

### Backend Environment Variables (`backend/config.env` / Render Dashboard)

Copy `backend/.env.example` to `backend/config.env` for local development (never commit real `.env` or `config.env` files).

- **Core / Network**: `NODE_ENV`, `PORT` (`3000`), `TRUST_PROXY` (`1` on Render, `false` locally), `FRONTEND_URL` (primary frontend origin, required in production), `CORS_ORIGINS` (optional comma-separated extra origins)
- **Database**: `DATABASE`, `DATABASE_PASSWORD`, `DATABASE_LOCAL`
- **Security Secrets (min 32 chars in production)**: `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_COOKIE_EXPIRES_IN`, `OTP_SECRET`, optional `RATE_LIMIT_SECRET`, optional `CSRF_SECRET`, optional `RATE_LIMIT_ALLOW_MEMORY_FALLBACK` (`false`)
- **Stripe**: `STRIPE_MODE` (`test` or `live`), `STRIPE_CURRENCY` (`inr`), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (must start with `whsec_`)
- **Email (`SendGrid` in production / `Mailtrap` dev option)**: `EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`, `SENDGRID_API_KEY`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD`
- **Cloudinary**: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

### Frontend Environment Variables (`frontend/.env` / Vercel Dashboard)

Copy `frontend/.env.example` to `frontend/.env`:

- `VITE_API_BASE_URL` — Backend API base URL (e.g. `http://localhost:3000` locally, `https://<service>.onrender.com` in production)
- `VITE_MAPBOX_TOKEN` — Mapbox public token for interactive tour maps

### Render (Backend) Deployment Checklist

1. Root Directory: `backend` (or run monorepo root scripts).
2. Build Command: `npm install && npm run build:emails`
3. Start Command: `npm start` (`node server.js`)
4. Configure all required production env vars (`NODE_ENV=production`, `TRUST_PROXY=1`, `FRONTEND_URL=https://<your-vercel-domain>`, strong 32+ char `JWT_SECRET`/`OTP_SECRET`, MongoDB `DATABASE`, Stripe live/test keys, SendGrid, Cloudinary).
5. Note on MongoDB index migration: `Booking.syncIndexes()` and `StripeEvent.syncIndexes()` run automatically on boot (`server.js`). For high-volume existing clusters, run index sync during a low-traffic deploy window if pre-existing duplicate `idempotencyKey` strings need cleanup first.

### Vercel (Frontend) Deployment Checklist

1. Root Directory: `frontend`
2. Build Command: `npm run build`
3. Output Directory: `dist`
4. Set `VITE_API_BASE_URL` to your Render backend URL and `VITE_MAPBOX_TOKEN`. `frontend/vercel.json` handles SPA rewrites and security headers.

### Stripe Dashboard Webhook Setup

Add a Webhook Endpoint pointing to `https://<your-render-domain>/webhook-checkout` (or `/api/v1/webhook-checkout`) and subscribe to all 8 required events:

1. `checkout.session.completed`
2. `checkout.session.async_payment_succeeded`
3. `checkout.session.async_payment_failed`
4. `checkout.session.expired`
5. `refund.created`
6. `refund.updated`
7. `charge.refund.updated`
8. `charge.refunded`

Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.

---

## 8. Local Development & Verification Commands

```bash
# Install dependencies (run in root, backend, and frontend)
npm install
npm --prefix backend install
npm --prefix frontend install

# Start backend dev server (port 3000) & frontend Vite dev server (port 5173)
npm --prefix backend run dev
npm --prefix frontend run dev

# Build email templates & frontend production bundle
npm run build

# Lint frontend (oxlint) and check formatting (Prettier)
npm run lint:frontend
npm run format:check
```

Note: Automated test suites are not bundled in the repository; verify changes with `npm run build`, `npm run lint:frontend`, `npm run format:check`, and `node --check` across backend modules, plus Stripe CLI (`stripe listen --forward-to localhost:3000/webhook-checkout`) for live webhook testing.
