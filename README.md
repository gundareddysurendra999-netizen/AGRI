# 🌱 AgriNova — Smart Agricultural Resource Sharing Platform

> **Capstone Project System Specification & Full Implementation**  
> Connecting Farmers, Equipment Owners, Agricultural Workers, and Suppliers across rural village clusters.

---

## 🚀 Quick Start (Instant Browser Preview)

No runtime installation or compilation is required to evaluate the complete platform.
1. Simply double-click or open **[`index.html`](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/index.html)** in any modern web browser (Google Chrome, Microsoft Edge, Firefox, Brave).
2. The entire multi-role platform will launch instantly with pre-loaded mock data, real-time booking calculations, Haversine geolocation distance filtering, and multi-language support.

---

## 🌟 Key Modules & Implemented Features

### 1. Multi-Role Portals (Quick Switcher in Header)
- **🌾 Farmer / Buyer**:
  - Discover tractors, harvesters, and tillers with interactive 1–50 km distance radius filtering.
  - Hire agricultural laborers by skill (Sowing, Harvesting, Spraying, Driving) with daily/hourly wage transparency.
  - Buy certified seeds and fertilizers with automatic cart calculation and free doorstep delivery within 10 km.
  - "My Requests" tracker with dispute raising and two-way 5-star rating reviews.
- **🚜 Equipment Owner**:
  - Register new machinery fleet with daily rates, operator availability, and village location.
  - Manage incoming rental inquiries: Accept, decline, or dispatch machinery.
  - Real-time earnings ledger showing gross volume, 0% platform fee deduction, and 100% direct net payout.
- **🧑‍🌾 Agricultural Worker**:
  - Update skill proficiencies and configure daily/hourly wage expectations.
  - Toggle duty status (`Available for Hire` vs. `Off-Duty`).
  - Accept or decline incoming farm work requests and track cumulative earnings.
- **🛡️ Super Admin**:
  - Real-time KPI control center: Total Platform Volume (GMV), Zero Platform Fee Policy (100% Provider Direct Payout), Active Bookings, and Total Users.
  - Verification Center: Review and grant/revoke verified badges (`✓ Verified by AgriNova`).
  - Dispute Arbitration: Investigate complaints, inspect breakdown claims, and release/refund escrow funds.
  - Immutable System Audit Log: Live chronological activity ledger.

---

### 2. Core Algorithms & Operational Logic
- **Geolocation & Village-to-Village Sharing**:
  - Implements the **Haversine Distance Formula** ($R = 6,371\text{ km}$) between village cluster coordinates:
    - *Village A (Kisan Nagar)*
    - *Village B (Rampur - 4.5 km)*
    - *Village C (Shampur - 6.2 km)*
    - *Village D (Green Valley - 11.8 km)*
  - Cross-village fallback engine alerts farmers when items are stationed in adjacent villages with estimated tractor transit times.
- **Zero Platform Fee & 100% Escrow Payout**:
  - Example: Farmer pays ₹5,000 for 2 days of harvester rental.
  - Platform charges **0% platform fee** (₹0 deduction).
  - Full payout of 100% (₹5,000) is held in platform escrow until work is marked completed.
  - Generates itemized tax invoices with zero platform surcharges.
- **Visual Equipment & Store Imagery**:
  - High-definition photographic rendering for all equipment categories (Tractors, Combine Harvesters, Rotary Tillers, Power Sprayers, Threshers).
  - Visual worker avatars and high-yield seed/fertilizer product imagery with responsive failover.
- **Multi-Language Support (i18n)**:
  - Instant live switching between:
    - **English (en)**
    - **Hindi (हिंदी - hi)**
    - **Telugu (తెలుగు - te)**
  - Persists language preferences in browser `localStorage`.
- **Modern Clean SaaS UI**:
  - Emerald green and dark obsidian contrast palette.
  - Frosted glassmorphism panels (`backdrop-filter: blur(16px)`).
  - Dark Mode / Light Mode toggle.

---

## 🛠️ Backend REST API & SQLite Database (`server/`)

The Express backend in [`server/server.js`](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/server/server.js) is wired directly to [`index.html`](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/index.html) and backed by a **SQLite** database (`server/data/agrinova.db`, powered by `sql.js`) defined in [`server/db/schema.sql`](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/server/db/schema.sql) and auto-seeded from [`server/data/store.json`](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/server/data/store.json).

### Endpoints Overview (`/api/v1`):
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Check API & SQLite connection status + row counts |
| `GET` | `/api/v1/bootstrap` | Hydrate all initial portal data from SQLite |
| `POST` | `/api/v1/auth/register` | Register account with `scrypt` password hashing & JWT |
| `POST` | `/api/v1/auth/login` | Authenticate user and issue signed HMAC-SHA256 JWT |
| `GET` | `/api/v1/machinery` | List equipment with Haversine distance & transit calculation |
| `POST` | `/api/v1/machinery` | Publish new machinery (approved owners) |
| `GET` / `PUT` | `/api/v1/workers` | Discover workers, toggle availability, and manage hire requests |
| `GET` / `POST` | `/api/v1/products` | Retrieve & add certified seeds, fertilizers, and bio-pesticides |
| `GET` / `POST` / `PUT` | `/api/v1/orders` | Cart checkout with atomic stock deduction & delivery status updates |
| `POST` / `PUT` | `/api/v1/bookings` | Double-booking conflict check (`409`), 0% fee escrow, status & disputes |
| `GET` / `PUT` | `/api/v1/admin/*` | Verification approvals, dispute resolution, analytics & live DB tables viewer |

### Running the Full Stack Locally (SQLite + REST API + UI):
```bash
cd server
npm install
npm run db:seed   # Creates server/data/agrinova.db from schema.sql + store.json
npm start         # Runs on http://localhost:5000
```
*Open `http://localhost:5000` in your browser — the header shows **`API Connected`** and the **Super Admin -> Database Tables Viewer** lets you inspect all 11 SQLite tables live.*

---

## 📄 Documentation & Execution Guides
- **📘 Execution Guide & Implementation Plan PDF (Complete with Screenshots):**
  [AgriNova_Project_Execution_and_Implementation_Plan.pdf](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/AgriNova_Project_Execution_and_Implementation_Plan.pdf)
- **🌐 Interactive Web View of the Guide:**
  [AgriNova_Project_Execution_and_Implementation_Plan.html](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/AgriNova_Project_Execution_and_Implementation_Plan.html)
- **📋 Full System Specifications and Architecture Blueprint:**
  [agrinova_specifications_and_architecture.md](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/agrinova_specifications_and_architecture.md)
- **📓 Capstone Project Diary (Word / HTML / Markdown):**
  [Project Diary 2026-2027.docx](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/Project%20Diary%202026-2027.docx) · [Project_Diary_AgriNova.html](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/Project_Diary_AgriNova.html) · [Project_Diary_AgriNova.md](file:///c:/Users/gunda/OneDrive/Desktop/FIE%20AGRINOVA/Project_Diary_AgriNova.md)
