# 🌱 AgriNova — Smart Agricultural Resource Sharing Platform

> **Capstone Project System Specification & Implementation**  
> Connecting Farmers, Equipment Owners, Agricultural Workers, Suppliers, and Administrators across rural village clusters.

---

## 🌟 Key Modules & Implemented Features

### 1. Multi-Role Portals (Role-Based Access Control)
- **🌾 Farmer**:
  - Discover tractors, harvesters, and tillers within a configurable 5–50 km **straight-line (Haversine)** search radius, with manual village selection and optional browser GPS fallback.
  - Submit date-range machinery rental requests with server-side overlap checking, simulated payment confirmation, cancellation, and dispute filing.
  - Hire agricultural workers by skill for date ranges with mutual completion confirmation.
  - Order seeds, fertilizers, and bio-pesticides with atomic stock validation, normalized `order_items`, and order status tracking.
- **🚜 Equipment Owner**:
  - Publish, edit, and delete their own machinery listings (approved owners only), including machine type, rate unit (`day` / `hour`), operating condition, and availability dates.
  - Accept, decline, dispatch (`IN_TRANSIT`), and mark active work (`WORKING`) on bookings for their own equipment.
- **🧑‍🌾 Agricultural Worker**:
  - Update skills, work type, daily/hourly rates, availability dates, and duty status (`Available for Hire` vs. `Off-Duty`) on their own profile.
  - Accept, decline, start (`IN_PROGRESS`), and mark work done (`WORKER_COMPLETED`) on their own hire requests.
- **🏪 Agricultural Supplier**:
  - Publish, edit, and delete their own store products with stock and status (`ACTIVE`, `INACTIVE`, `OUT_OF_STOCK`).
  - Fulfill orders (`PLACED` -> `PACKED` -> `DISPATCHED` -> `DELIVERED` or `CANCELLED` with stock restoration).
- **🛡️ Super Admin**:
  - Approve, reject, or suspend provider verification status.
  - Arbitrate and resolve open disputes with recorded resolution reasons and actor audit trails.
  - Inspect platform analytics, redacted audit logs, and all **13 SQLite tables** via the protected Admin Database Tables Viewer.

---

## 🛠️ Actual Technology Stack & Architecture
AgriNova is implemented as a **monolithic single-backend web application** (not separate microservices):
- **Frontend**: Single-file HTML5 + Tailwind CSS (CDN) + embedded JavaScript in `index.html` with English, Hindi, and Telugu (`en`, `hi`, `te`) localization, light/dark mode, and explicit separation between **Production Mode** and **Demo Mode**.
- **Backend**: Node.js + Express.js REST API (`server/server.js`, `server/app.js`, `server/config.js`, `server/middleware/`, `server/services/`).
- **Database**: SQLite via `sql.js` (`server/db/schema.sql`, `server/db/database.js`), persisted to `server/data/agrinova.db` with 13 normalized tables (`villages`, `users`, `machinery`, `workers`, `products`, `bookings`, `orders`, `order_items`, `worker_hires`, `payment_transactions`, `disputes`, `notifications`, `audit_logs`).
- **Security**: `scrypt` per-user salted password hashing, timing-safe HMAC-SHA256 JWT tokens with expiration (`exp`), mandatory `JWT_SECRET` (>= 32 chars) from environment configuration, strict role-based and ownership checks, and user-scoped notifications.
- **Simulated Features**: Payments and escrow states (`SIMULATED_PENDING`, `SIMULATED_PAID`, `SIMULATED_RELEASED`, `SIMULATED_REFUNDED`) are simulated in software (`payment_transactions.mode = 'SIMULATED'`). No live payment gateway, real money escrow, IoT telematics, or road-routing engine is integrated.

---

## 🚀 Setup & Running Locally

### 1. Install Backend Dependencies
```bash
cd server
npm install
```

### 2. Configure Environment Variables
Copy `server/.env.example` to `server/.env` and set a strong `JWT_SECRET` (at least 32 characters):
```env
PORT=5000
APP_MODE=demo
JWT_SECRET=replace_with_your_own_32_plus_char_random_secret
JWT_EXPIRES_IN_SECONDS=43200
DEMO_USER_PASSWORD=AgriNova#2026
```
> **Note:** `server.js` intentionally fails safely on startup if `JWT_SECRET` is missing, shorter than 32 characters, or set to an insecure placeholder.  
> Set `APP_MODE=production` to disable demo quick-fill login buttons and the header role switcher.

### 3. Initialize the SQLite Database
- **Seeded Demo Database** (11 demo users, 7 machinery, 4 workers, 5 products, sample bookings/orders):
  ```bash
  npm run db:reset
  ```
- **Clean Database** (schema + 4 reference villages only, 0 user/transaction rows):
  ```bash
  npm run db:clean
  ```

### 4. Start the Server
```bash
npm start
```
Open `http://localhost:5000` in your browser.

---

## 🧪 Automated Test Suite (`tests/`)
All tests run directly against production backend modules, real Express HTTP endpoints, clean/seeded SQLite databases, and `index.html`:

```bash
cd server
npm test
```

Individual test commands:
- `npm run test:geo` — Haversine straight-line distance & transit estimation (`tests/haversine.test.js`)
- `npm run test:commission` — Production booking financial calculations (`tests/commission.test.js`)
- `npm run test:db` — Clean vs. seeded 13-table schema, foreign keys, and overlap query (`tests/database.test.js`)
- `npm run test:booking` — Production booking service lifecycle & conflict prevention (`tests/booking.test.js`)
- `npm run test:auth` — `JWT_SECRET` validation, 401/403 checks, token expiry, registration & login hardening (`tests/api.auth.test.js`)
- `npm run test:marketplace` — Ownership isolation, simultaneous `Promise.all` booking/hire overlap races, stock rollback on failure, disputes & user-scoped notifications (`tests/api.marketplace.test.js`)
- `npm run test:e2e` — Full end-to-end flows for verification, machinery booking, worker hiring, and supplier orders (`tests/api.e2e.test.js`)
- `npm run test:frontend` — `index.html` JS syntax, demo/simulated labels, offline-fallback gating, and EN/HI/TE i18n key parity (`tests/frontend.test.js`)

---

## 📄 Additional Project Files
- System Specification & Architecture: `agrinova_specifications_and_architecture.md`
- Project Diary: `Project_Diary_AgriNova.md` / `Project_Diary_AgriNova.html`
- Execution Plan: `AgriNova_Project_Execution_and_Implementation_Plan.html`
"# AGRI" 
"# AGRI" 
