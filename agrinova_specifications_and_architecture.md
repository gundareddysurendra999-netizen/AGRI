# AgriNova Platform — System Specification & Architecture

> Aligned with the implemented codebase (`index.html` + `server/` + `tests/`).  
> Implemented features, simulated features, and future work are explicitly separated.

---

## 1. Executive Summary & Scope

AgriNova is a web-based agricultural resource-sharing prototype connecting **five user roles** across clustered rural villages:
1. **Farmers**: Search and book nearby machinery, hire agricultural workers, and order seeds/fertilizers/bio-pesticides.
2. **Equipment Owners**: List, edit, and manage machinery rentals and respond to booking requests (requires admin verification).
3. **Agricultural Workers**: Manage skill profiles, daily/hourly rates, availability dates, duty status, and work requests (requires admin verification).
4. **Agricultural Suppliers**: Manage product catalog, stock quantities, and order fulfillment (requires admin verification).
5. **Super Administrators**: Verify provider accounts, arbitrate disputes, inspect audit logs, and view SQLite tables.

---

## 2. Implemented Technology Stack & Architecture

AgriNova uses a **single-server monolithic architecture** (not microservices):

| Layer | Implemented Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | Single-file HTML5 + Tailwind CSS (CDN) + Vanilla JS (`index.html`) | Organized into modular sections inside one `index.html` file with EN/HI/TE i18n, dark/light mode, and Demo vs. Production mode UI separation. |
| **Backend** | Node.js + Express.js (`server/app.js`, `server/server.js`) | Modular services (`machineryService`, `bookingService`, `workerService`, `orderService`, `disputeService`, `auditService`) and auth middleware. |
| **Database** | SQLite via `sql.js` (`server/db/schema.sql`, `server/db/database.js`) | 13 normalized relational tables persisted to `server/data/agrinova.db` with foreign keys, indexes, and ACID transactions. |
| **Authentication** | `crypto.scryptSync` + HMAC-SHA256 JWT (`server/utils/auth.js`) | Timing-safe verification, mandatory `JWT_SECRET` (>= 32 chars) from environment, token expiration (`exp`), RBAC, and ownership checks. |
| **Location Matching** | Haversine formula (`server/utils/haversine.js`) | Computes **straight-line** great-circle distance ($R = 6371\text{ km}$) between village coordinates, with manual village selection and optional browser GPS fallback. |
| **Payments** | **Simulated** (`payment_transactions` with `mode = 'SIMULATED'`) | Records simulated payment/payout states (`SIMULATED_PENDING`, `SIMULATED_PAID`, `SIMULATED_RELEASED`, `SIMULATED_REFUNDED`) under a 0% platform fee model. No real payment gateway or live escrow is connected. |

---

## 3. Implemented Database Schema (13 Tables)

```mermaid
erDiagram
    VILLAGES ||--o{ USERS : "locates"
    VILLAGES ||--o{ MACHINERY : "stations"
    VILLAGES ||--o{ WORKERS : "locates"

    USERS ||--o{ MACHINERY : "owns"
    USERS ||--o| WORKERS : "profile"
    USERS ||--o{ PRODUCTS : "supplies"
    USERS ||--o{ BOOKINGS : "books_or_owns"
    USERS ||--o{ WORKER_HIRES : "hires_or_works"
    USERS ||--o{ ORDERS : "places"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ DISPUTES : "raises_or_resolves"

    MACHINERY ||--o{ BOOKINGS : "reserved_in"
    WORKERS ||--o{ WORKER_HIRES : "assigned_to"
    ORDERS ||--|{ ORDER_ITEMS : "contains"
    PRODUCTS ||--o{ ORDER_ITEMS : "referenced_in"
    BOOKINGS ||--o{ DISPUTES : "contested_in"
    WORKER_HIRES ||--o{ DISPUTES : "contested_in"
```

Tables in `server/db/schema.sql`:
- `villages`, `users`, `machinery`, `workers`, `products`
- `bookings` (stores both `farmer_id` and `owner_id`)
- `orders`, `order_items` (normalized line items with `supplier_id`, `quantity`, `unit_price`, `line_total`)
- `worker_hires` (stores `start_date`, `end_date`, `work_type`, `worker_confirmed`, `farmer_confirmed`)
- `payment_transactions` (`mode = 'SIMULATED'`)
- `disputes` (`target_type`, `booking_id` / `hire_id`, `raised_by_user_id`, `resolved_by_user_id`, `resolution`)
- `notifications` (recipient-scoped via `user_id`)
- `audit_logs` (`actor_user_id`, `actor`, `action`, `target_type`, `target_id`, redacted `before_state` / `after_state`)

---

## 4. Booking & Hire State Machines

### Machinery Booking Lifecycle
```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Farmer books (overlap checked in transaction)
    REQUESTED --> CONFIRMED: Owner or Admin accepts
    REQUESTED --> DECLINED: Owner or Admin declines
    REQUESTED --> CANCELLED: Farmer or Admin cancels
    CONFIRMED --> PAYMENT_CONFIRMED: Farmer records simulated payment
    CONFIRMED --> IN_TRANSIT: Owner or Admin dispatches
    CONFIRMED --> CANCELLED: Farmer, Owner or Admin cancels
    PAYMENT_CONFIRMED --> IN_TRANSIT: Owner or Admin dispatches
    PAYMENT_CONFIRMED --> CANCELLED: Farmer or Admin cancels (simulated refund)
    IN_TRANSIT --> WORKING: Owner or Admin starts work
    IN_TRANSIT --> COMPLETED: Farmer or Admin completes
    WORKING --> COMPLETED: Farmer or Admin completes (simulated release)
```

### Worker Hire Lifecycle
`REQUESTED` -> `ACCEPTED` / `DECLINED` / `CANCELLED` -> `IN_PROGRESS` -> `WORKER_COMPLETED` (worker confirms) -> `COMPLETED` (farmer confirms, increments `completed_jobs`).

### Order Lifecycle
`PLACED` -> `PACKED` -> `DISPATCHED` -> `DELIVERED` (or `CANCELLED` from `PLACED`/`PACKED`, restoring product stock transactionally).

---

## 5. Implemented vs. Simulated vs. Future Work

- **Implemented & Verified**:
  - Environment-enforced JWT authentication with expiration, RBAC, and resource ownership enforcement.
  - Transactional double-booking and double-hiring prevention in SQLite.
  - Atomic order placement with `order_items`, stock deduction, rollback on insufficient stock, and stock restoration on cancellation.
  - User-scoped notifications, dispute creation/arbitration with actor tracking, and redacted audit logs.
  - Straight-line Haversine distance filtering with manual village fallback and EN/HI/TE localization.
- **Simulated**:
  - Payment authorization, escrow hold/release/refund states (`SIMULATED_*`), and 0% platform fee payout ledgers.
  - Static weather advisory ribbon in the frontend dashboard.
- **Future Work (Not Yet Implemented)**:
  - Live UPI/payment gateway integration with signed webhook callbacks and real escrow settlement.
  - Road-network travel distance routing (replacing straight-line Haversine estimates).
  - Live IoT machinery telematics, real-time GPS tracking, and AI demand forecasting.
