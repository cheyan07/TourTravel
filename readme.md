# TourTravel — Modern Adventure Tour Booking Platform

![TourTravel](https://img.shields.io/badge/TourTravel-v2.0-245C43?style=for-the-badge)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.3-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Checkout%2023-635BFF?style=for-the-badge&logo=stripe&logoColor=white)
![Mapbox](https://img.shields.io/badge/Mapbox-GL-000000?style=for-the-badge&logo=mapbox&logoColor=white)

---

## Overview

**TourTravel** is a full-stack adventure-travel booking platform structured as an independently deployable **React + Vite + Tailwind CSS v4** frontend SPA (`frontend/`) and **Node.js + Express + MongoDB** REST API (`backend/`).

Key capabilities include mandatory two-step **Email OTP registration** via SendGrid and React Email, atomic **MongoDB rolling-window rate limiting**, single and **group tour bookings** with Single Point of Contact (SPOC) snapshots, **Stripe Hosted Checkout** (`INR`) with idempotent webhook fulfillment, booking-gated **verified reviews**, **Cloudinary** image pipelines, interactive **Mapbox GL JS** 3D trail routes, and full dark/light theme support.

---

## Architecture & Tech Stack

```
                       +----------------------------------------+
                       |   React 19 + Vite 8 + Tailwind CSS 4   |
                       |   (React Router v7, Axios Auth/CORS)   |
                       +-------------------+--------------------+
                                           |
                                           | HTTPS JSON / HttpOnly Cookie + Bearer JWT
                                           v
                       +----------------------------------------+
                       |      Express 5.3 REST API Backend      |
                       | (Helmet, Rolling Rate Limit, Sanitize) |
                       +--+-----------+-----------+-----------+--+
                          |           |           |           |
          +---------------+     +-----+     +-----+           +----------------+
          v                     v           v                                  v
+-------------------+  +-------------+  +-------------------+      +---------------------+
| MongoDB Atlas     |  | Stripe 23   |  | SendGrid / React  |      | Cloudinary + Sharp  |
| (Mongoose 9)      |  | (Checkout & |  | Email (or optional|      | (Buffer Validation  |
| Tours, Users,     |  |  Webhooks)  |  | Mailtrap Dev SMTP)|      |  & CDN Asset Store) |
| Bookings, Reviews,|  +-------------+  +-------------------+      +---------------------+
| OTPs, RateBuckets |
+-------------------+
```

### Frontend (`frontend/`)

- **Framework & Routing**: React 19 + React Router v7 (`BrowserRouter`, `ProtectedRoute`, automatic scroll reset via `ScrollToTop`)
- **Build & Tooling**: Vite 8.4, Tailwind CSS v4 (`@tailwindcss/vite`), Oxlint (`npm run lint`), Lucide React
- **HTTP Client (`src/services/api.js`)**: Axios `1.22` with `withCredentials: true`, automatic `Authorization: Bearer` header fallback, response interceptors, and retry metadata parsing (`rateLimitHelper.js`)
- **Maps**: Mapbox GL JS (`3.34`) rendering interactive daily trail waypoints and dynamic `day`/`night` Standard style synced to `ThemeContext`

### Backend (`backend/`)

- **Runtime & Framework**: Node.js `>=20.0.0`, Express `5.3.0`, ESM/CJS email bundle compiled via `esbuild`
- **Database**: MongoDB Atlas (local MongoDB fallback scoped strictly to non-production) via Mongoose `9.13.3` and MongoDB Node Driver `7.x`
- **Authentication & Verification**: Stateless JWT (`jsonwebtoken`) in `HttpOnly` secure cookies + JSON token fallback; CSPRNG 6-digit Email OTP verification (`PendingEmailVerification` + `OTP_SECRET` HMAC-SHA256)
- **Payments**: Stripe `23.3.0` Hosted Checkout Sessions (`INR`) + raw-body `/webhook-checkout` (and `/api/v1/webhook-checkout`) signature verification + `StripeEvent` deduplication + atomic booking transition guard
- **Media Storage**: Multer `2.5.0` memory storage + Sharp magic-byte validation + Cloudinary CDN uploads & cleanup
- **Email Pipeline**: `EMAIL_PROVIDER=sendgrid` (default API delivery in dev and prod) or optional `EMAIL_PROVIDER=mailtrap` (`nodemailer` SMTP), rendering compiled React Email TypeScript templates (`dist/emails/index.js`)
- **Hardening Middlewares**: `helmet`, `cors`, `express-mongo-sanitize`, custom XSS recursive sanitizer (`utils/xssSanitize.js`), `hpp`, `compression`, `express-rate-limit`, and atomic MongoDB `RateLimitBucket` rolling windows

---

## Implemented Features & Routes

### Frontend Pages (`frontend/src/pages/`)

- **Home (`/`)**: Editorial showcase featuring top-rated tours, live Mapbox route previews, and light/dark UI styling.
- **Expedition Catalog (`/tours`)**: Parametric filtering by difficulty, budget (`price[lte]`), sort order, URL query sync, and instant client-side `useMemo` search across loaded results.
- **Expedition Details (`/tour/:slug`)**: Interactive Mapbox trail waypoints, group booking selector (`1..maxGroupSize`), SPOC capture & multi-traveler roster form (`GroupBookingModal.jsx`), verified-booking review submission (`ReviewForm.jsx`), review edit/delete ownership & admin moderation controls (`ReviewCard.jsx`), and admin media management (`TourImageManager.jsx`).
- **Authentication (`/signup`, `/login`, `/forgot-password`, `/reset-password/:token`)**: Two-step OTP signup with 60s server-synced cooldown timer, unverified-login detection with OTP resend shortcut, and token-based password reset.
- **Personal Settings (`/me` — protected)**: Display name updates, verified-locked primary email display, Cloudinary avatar upload/reset, password change, and Admin/Lead-guide Tour Media Manager.
- **Traveler Dashboard (`/my-tours` — protected)**: Single and group booking cards (`#REF`), SPOC & traveler roster modal (`BookingManifestModal.jsx`), Stripe `session_id` return verification polling, and manual payment reconciliation.

### Key Backend API Endpoints

- **Health & Root**: `GET /`, `GET /api/v1/health` (returns HTTP `200` when MongoDB is connected or `503` when disconnected)
- **Users & Auth (`/api/v1/users`)**:
  - `POST /signup/request-otp`, `POST /signup/resend-otp`, `POST /signup/complete`, `POST /signup`
  - `POST /login`, `GET /logout`, `POST /forgotPassword`, `PATCH /resetPassword/:token`
  - Protected: `GET /me`, `PATCH /updateMe` (name/phone/avatar; blocks silent email swaps), `PATCH /updateMyPassword`, `DELETE /deleteMe`, `DELETE /photo` / `/deletePhoto`
  - Admin: CRUD on `/` and `/:id`
- **Tours (`/api/v1/tours`)**:
  - Public: `GET /`, `GET /slug/:slug`, `GET /:id`, `GET /top-5-cheap`, `GET /tour-stats`, `GET /tours-within/:distance/center/:latlng/unit/:unit`, `GET /distances/:latlng/unit/:unit`
  - Nested Reviews: `/:tourId/reviews`
  - Admin/Lead-guide: `POST /`, `PATCH /:id`, `DELETE /:id`, plus Cloudinary image management (`/:id/image-config`, `/:id/image-cover`, `/:id/images`, `/:id/image-urls`)
- **Reviews (`/api/v1/reviews` & `/api/v1/tours/:tourId/reviews`)**:
  - `GET /`, `GET /:id`
  - `POST /` (authenticated travelers with a verified paid booking for that exact tour)
  - `PATCH /:id`, `DELETE /:id` (strictly review owner or `admin` moderation; immutable `user`/`tour` fields)
- **Bookings & Stripe (`/api/v1/bookings` & webhooks)**:
  - `POST /webhook-checkout` & `POST /api/v1/webhook-checkout` (raw payload verified via `STRIPE_WEBHOOK_SECRET`)
  - Protected & Verified (`requireVerifiedEmail`): `POST|GET /checkout-session/:tourId`
  - Protected: `POST /verify-session`, `POST /:bookingId/reconcile`, `GET /session-status/:sessionId`, `GET /my-bookings`, `GET /my-tours`, plus Admin/Lead-guide booking CRUD

---

## Security & Rate-Limiting Policies

OTP, login failure, and password-reset protections use atomic MongoDB `RateLimitBucket` rolling-window operations (`services/rateLimit/rollingWindowService.js`) with HMAC-hashed email/IP identifiers so counters survive restarts and concurrent requests cannot bypass limits:

| Operation                                     | Limit | Window               | Scope              |
| --------------------------------------------- | ----- | -------------------- | ------------------ |
| Signup OTP request + resend (shared)          | 5     | 1 hour (rolling)     | Normalized Email   |
| Signup OTP resend cooldown                    | 1     | 60 seconds           | Normalized Email   |
| OTP delivery requests                         | 30    | 1 hour (rolling)     | Trusted Client IP  |
| OTP incorrect verification guesses            | 5     | OTP lifetime (10m)   | Pending OTP record |
| OTP incorrect guesses across codes            | 10    | 1 hour (rolling)     | Normalized Email   |
| OTP verification attempts                     | 30    | 1 hour (rolling)     | Trusted Client IP  |
| Login failures                                | 5     | 15 minutes (rolling) | Email + Trusted IP |
| Login failures                                | 30    | 15 minutes (rolling) | Trusted Client IP  |
| Password reset requests                       | 3     | 1 hour (rolling)     | Normalized Email   |
| Password reset requests                       | 10    | 1 hour (rolling)     | Trusted Client IP  |
| General `/api` traffic (`express-rate-limit`) | 600   | 15 minutes           | Trusted Client IP  |
| Invalid webhook flood guard (`4xx` only)      | 60    | 1 minute             | Trusted Client IP  |

---

## Repository Structure

```
tourtravel/
├── backend/                          # Independent Express + MongoDB REST API
│   ├── controllers/                  # auth, booking, error, handlerFactory, review, tour, user
│   ├── dev-data/data/                # import-dev-data.js + tours/reviews seed JSON
│   ├── dist/                         # Compiled CommonJS email bundle (`npm run build`)
│   ├── emails/                       # React Email TypeScript components, templates & previews
│   ├── middleware/                   # rateLimiters.js (global API, webhook abuse, signup)
│   ├── models/                       # Tour, User, Booking, Review, PendingEmailVerification, RateLimitBucket, StripeEvent
│   ├── public/img/users/             # Default avatar fallback asset served via express.static
│   ├── routes/                       # bookingRoutes, reviewRoutes, tourRoutes, userRoutes
│   ├── services/
│   │   ├── email/                    # email.config, email.renderer, email.service + sendgrid/mailtrap adapters
│   │   └── rateLimit/                # otpService, authRateLimitService, rollingWindowService
│   ├── utils/                        # apiFeatures, appError, catchAsync, cloudinary, email, rateLimitKey, stripe, xssSanitize
│   ├── .env.example                  # Backend env template
│   ├── .gitignore                    # Standalone backend gitignore
│   ├── Procfile                      # Process command (`web: node server.js`)
│   ├── app.js                        # Express app, security middleware, webhooks & routes
│   ├── package.json                  # Backend manifest & scripts
│   └── server.js                     # Startup env check, Atlas/dev DB connection, graceful shutdown
│
├── frontend/                         # Independent React 19 + Vite 8 + Tailwind v4 SPA
│   ├── public/                       # logo.jpg, _redirects, default user avatar
│   ├── src/
│   │   ├── components/               # admin, booking, layout, maps, navigation, reviews, tours, ui
│   │   ├── contexts/                 # AuthContext, ThemeContext
│   │   ├── pages/                    # Home, Tours, TourDetail, Login, Signup, Account, MyTours, Forgot/ResetPassword, NotFound
│   │   ├── services/api.js           # Centralized Axios client, auth headers & error handling
│   │   └── utils/                    # imageHelper.js, rateLimitHelper.js
│   ├── .env.example                  # Frontend public env template
│   ├── .gitignore                    # Standalone frontend gitignore
│   ├── .oxlintrc.json                # Oxlint configuration
│   ├── vercel.json                   # Vercel SPA routing rewrites
│   ├── vite.config.js                # Vite config & local `/api` dev proxy
│   └── package.json                  # Frontend manifest & scripts
│
├── .gitignore                        # Root workspace gitignore
├── .prettierignore                   # Prettier exclusion rules
├── .prettierrc                       # Repository formatting rules (`singleQuote`, `tabWidth: 2`, `lf`)
├── package.json                      # Workspace helper, lint & Prettier scripts
└── readme.md                         # Project documentation
```

---

## Setup & Local Execution

### Prerequisites

- **Node.js**: `v20.0.0` or higher (`npm >= 10.0.0`)
- **MongoDB**: MongoDB Atlas connection URI (or local MongoDB at `mongodb://127.0.0.1:27017/tourtravel`)

### 1. Install Dependencies

Install dependencies across the separated packages (and optionally root Prettier):

```bash
# Root Prettier tooling (optional, needed for `npm run format` / `format:check`)
npm install

# Backend & Frontend dependencies
npm run install:backend
npm run install:frontend
```

### 2. Configure Environment Variables

**Backend (`backend/config.env`)**: Copy `backend/.env.example` to `backend/config.env` and set your credentials (`DATABASE`, `DATABASE_PASSWORD`, `JWT_SECRET`, `OTP_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `EMAIL_PROVIDER`, `SENDGRID_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_*`):

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:5173
EMAIL_PROVIDER=sendgrid
STRIPE_MODE=test
STRIPE_CURRENCY=inr
```

**Frontend (`frontend/.env`)**: Copy `frontend/.env.example` to `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:3000
VITE_MAPBOX_TOKEN=your_mapbox_public_token_here
```

### 3. Build Emails & Run Development Servers

```bash
# Optional: compile React Email templates into backend/dist/emails/index.js
npm run build:backend

# Preview React Email templates locally
npm --prefix backend run email:dev

# Terminal 1 — Backend API (http://localhost:3000)
npm run dev:backend

# Terminal 2 — Frontend Vite Dev Server (http://localhost:5173)
npm run dev:frontend
```

---

## Code Quality & Workspace Scripts

### Workspace Scripts (Run from Repository Root)

| Script        | Command                 | Purpose                                                                                          |
| ------------- | ----------------------- | ------------------------------------------------------------------------------------------------ |
| Full build    | `npm run build`         | Compiles backend email bundle (`dist/emails/index.js`) & Vite frontend bundle (`frontend/dist/`) |
| Frontend lint | `npm run lint:frontend` | Runs `oxlint` across `frontend/src`                                                              |
| Format write  | `npm run format`        | Applies `.prettierrc` formatting across root, `backend/`, and `frontend/`                        |
| Format check  | `npm run format:check`  | Verifies Prettier compliance across tracked files                                                |

---

## Deploying Backend & Frontend Separately

Because `backend/` and `frontend/` are self-contained packages with dedicated lockfiles, deploy each directory to its own host:

### Backend (Render)

1. **Root Directory**: `backend`
2. **Build Command**: `npm ci && npm run build` (compiles React Email templates into `dist/emails/index.js`)
3. **Start Command**: `npm start` (`node server.js`)
4. **Health Check Path**: `/api/v1/health` (verifies Express + active MongoDB connection)
5. **Required Environment Variables**:
   - `NODE_ENV=production`
   - `TRUST_PROXY=1` (matches Render's single reverse-proxy hop for accurate IP rate limiting)
   - `FRONTEND_URL=https://your-frontend-app.vercel.app`
   - `CORS_ORIGINS=https://preview-your-app.vercel.app` _(optional comma-separated extra origins)_
   - `DATABASE`, `DATABASE_PASSWORD` _(if `<PASSWORD>` placeholder is present in URI)_
   - `JWT_SECRET` _(min 32 chars)_, `JWT_EXPIRES_IN`, `JWT_COOKIE_EXPIRES_IN`
   - `OTP_SECRET` _(min 32 chars)_, `RATE_LIMIT_SECRET` _(optional)_
   - `EMAIL_PROVIDER=sendgrid`, `SENDGRID_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`
   - `STRIPE_MODE=test`, `STRIPE_CURRENCY=inr`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
6. **Stripe Webhook**: Register `https://your-backend-service.onrender.com/webhook-checkout` for `checkout.session.completed`.

### Frontend (Vercel)

1. **Root Directory**: `frontend`
2. **Build Command**: `npm ci && npm run build`
3. **Output Directory**: `dist`
4. **SPA Routing**: Preconfigured via [`frontend/vercel.json`](frontend/vercel.json) (Vercel) and [`frontend/public/_redirects`](frontend/public/_redirects) (Netlify / Cloudflare Pages).
5. **Environment Variables**:
   - `VITE_API_BASE_URL=https://your-backend-service.onrender.com`
   - `VITE_MAPBOX_TOKEN=pk....`

> **Cross-Origin Auth Note (Vercel + Render):** Cross-site cookies use `HttpOnly`, `SameSite=None`, `Secure` over HTTPS. Because privacy-strict browsers (such as Safari) block third-party cookies by default, `frontend/src/services/api.js` also transmits the signed JWT via `Authorization: Bearer <token>`. For strict first-party `HttpOnly` cookie isolation without browser token storage, place both services under subdomains of a shared custom domain.

---

## Stripe Checkout & Webhook Flow

1. An authenticated user with `isVerified: true` chooses their traveler count (`1..maxGroupSize`), SPOC details, and traveler manifest on `/tour/:slug`.
2. React submits `POST /api/v1/bookings/checkout-session/:tourId` with an `idempotency-key` header.
3. The backend validates eligibility, calculates `pricePerPerson * numberOfTravelers` directly from MongoDB, creates a pending `Booking`, and returns the Stripe Hosted Checkout URL.
4. After payment, Stripe redirects to `${FRONTEND_URL}/my-tours?booking=success&session_id={CHECKOUT_SESSION_ID}` and delivers `checkout.session.completed` to `/webhook-checkout`.
5. Fulfillment verifies the Stripe signature, transitions the booking atomically (`paymentStatus: { $ne: 'paid' } -> 'paid'`), deduplicates via `StripeEvent`, and sends the React Email confirmation once to the SPOC.
