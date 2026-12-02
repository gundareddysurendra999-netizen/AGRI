# AgriNova Platform — Comprehensive System Specification & Architecture
*Based on the Official AgriNova Capstone System Specification Document*

---

## 1. Executive Summary & Vision

### 1.1 Problem Statement
Modern smallholder and medium-scale farming in rural communities suffers from four foundational bottlenecks:
1. **Equipment Scarcity & High Capital Costs**: Heavy farming machinery (tractors, harvesters, laser levelers, rotavators) requires prohibitive capital investments that individual small farmers cannot afford, leading to reliance on localized monopolies.
2. **Seasonal Labor Shortages**: During peak sowing and harvesting windows, acute agricultural worker shortages lead to crop damage and yield reduction, with no centralized mechanism to locate available farm laborers across nearby clusters.
3. **Low Resource Utilization**: Privately owned machinery lies idle for 60–75% of the year outside the owner's immediate harvest schedule, representing unmonetized idle capital.
4. **Information Asymmetry & Geographic Fragmentation**: Farmers lack transparent price discovery, verified operator credibility, and cross-village visibility.

### 1.2 AgriNova Proposed Solution
AgriNova is a multi-sided digital agricultural resource-sharing platform and marketplace connecting:
- **Farmers (Buyers)** in need of on-demand equipment, seasonal labor, and agricultural inputs.
- **Equipment Owners** seeking to monetize idle machinery through secure rentals.
- **Agricultural Workers** seeking steady, fair-wage farm employment with transparent daily/hourly rates.
- **Agricultural Suppliers** providing certified seeds and fertilizers with direct delivery.
- **Super Administrators** ensuring dispute resolution, identity verification, quality control, and platform health.

### 1.3 Village-to-Village Resource Sharing Concept
Traditional farm service discovery is confined to a farmer’s immediate settlement. AgriNova introduces a **Cross-Village Resource Sharing Engine**:
- Geographically clustered villages form an interconnected sharing network (e.g., Village A $\leftrightarrow$ Village B $\leftrightarrow$ Village C).
- When equipment or labor is fully booked locally in Village A, the platform automatically queries adjacent clustered villages within a configurable 1–50 km radius, ranking results by proximity, availability, and user rating.

### 1.4 Expected Benefits
- **Lower Operating Costs**: Up to 40% reduction in equipment rental costs through competitive open pricing.
- **Faster Access**: Real-time discovery cuts search time during critical harvest windows from days to minutes.
- **Maximized Utilization**: Machinery owners achieve 3x–4x higher annual asset utilization and rental ROI.
- **Enhanced Rural Connectivity**: Transparent worker hiring with mutual ratings empowers agricultural laborers with dignified, predictable wages.

---

## 2. Technology Stack & System Architecture

| Layer | Recommended Technology | Purpose & Scope |
| :--- | :--- | :--- |
| **Frontend** | React.js / Next.js | High-performance Single Page Application with dynamic client-side routing |
| **UI & Styling** | Tailwind CSS + Glassmorphism | Clean modern SaaS design, responsive cards, glassmorphic translucent panels |
| **Backend** | Node.js + Express.js | Modular REST API service handling business logic, validation, and calculations |
| **Database** | PostgreSQL / MongoDB | Relational/Document database storing users, assets, bookings, transactions, and audit logs |
| **Authentication** | JWT + bcrypt + RBAC | Role-based token authentication (Farmer, Owner, Worker, Admin) with password hashing |
| **Maps & Location** | OpenStreetMap / Google Maps API | Village geocoding, radius calculations, and interactive distance badges |
| **Real-time Engine** | Socket.IO / WebSockets | Live booking alerts, status updates, and dispatch notifications |
| **Image Storage** | Cloudinary / Object Storage | High-res machinery photos, identity verification docs, and seed catalog assets |
| **Payments** | Razorpay / UPI-Enabled Gateway | UPI / card / netbanking simulation with escrow hold and automated commission deduction |
| **Localization** | i18next / React-i18next | Seamless runtime language switching: English (Default), Hindi (हिंदी), Telugu (తెలుగు) |
| **Deployment** | Vercel (Frontend) + Render/AWS (Backend) | Cloud hosting with automated CI/CD pipelines |
| **Version Control** | Git + GitHub | Branch-based collaboration and version tracking |

---

## 3. User Roles & Portals

### 3.1 Farmer / Buyer Portal
- **Discovery**: Search machinery, certified workers, and seeds/fertilizers with multi-criteria filters (village, distance radius 1–50 km, price, rating).
- **Booking & Hiring**: Book equipment with operator options; hire agricultural labor for specific tasks (sowing, spraying, harvesting).
- **Store Purchasing**: Browse seed varieties and fertilizers, configure bag/quintal quantities, manage cart, and enter delivery coordinates.
- **Order Tracking**: End-to-end status visibility (`Requested` $\rightarrow$ `Confirmed` $\rightarrow$ `In Transit/Working` $\rightarrow$ `Completed` $\rightarrow$ `Rated`).
- **Payments & Feedback**: Execute online/UPI payments, view invoice breakdowns, cancel bookings according to policy, and submit mutual 5-star reviews.

### 3.2 Equipment Owner Portal
- **Machinery Listing**: Register tractors, harvesters, tillers, and sprayers with specifications (HP, fuel type, implement support), daily rental rate, photos, and location.
- **Availability Calendar**: Interactive calendar to block maintenance dates or mark equipment as `Available` / `Busy`.
- **Request Management**: Accept, decline, or request rescheduling for incoming farmer rental inquiries.
- **Earnings & Metrics**: Real-time payout ledger displaying completed rentals, pending disbursements, and customer ratings.

### 3.3 Agricultural Worker Portal
- **Skill Profile**: Profile creation highlighting specializations (sowing, pesticide spraying, combine operation, manual harvesting) and years of experience.
- **Rate Configuration**: Set hourly or daily wage rates with minimum engagement terms.
- **Job Dispatch**: Accept or decline farm work requests based on location and date.
- **Work History & Earnings**: Track verified completed work days, received ratings, and cumulative wages.

### 3.4 Super Admin Portal
- **Master Platform Control**: Monitor system-wide users, listings, products, and active bookings.
- **Identity & Asset Verification**: Verify worker identity credentials and machinery documentation before marketplace listing.
- **Dispute Resolution**: Arbitrate complaints, mediate cancellations, and resolve stuck or contested bookings.
- **Financial Analytics**: Real-time monitoring of total platform gross merchandise volume (GMV), 10% platform commission retained, and provider payouts.
- **Audit Logging**: Immutable audit trail of administrative actions, user logins, and transaction status modifications.

---

## 4. Functional Modules

1. **Machinery Marketplace**: Dynamic search, category filtering (Tractor, Harvester, Sprayer, Tiller), operator inclusion toggle, specifications sheet, and booking modal.
2. **Labour Marketplace**: Worker directory filtered by skill set, daily rate, village proximity, and verified badges.
3. **Seeds & Fertilizer Store**: E-commerce catalog with stock tracking, packaging units (kg, bag, quintal), shopping cart, and delivery tracking.
4. **Booking Management Engine**: State-driven booking lifecycle enforcing non-conflicting schedules and confirmation workflows.
5. **Payment & Commission Engine**: Automated 10% platform fee calculation, payment confirmation, transaction receipts, and provider payout scheduling.
6. **Notification System**: Toast alerts, notification bell, and real-time push events for booking states, dispatch, payment, and reviews.
7. **Ratings & Reviews System**: Post-completion two-way 5-star scoring and written feedback stored in the permanent trust ledger.
8. **Support & Disputes Module**: Ticketing system for booking cancellations, non-arrival of machinery/workers, or payment discrepancies.
9. **Verification Engine**: Admin verification gate granting verified checkmarks to trustworthy owners and workers.

---

## 5. Database Architecture & ER Diagram

```mermaid
erDiagram
    USERS ||--o{ MACHINERY : "owns"
    USERS ||--o{ WORKER_PROFILES : "registers as"
    USERS ||--o{ BOOKINGS : "places"
    USERS ||--o{ HIRE_REQUESTS : "initiates"
    USERS ||--o{ ORDERS : "orders"
    USERS ||--o{ REVIEWS : "authors"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ DISPUTES : "submits"
    USERS ||--o{ AUDIT_LOGS : "triggers"

    VILLAGES ||--o{ USERS : "locates"
    VILLAGES ||--o{ MACHINERY : "stations"

    MACHINERY ||--o{ BOOKINGS : "reserved in"
    WORKER_PROFILES ||--o{ HIRE_REQUESTS : "assigned to"

    PRODUCTS ||--o{ ORDER_ITEMS : "contains"
    ORDERS ||--|{ ORDER_ITEMS : "includes"

    BOOKINGS ||--|| PAYMENTS : "generates"
    HIRE_REQUESTS ||--|| PAYMENTS : "generates"
    ORDERS ||--|| PAYMENTS : "settles"

    BOOKINGS ||--o{ REVIEWS : "evaluated in"
    HIRE_REQUESTS ||--o{ REVIEWS : "evaluated in"

    BOOKINGS ||--o{ DISPUTES : "contested in"
    HIRE_REQUESTS ||--o{ DISPUTES : "contested in"

    USERS {
        uuid id PK
        string full_name
        string email
        string phone
        string password_hash
        string role "farmer | owner | worker | admin"
        uuid village_id FK
        boolean is_verified
        timestamp created_at
    }

    VILLAGES {
        uuid id PK
        string name
        string district
        string state
        decimal latitude
        decimal longitude
    }

    MACHINERY {
        uuid id PK
        uuid owner_id FK
        string name
        string category "tractor | harvester | sprayer | tiller"
        decimal price_per_day
        boolean includes_operator
        json specifications
        string image_url
        uuid village_id FK
        boolean is_active
        boolean is_verified
    }

    WORKER_PROFILES {
        uuid id PK
        uuid user_id FK
        string skills "array of skills"
        int experience_years
        decimal daily_rate
        decimal hourly_rate
        boolean is_available
        decimal average_rating
        int completed_jobs
    }

    BOOKINGS {
        uuid id PK
        uuid farmer_id FK
        uuid machinery_id FK
        date start_date
        date end_date
        int total_days
        decimal total_price
        decimal platform_commission "10%"
        decimal owner_payout "90%"
        string status "requested | confirmed | in_transit | completed | rated | cancelled"
        text delivery_address
    }

    HIRE_REQUESTS {
        uuid id PK
        uuid farmer_id FK
        uuid worker_id FK
        date start_date
        int duration_days
        decimal total_price
        decimal platform_commission "10%"
        decimal worker_payout "90%"
        string status "requested | confirmed | working | completed | rated | declined"
        text job_description
    }

    PRODUCTS {
        uuid id PK
        string name
        string category "seed | fertilizer | pesticide"
        decimal price_per_unit
        string unit "kg | bag | quintal"
        int stock_quantity
        string image_url
        json details
    }

    ORDERS {
        uuid id PK
        uuid farmer_id FK
        decimal total_amount
        string status "pending | confirmed | shipped | delivered | cancelled"
        text delivery_address
        timestamp created_at
    }

    PAYMENTS {
        uuid id PK
        string reference_type "booking | hire | order"
        uuid reference_id
        decimal gross_amount
        decimal platform_fee "10%"
        decimal net_payout "90%"
        string gateway_txn_id
        string payment_method "UPI | Card | NetBanking | CashOnDelivery"
        string payment_status "pending | held_in_escrow | released | refunded"
    }

    REVIEWS {
        uuid id PK
        uuid booking_id FK
        uuid author_id FK
        uuid target_id FK
        int rating "1-5"
        text comment
        timestamp created_at
    }

    DISPUTES {
        uuid id PK
        uuid booking_id FK
        uuid complainant_id FK
        string reason
        string status "open | under_investigation | resolved | dismissed"
        text resolution_notes
    }

    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK
        string action
        string entity_type
        uuid entity_id
        json changes
        timestamp created_at
    }
```

---

## 6. Geolocation & Village-to-Village Algorithm

### 6.1 Geodesic Coordinates & Clustering
Each village entity is stored with precise GPS latitude ($\phi$) and longitude ($\lambda$) coordinates. Clusters represent logical agricultural administrative blocks.

### 6.2 Haversine Distance Formula
For any user at $(\phi_1, \lambda_1)$ and resource located at $(\phi_2, \lambda_2)$, distance $d$ in kilometers is computed as:
$$a = \sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)$$
$$c = 2 \cdot \text{atan2}\left(\sqrt{a}, \sqrt{1-a}\right)$$
$$d = R \cdot c \quad \text{where } R = 6371 \text{ km (Earth's mean radius)}$$

### 6.3 Proximity Filtering & Fallback Engine
1. **Local Search First**: The engine first scans for eligible resources stationed directly in the user's home village.
2. **Radius Expansion (1–50 km)**: If count $< \text{threshold}$, the search radius expands dynamically according to the user's slider (e.g., 5 km, 15 km, 30 km, 50 km).
3. **Dispatch Time Estimation**: Transit time is estimated assuming typical rural tractor transit speeds ($20\text{ km/h}$) or worker transit ($25\text{ km/h}$ via motorbike/bus):
   $$\text{Estimated Transit Time (hrs)} = \frac{d}{20} + 0.25 \text{ (prep buffer)}$$
4. **Distance-Aware Ranking**: Results are ranked using a multi-factor score:
   $$\text{Score} = w_1 \cdot \left(\frac{1}{1 + d}\right) + w_2 \cdot \text{Rating} + w_3 \cdot \text{PriceCompetitiveness}$$

---

## 7. Booking & Availability Logic

### 7.1 Booking State Machine
```mermaid
stateDiagram-v2
    [*] --> Requested: Farmer Submits Request
    Requested --> Confirmed: Owner/Worker Accepts
    Requested --> Declined: Owner/Worker Rejects
    Requested --> Cancelled: Farmer Cancels (No penalty)
    
    Confirmed --> InTransitOrWorking: Scheduled Date Arrives / Dispatched
    Confirmed --> Cancelled: Cancellation Policy Applies
    
    InTransitOrWorking --> Completed: Work Confirmed Complete
    Completed --> Rated: Two-Way Review Submitted
    Rated --> [*]
    
    Declined --> [*]
    Cancelled --> [*]
```

### 7.2 Double-Booking Prevention Logic
Server-side transaction locks ensure no overlapping reservations:
```sql
SELECT COUNT(*) FROM bookings
WHERE machinery_id = :target_machinery_id
  AND status IN ('confirmed', 'in_transit')
  AND (start_date <= :requested_end_date AND end_date >= :requested_start_date);
```
If count $> 0$, the server rejects the request with HTTP 409 Conflict.

---

## 8. Authentication & Security Architecture

1. **Password Hashing**: Industry-standard `bcrypt` with salt rounds = 10.
2. **JWT Tokens**: Signed with HMAC SHA-256 containing `userId`, `role`, and `villageId` with a 24-hour expiration window.
3. **Role-Based Access Control (RBAC)**:
   - `farmer`: Create bookings, create orders, view personal transactions.
   - `owner`: Manage machinery, update availability, accept/decline rentals.
   - `worker`: Update skills/rates, accept/decline labor jobs.
   - `admin`: System-wide audit log access, dispute arbitration, catalog approval, financial reconciliation.
4. **Input Sanitization & Validation**: Server-side request body validation (Zod / Joi) and rate limiting (100 req/min per IP) to prevent brute-force attacks.

---

## 9. Payment & 10% Platform Commission Financial Flow

### 9.1 Financial Breakdown Architecture
For every rental, hire, or service transaction:
$$\text{Gross Paid by Farmer} = \text{Base Rental Rate} \times \text{Duration}$$
$$\text{Platform Commission (10\%)} = \text{Gross Amount} \times 0.10$$
$$\text{Provider Payout (90\%)} = \text{Gross Amount} \times 0.90$$

#### Step-by-Step Example:
1. **Farmer Books Harvester for 2 Days @ ₹2,500/day**:
   - Total Gross Amount = **₹5,000**.
2. **Payment Escrow**:
   - Farmer completes simulated UPI/Card payment of **₹5,000**.
   - Funds are logged with transaction ID (e.g., `TXN_AGRI_88921`) and placed in platform escrow status `held_in_escrow`.
3. **Platform Commission Deduction**:
   - AgriNova platform logs retained commission of **₹500 (10%)**.
4. **Disbursement to Provider**:
   - Upon mutual task completion confirmation, **₹4,500 (90%)** is released to the machinery owner’s payout ledger.
5. **Invoice Generation**:
   - Digital GST-compliant invoice is generated for the farmer with line items for rental service and platform facilitation fee.

---

## 10. Notification & Event System

The notification module listens for internal domain events and broadcasts instant visual toasts and persistent notifications:
1. `BOOKING_REQUESTED`: Sent to Owner/Worker when a new reservation is placed.
2. `BOOKING_ACCEPTED_DECLINED`: Sent to Farmer with action outcome.
3. `DISPATCH_ACTIVE`: Alerts Farmer when machinery is en route.
4. `PAYMENT_CONFIRMED`: Dispatched on successful transaction settlement.
5. `ORDER_SHIPPED_DELIVERED`: Seed/fertilizer parcel status updates.
6. `DISPUTE_FILED_RESOLVED`: Informs parties of arbitration updates.
7. `REVIEW_RECEIVED`: Alerts provider of new 5-star feedback and comment.

---

## 11. Multi-Language Localization System (i18n)

### Supported Languages
1. **English (en)** — Default international interface.
2. **Hindi (हिंदी - hi)** — Comprehensive terminology for North & Central Indian farming belts.
3. **Telugu (తెలుగు - te)** — Tailored agricultural terminology for Southern agricultural zones.

### Core Translation Dictionary Matrix
| Key | English (en) | Hindi (hi) | Telugu (te) |
| :--- | :--- | :--- | :--- |
| `nav.machinery` | Machinery Rental | मशीनरी किराया | యంత్రాల అద్దె |
| `nav.workers` | Hire Workers | कृषि श्रमिक खोजें | కూలీల ఎంపిక |
| `nav.store` | Seeds & Supplies | बीज व खाद स्टोर | విత్తనాలు & ఎరువులు |
| `nav.admin` | Admin Dashboard | एडमिन डैशबोर्ड | అడ్మిన్ డ్యాష్‌బోర్డ్ |
| `status.requested` | Requested | अनुरोधित | అభ్యర్థించబడింది |
| `status.confirmed` | Confirmed | स्वीकृत | ధృవీకరించబడింది |
| `status.completed` | Completed | पूर्ण हुआ | పూర్తయింది |
| `filter.radius` | Search Radius | खोज त्रिज्या | శోధన పరిధి |
| `payment.commission` | Platform Fee (10%) | प्लेटफॉर्म शुल्क (10%) | ప్లాట్‌ఫారమ్ రుసుము (10%) |

---

## 12. UI/UX Design System

- **Color Palette**:
  - Primary Brand: Emerald Green (`#10b981` / `#059669`) symbolizing growth and agricultural abundance.
  - Secondary Accents: Forest Slate (`#064e3b`), Muted Leaf (`#d1fae5`), Amber Warning (`#f59e0b`).
  - Base Surfaces: Dark Obsidian (`#0b1713`) for high-contrast dark accents and Crisp Pure White (`#ffffff`) for cards.
- **Glassmorphism Spec**: Translucent frosted panels (`background: rgba(255,255,255,0.85); backdrop-filter: blur(16px); border: 1px solid rgba(255,255,255,0.2)`).
- **Navigation Ergonomics**:
  - Desktop: Collapsible persistent sidebar with role badge and quick-switch pills.
  - Mobile: Bottom floating navigation bar tailored for single-handed thumb operation in field conditions.
- **Status Indicators**: Pulsing green dots for `Available Now`, amber clock for `Pending Confirmation`, and blue checkmark for `Verified Provider`.

---

## 13. Admin Analytics & Monitoring Specifications

The Super Admin Dashboard monitors platform metrics across 8 core dimensions:
1. **Total Gross Merchandise Volume (GMV)**: Cumulative financial throughput across rentals, labor, and supplies.
2. **Platform Commission Revenue**: Accumulated 10% platform revenue.
3. **Active Booking Count**: Real-time counter of rentals and labor jobs currently in progress.
4. **Pending Approvals Queue**: Machinery listings and worker registrations awaiting identity verification.
5. **Monthly Revenue Trajectory**: Month-over-month comparison bar chart of platform earnings.
6. **Asset Demand Leaderboard**: Ranked list of most rented machinery types (Tractors vs. Harvesters).
7. **Geographic Hotspots**: Heatmap / list of most active participating villages.
8. **Cancellation & Dispute Metrics**: Percentage of bookings fulfilled smoothly versus cancelled or disputed.

---

## 14. REST API Documentation

### Base URL: `/api/v1`

#### Auth Endpoints
- `POST /auth/register` — Register user with role (`farmer`, `owner`, `worker`).
- `POST /auth/login` — Returns JWT token, user profile, and role.
- `GET /auth/me` — Returns current authenticated user session.

#### Machinery Endpoints
- `GET /machinery` — List equipment with query params (`category`, `villageId`, `maxDistance`, `minPrice`, `maxPrice`).
- `POST /machinery` — Register new machinery listing (Owner/Admin only).
- `GET /machinery/:id` — Detailed view with specifications and owner contact.
- `PUT /machinery/:id` — Update pricing, availability, or specifications.
- `DELETE /machinery/:id` — Remove machinery listing.

#### Labour Endpoints
- `GET /workers` — Discover workers filtered by skill, village, and availability.
- `POST /workers/profile` — Create or update worker skill profile and rates.

#### Supplies Endpoints
- `GET /products` — Retrieve seed and fertilizer catalog with live stock counts.
- `POST /orders` — Submit product purchase order with delivery address.

#### Booking & Hire Endpoints
- `POST /bookings` — Create machinery rental request with conflict checks.
- `PUT /bookings/:id/status` — Transition booking state (`confirmed`, `in_transit`, `completed`, `cancelled`).
- `POST /hires` — Submit labor hire request.
- `PUT /hires/:id/status` — Accept or decline labor hire.

#### Admin Endpoints
- `GET /admin/analytics` — Return platform volume, 10% commission, and booking stats.
- `GET /admin/disputes` — List open complaints and arbitrate resolutions.
- `PUT /admin/verify/:id` — Grant verified badge to machinery or worker.

---

## 15. Complete System Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Farmer
    actor Owner
    participant Platform as AgriNova Engine
    participant Escrow as Payment/Escrow
    actor Admin

    Farmer->>Platform: Search machinery (Filters: Harvester, < 15 km)
    Platform-->>Farmer: Return distance-ranked village listings
    Farmer->>Platform: Select Harvester & Submit Booking (2 Days)
    Platform->>Owner: Dispatch booking request notification
    Owner->>Platform: Accept rental request
    Platform->>Farmer: Prompt for payment confirmation
    Farmer->>Escrow: Pay ₹5,000 via simulated UPI
    Escrow-->>Platform: Log ₹5,000 received (Escrow hold)
    Platform->>Platform: Record 10% Platform Commission (₹500)
    Owner->>Farmer: Dispatch machinery to farm location
    Farmer->>Platform: Confirm work completed satisfactorily
    Platform->>Escrow: Release ₹4,500 (90%) payout to Owner
    Farmer->>Platform: Submit 5-Star rating & review
    Owner->>Platform: Submit Farmer conduct rating
    Platform->>Admin: Update analytics KPIs and audit ledger
```

---

## 16. Testing & Quality Assurance Plan

1. **Unit Testing**: Validate Haversine distance computations, 10% commission splits, and date arithmetic.
2. **API Testing**: Validate all REST endpoints for proper HTTP status codes (`200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `409 Conflict`).
3. **Double-Booking Conflict Testing**: Concurrent booking attempts on identical date slots must strictly allow only 1 confirmation.
4. **Role Permission Testing**: Verify that farmers cannot delete machinery listings and non-admins cannot access `/admin`.
5. **Localization Testing**: Ensure 100% of UI strings update dynamically when switching between English, Hindi, and Telugu.
6. **Responsive Testing**: Verify zero layout clipping on standard mobile (375px), tablet (768px), and desktop (1280px+) viewports.

---

## 17. Priority Implementation Matrix

| Priority Tier | Core Features & Deliverables |
| :--- | :--- |
| **MUST HAVE** | User authentication with Farmer, Worker/Owner, Admin roles; Machinery rental marketplace; Worker hiring marketplace; Seed & fertilizer store; Booking date-range selector; Village-to-village distance filtering; Two-way ratings; Super Admin dashboard; Full multi-language localization (English, Hindi, Telugu). |
| **HIGH VALUE** | Server-side double-booking prevention; 10% commission & payout calculation; Interactive notification toasts; Equipment/worker verification badges; Real-time analytics charts; Cross-village fallback recommendations. |
| **FUTURE / OPTIONAL** | AI-driven harvest demand prediction; Live IoT tractor telematics; Micro-weather forecast integration; Dedicated Android APK. |

---

## 18. Recommended Capstone Implementation Roadmap

- **Phase 1: Database & Model Seed**: Load complete mock database with realistic village coordinates, machinery fleet, workers, and agricultural supplies.
- **Phase 2: Core Marketplace & Booking Engine**: Interactive catalog, distance slider, and booking modal with automated price calculation.
- **Phase 3: Multi-Role Portals**: Complete distinct views for Farmer, Equipment Owner/Worker, and Super Admin.
- **Phase 4: Payment Simulation & 10% Commission Ledger**: Escrow simulation, payout calculation, and invoice generation.
- **Phase 5: Localization & Polish**: Full English, Hindi, and Telugu dictionary integration, dark/light contrast styling, and responsive layout validation.
