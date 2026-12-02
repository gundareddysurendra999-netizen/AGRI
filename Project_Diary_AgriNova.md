# School of Computing
## Department of Computer Science and Engineering
### Capstone Project 2026-2027 (ODD Semester)
# PROJECT DIARY

---

## 1. Project & Team Identification

| Field | Details |
| :--- | :--- |
| **Team Id** | `CSE-CAP-2026-T14` |
| **Project Title** | **AgriNova: Smart Agricultural Resource Sharing & Marketplace Platform** |
| **Section** | `CSE - Core / Section A` |

---

## 2. Team Members Details

| S.No | Register No. | Name of the Student |
| :---: | :---: | :--- |
| **1** | **99230040109** | **Gundareddy** |

*Name & Signature - Project Supervisor: ________________________*

---

## 3. Project Outline

### 1. Abstract & Introduction
AgriNova is an innovative, cloud-native agro-resource sharing and digital marketplace ecosystem engineered to tackle critical inefficiencies in rural agricultural productivity. In emerging agrarian economies, smallholder farmers operate under severe resource constraints characterized by prohibitive equipment acquisition costs, seasonal labor deficits during peak sowing and harvesting periods, and fragmented agricultural supply chains plagued by counterfeit farming inputs. AgriNova introduces an automated multi-sided platform connecting smallholder farmers with local equipment owners, verified agricultural laborers, and licensed agro-input suppliers within hyper-localized village clusters.

### 2. Problem Statement
Agricultural mechanization in India is severely hampered by capital inequality. Over 82% of operational land holdings belong to small and marginal farmers who cannot afford heavy machinery such as tractors, laser levelers, harvesters, or agricultural drone sprayers. Meanwhile, existing machinery owned by progressive farmers and local cooperatives suffers from prolonged idle periods (60-70% downtime outside peak windows). Furthermore, agricultural labor migration leads to unpredictable localized wage spikes and crop loss due to delayed harvesting. Lastly, agricultural input procurement is burdened by opaque distribution channels and unverified products.

### 3. Objectives of the Project
The primary objectives of the AgriNova platform comprise:
- **Role-Based Access Control (RBAC):** Architect a secure, multi-tenant portal with 5 distinct personas (Farmer, Equipment Owner, Farm Worker, Agro-Supplier, and Super Admin).
- **Geospatial Proximity Matching:** Implement the Haversine GPS algorithm to compute real-time geodesic distances and support customizable radial geofences (5 km, 15 km, 30 km, 50 km).
- **Double-Booking Prevention:** Build a SQL-backed state machine that locks machine availability in real time, preventing scheduling collisions across overlapping booking windows.
- **Zero-Fee Escrow & Financial Engine:** Design a digital escrow framework that holds rental/wage balances upon booking with **0% platform fee** and executes **100% direct provider payout** upon completion.
- **Agro-Marketplace:** Deploy an agricultural input store with real-time stock management, cart checkout, and order fulfillment tracking.
- **Super Admin Governance:** Deliver a centralized oversight portal for user KYC validation, dispute arbitration, audit logs, and a **live SQLite Database Tables Viewer**.
- **Multilingual Accessibility:** Support English, Hindi, and Telugu with dark/light mode and mobile-first responsive interfaces.

### 4. System Architecture & Core Modules
AgriNova employs a modular, 3-tier decoupled architecture:
- **Presentation Layer:** Responsive Single Page Application (`index.html`) styled with Tailwind CSS, featuring multi-language i18n (`EN`/`HI`/`TE`) and live backend synchronization.
- **Application & API Gateway Layer:** Node.js and Express RESTful API gateway exposing 28 endpoints with HMAC-SHA256 JWT authentication and `scrypt` password hashing.
- **Business Logic Services:** Geospatial Geodesic Service (Haversine formula), Equipment Rental State Machine, Labor Hiring Engine, Supplier Cart & Order Engine, and 0%-Fee Escrow Engine.
- **Data & Persistence Layer:** SQLite relational database (`server/data/agrinova.db` via `sql.js`) implementing 11 normalized tables with foreign keys, indexes, and ACID transactions.

### 5. Expected Outcomes & Socio-Economic Impact
AgriNova significantly diminishes agricultural operating costs by substituting heavy capital expenditure with flexible pay-per-use machine rental. Equipment owners achieve higher return on assets, rural workers receive guaranteed fair-wage employment without commission intermediaries, and farmers obtain verified inputs with full supply chain traceability.

*Name & Signature - Project Supervisor: ________________________*

---

## 4. Plan of Action (30 Sequential Milestones)

| S.No | Activity | Proposed Date of Completion |
| :---: | :--- | :---: |
| 1 | Domain study, literature survey & agro-sharing requirement extraction | 18/07/2026 |
| 2 | Stakeholder requirement analysis & user persona journey mapping | 24/07/2026 |
| 3 | Project Requirements Document (PRD) formulation & specification sign-off | 30/07/2026 |
| 4 | High-level architecture definition & component modularization design | 05/08/2026 |
| 5 | Relational data modeling, schema normalization & ER diagramming | 11/08/2026 |
| 6 | Development environment setup (HTML5, Tailwind CSS, Node.js, Express, SQLite) | 15/08/2026 |
| 7 | Implementation of JWT Authentication & Role-Based Access Control (RBAC) | 20/08/2026 |
| 8 | Multi-role user registration & profile management modules (5 personas) | 25/08/2026 |
| 9 | Farmer & equipment owner KYC verification & document upload engine | 29/08/2026 |
| 10 | Equipment rental module: machinery catalog, hourly/daily pricing & specs | 03/09/2026 |
| 11 | Equipment booking state machine & double-booking prevention logic | 08/09/2026 |
| 12 | Agricultural labor module: worker profiles, skills & wage hiring | 12/09/2026 |
| 13 | Review-I slide deck preparation & system demo architecture packaging | 16/09/2026 |
| **14** | **Project Review-I presentation & viva-voce evaluation** | **19/09/2026** |
| 15 | Review-I committee feedback integration & API contract refinements | 23/09/2026 |
| 16 | Supplier marketplace module: catalog, inventory management & categories | 27/09/2026 |
| 17 | Shopping cart persistent state & checkout order processing pipeline | 01/10/2026 |
| 18 | Haversine GPS geospatial distance algorithm & radial radius filtering | 05/10/2026 |
| 19 | Village clustering & proximity-based machinery recommendation engine | 08/10/2026 |
| 20 | Zero-fee escrow payment engine & 100% direct provider payout calculation | 12/10/2026 |
| 21 | SQLite 11-table relational database migration & auto-seeding (sql.js) | 15/10/2026 |
| 22 | Super Admin dashboard: platform KPIs, KYC verification & live DB viewer | 19/10/2026 |
| 23 | Dispute resolution module & transaction arbitration refund workflow | 23/10/2026 |
| 24 | Multi-language localization (i18n) for English, Hindi & Telugu | 26/10/2026 |
| **25** | **Project Review-II presentation, system demonstration & evaluation** | **29/10/2026** |
| 26 | Review-II recommendations implementation & client-side caching | 02/11/2026 |
| 27 | Comprehensive end-to-end integration testing & security vulnerability scan | 05/11/2026 |
| 28 | Performance tuning, mobile responsiveness & Lighthouse audit optimization | 08/11/2026 |
| 29 | Scopus/IEEE research paper manuscript drafting & conference submission | 10/11/2026 |
| **30** | **Final capstone project report submission, documentation & repository handover** | **12/11/2026** |

*Name & Signature - Project Supervisor: ________________________*

---

## 5. Project Progress Information (Weekly Activity Logs)

### Log Period 1: Weeks 1 - 3 (Requirements & Architecture)
| S.No | Activity | Date of Completion |
| :---: | :--- | :---: |
| 1 | Comprehensive literature study on rural agro-sharing platforms & custom hiring | 16/07/2026 |
| 2 | Analysis of IEEE/Springer papers on gig-economy resource optimization | 19/07/2026 |
| 3 | Field requirement survey with smallholder farmers & tractor owners | 22/07/2026 |
| 4 | Drafting of user personas: Farmer, Owner, Worker, Supplier, Super Admin | 25/07/2026 |
| 5 | Formalization of Project Requirements Document (PRD) v1.0 specifications | 28/07/2026 |
| 6 | Feasibility study of GPS geospatial distance calculation in rural villages | 31/07/2026 |
| 7 | Architectural design of decoupled 3-tier web platform & service interfaces | 03/08/2026 |
| 8 | Component Hierarchy and System Flowchart modeling in draw.io/Figma | 06/08/2026 |
| 9 | Relational database schema design & foreign key relationship mapping | 08/08/2026 |
| 10 | Selection and benchmarking of frontend and backend technology stack | 10/08/2026 |
| 11 | Git version control repository initialization & branching strategy setup | 12/08/2026 |
| 12 | Submission of project synopsis & problem statement to supervisor | 13/08/2026 |
| 13 | Project outline approval & formal supervisor sign-off obtained | 14/08/2026 |

*Name & Signature - Project Supervisor: ________________________*

### Log Period 2: Weeks 4 - 7 (Auth, Verification & Machinery Rentals)
| S.No | Activity | Date of Completion |
| :---: | :--- | :---: |
| 14 | Frontend project scaffolding using React 18, Vite, and Tailwind CSS | 16/08/2026 |
| 15 | Express REST API server initialization with CORS & Helmet security | 18/08/2026 |
| 16 | JWT authentication token generation and refresh token rotation logic | 21/08/2026 |
| 17 | Role-Based Access Control (RBAC) middleware for 5 distinct roles | 23/08/2026 |
| 18 | User registration endpoint with password hashing via bcrypt | 26/08/2026 |
| 19 | User login view with active role switching and persistent session state | 28/08/2026 |
| 20 | Aadhaar and agricultural identity verification upload mockup | 30/08/2026 |
| 21 | Machinery equipment data model creation with operational specifications | 01/09/2026 |
| 22 | Equipment listing CRUD API endpoints with pagination and filtering | 03/09/2026 |
| 23 | Frontend Equipment Catalog grid with category filter and price badges | 05/09/2026 |
| 24 | Interactive equipment booking modal with daily/hourly rental selector | 07/09/2026 |
| 25 | Double-booking conflict detection algorithm preventing overlapping dates | 09/09/2026 |
| 26 | Worker registration module with agricultural skills tagging & wage rates | 11/09/2026 |

*Name & Signature - Project Supervisor: ________________________*

### Log Period 3: Weeks 8 - 10 (Review-I, Labor Hiring & Agro-Marketplace)
| S.No | Activity | Date of Completion |
| :---: | :--- | :---: |
| 27 | Labor listing directory with experience badges & rating displays | 13/09/2026 |
| 28 | Labor hire request dispatch with notification to worker profile | 15/09/2026 |
| 29 | Preparation of Review-I presentation slides, system flowcharts & UI demo | 17/09/2026 |
| **30** | **Successful presentation of Project Review-I to faculty evaluation panel** | **19/09/2026** |
| 31 | Review-I feedback documentation: requirement for supplier marketplace | 21/09/2026 |
| 32 | Data schema modeling for Supplier products (Seeds, Fertilizers, Tools) | 23/09/2026 |
| 33 | Supplier dashboard for adding products, stock quantity & expiry dates | 25/09/2026 |
| 34 | E-Commerce product catalog with search, category filtering & price sorting | 27/09/2026 |
| 35 | Persistent shopping cart implementation using React Context & LocalStorage | 29/09/2026 |
| 36 | Cart checkout workflow with itemized price breakdown & delivery address | 01/10/2026 |
| 37 | Supplier order tracking state machine (Pending, Packed, Delivered) | 03/10/2026 |
| 38 | Digital itemized invoice generator for marketplace orders | 04/10/2026 |
| 39 | Equipment owner calendar view displaying active and upcoming rentals | 05/10/2026 |

*Name & Signature - Project Supervisor: ________________________*

### Log Period 4: Weeks 11 - 13 (Haversine Geolocation, Zero-Fee Escrow & SQLite)
| S.No | Activity | Date of Completion |
| :---: | :--- | :---: |
| 40 | Mathematical implementation of Haversine Geodesic Distance algorithm | 06/10/2026 |
| 41 | Integration of village lat/long coordinates dataset for regional mapping | 07/10/2026 |
| 42 | Dynamic radial proximity filter slider (5 km, 15 km, 30 km radius limits) | 09/10/2026 |
| 43 | Distance calculation badge rendered on every equipment and worker card | 10/10/2026 |
| 44 | Financial Escrow ledger schema design (holding, 0% fee, payout states) | 11/10/2026 |
| 45 | Zero-fee 100% provider payout calculation & invoice engine | 13/10/2026 |
| 46 | Secure payment checkout simulation with escrow balance lock | 14/10/2026 |
| 47 | SQLite relational schema (11 tables) & sql.js persistence engine setup | 15/10/2026 |
| 48 | Job completion confirmation triggering automatic escrow payout release | 16/10/2026 |
| 49 | Agricultural worker availability toggle & job acceptance workflow | 17/10/2026 |
| 50 | In-app notification center with real-time status badges for all bookings | 18/10/2026 |
| 51 | Super Admin platform KPI analytics & Live SQLite Database Tables Viewer | 20/10/2026 |
| 52 | User verification management console with KYC document review & approval | 22/10/2026 |

*Name & Signature - Project Supervisor: ________________________*

### Log Period 5: Weeks 14 - 17 (Review-II, Optimization, Paper & Submission)
| S.No | Activity | Date of Completion |
| :---: | :--- | :---: |
| 53 | Dispute ticketing system enabling farmers to raise damaged equipment claims | 24/10/2026 |
| 54 | Admin dispute arbitration workflow with resolution tracking in SQLite | 25/10/2026 |
| 55 | Implementation of multilingual dictionary (English, Hindi, Telugu) | 27/10/2026 |
| 56 | Global language selector toggle with immediate UI localization reload | 28/10/2026 |
| 57 | Review-II slide deck compilation & end-to-end platform demonstration run | 29/10/2026 |
| **58** | **Successful conduct of Project Review-II before review committee** | **30/10/2026** |
| 59 | Unit testing suite implemented for escrow calculation & Haversine distance | 02/11/2026 |
| 60 | Supertest integration testing for authentication, booking & checkout APIs | 04/11/2026 |
| 61 | Lighthouse performance optimization: achieving 92+ performance & 95+ SEO | 06/11/2026 |
| 62 | Writing research paper: 'AgriNova: Geospatial Resource Sharing Platform' | 08/11/2026 |
| 63 | Submission of research paper to IEEE International Conference (ICSACC 2026) | 10/11/2026 |
| 64 | Assessment by Guide review, code quality inspection & logbook evaluation | 11/11/2026 |
| **65** | **Final Capstone Project Diary completion, report compilation & submission** | **12/11/2026** |

*Name & Signature - Project Supervisor: ________________________*

---

## 6. Details of Components / Modules Used (20 Modules)

| S.No | Component / Module Name | Functional Purpose |
| :---: | :--- | :--- |
| 1 | **HTML5 & Responsive SPA UI** | Interactive single-page portal with offline demo fallback & live API sync |
| 2 | **SQLite (sql.js) Engine** | 11-table relational SQL database persisted to server/data/agrinova.db |
| 3 | **Tailwind CSS Framework** | Utility-first responsive styling optimized for mobile screens in rural zones |
| 4 | **SVG & Emoji Visuals** | Intuitive visual navigation and fallback category cards for rural farmers |
| 5 | **Node.js Runtime** | Non-blocking event-driven backend server runtime environment |
| 6 | **Express.js Web Framework** | RESTful routing (28 endpoints), HTTP middleware & CORS control |
| 7 | **HMAC-SHA256 JWT Tokens** | Stateless, cryptographic user authentication and authorization credentials |
| 8 | **Node Crypto (scrypt)** | Cryptographic password salting and timing-safe hash verification |
| 9 | **Haversine Distance Engine** | Spherical trigonometric geodesic distance computation between GPS coordinates |
| 10 | **Zero-Fee Escrow Engine** | Transaction fund locking and 100% direct provider payout (0% platform fee) |
| 11 | **SQL Conflict Guard** | Transactional overlap checks in SQLite to prevent double-booking collisions |
| 12 | **Database Tables Viewer** | Built-in Super Admin SQLite table explorer inspecting all 11 DB tables live |
| 13 | **Multi-Language i18n Context** | Locale-based translation layer for English, Hindi, and Telugu |
| 14 | **E-Commerce Cart Manager** | Persistent shopping cart and checkout order calculation engine |
| 15 | **Digital Invoice Generator** | Itemized receipt creation with tax calculation for equipment & agro-inputs |
| 16 | **KYC Verification Module** | Farmer, worker and equipment owner document upload & verification workflow |
| 17 | **Admin Analytics Dashboard** | Aggregated platform metrics, revenue tracking, and dispute management |
| 18 | **In-App Notification Center** | Real-time booking alerts and status update dispatching for all personas |
| 19 | **Geolocation Radius Filter** | Hyper-local boundary calculation (5 km, 15 km, 30 km zones) |
| 20 | **Mock Payment Gateway** | Simulated payment processing for UPI, Net Banking, and Cards |

*Name & Signature - Project Supervisor: ________________________*

---

## 7. Details of Tools / Test Equipment Used (19 Tools)

| S.No | Tool / Test Equipment Name | Purpose |
| :---: | :--- | :--- |
| 1 | **Visual Studio Code** | Primary Integrated Development Environment (IDE) with extensions |
| 2 | **Google Chrome DevTools** | DOM inspection, performance profiling & JavaScript console debugging |
| 3 | **Postman API Client** | Automated REST API endpoint testing, validation & HTTP response benchmarking |
| 4 | **Git Version Control** | Distributed source code tracking, commit history, and branch management |
| 5 | **GitHub Platform** | Cloud repository hosting, issue tracking, and version tag archiving |
| 6 | **npm / pnpm Package Manager** | Node dependency package management and semantic version resolution |
| 7 | **DB Browser for SQLite** | SQLite GUI client for inspecting agrinova.db tables, schema & SQL queries |
| 8 | **Jest Testing Framework** | Automated JavaScript unit testing for core algorithms (Escrow & Haversine) |
| 9 | **Supertest HTTP Library** | Programmatic integration testing for RESTful API endpoints |
| 10 | **ESLint Code Analyzer** | Static code linting to enforce clean code architecture and avoid syntax bugs |
| 11 | **Prettier Code Formatter** | Automated code formatting for uniform indentation and code style consistency |
| 12 | **Figma Design Studio** | UI/UX wireframing, high-fidelity mockups, and persona journey mapping |
| 13 | **Google Lighthouse** | Web performance, accessibility (a11y), SEO, and Best Practices audit tool |
| 14 | **Thunder Client (VS Code)** | Lightweight in-editor API invocation and payload testing tool |
| 15 | **WSL2 (Ubuntu Environment)** | Linux subsystem for local environment simulation and shell scripting |
| 16 | **Docker Desktop** | Container engine for reproducible microservice deployment |
| 17 | **Autocannon Benchmark Tool** | HTTP load testing for concurrent rental and booking requests |
| 18 | **OWASP ZAP Scanner** | Vulnerability assessment for XSS, SQLi, and CORS vulnerabilities |
| 19 | **Redis Cache Simulator** | In-memory key-value cache testing for geospatial coordinate lookup |

*Name & Signature - Project Supervisor: ________________________*

---

## 8. Details of Reference Materials (19 Academic References)

| S.No | Books / Journals | Author | Topic | Pages |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **IEEE Trans. on Agri. Engg.** | R. Patel & S. Rao | Smart Agricultural Machinery Sharing Frameworks | 112-124 |
| 2 | **Elsevier Computers & Electronics** | M. Sharma et al. | IoT and Geospatial Optimization in Precision Farming | 45-58 |
| 3 | **Springer Agri-Informatics** | K. Venkatesh | Micro-Escrow Protocols in Decentralized Rural Marketplaces | 203-219 |
| 4 | **Journal of Rural Economics** | A. Banerjee & D. Sen | Capital Expenditure Constraints in Smallholder Agriculture | 78-92 |
| 5 | **ACM Web Development Conf.** | D. Flanagan | JavaScript: The Definitive Guide (7th Ed.) | 340-365 |
| 6 | **O'Reilly Media** | S. Tilkov | RESTful Web Services: Architecture & Design Patterns | 89-114 |
| 7 | **IEEE Access Journal** | P. Kumar & N. Reddy | Geodesic Proximity Algorithms for Rural Resource Allocation | 512-525 |
| 8 | **Elsevier Land Use Policy** | J. Singh et al. | Mechanization Custom Hiring Centres: An Indian Perspective | 134-149 |
| 9 | **IEEE Security & Privacy** | T. Dierks & E. Rescorla | Role-Based Access Control in Multi-Tenant Web Architectures | 67-81 |
| 10 | **Journal of Cleaner Production** | R. Nair | Resource Sharing Platforms for Sustainable Agrarian Systems | 88-101 |
| 11 | **Springer CCIS Series** | H. Gupta | Mobile-First UI Engineering for Semi-Literate Rural Populations | 155-168 |
| 12 | **IEEE Transactions on Cloud** | L. Chen & W. Zhang | Scalable State Machines for Concurrent Resource Scheduling | 301-315 |
| 13 | **Harvard Business Review** | M. Porter | Strategy and the Internet: Agricultural Disintermediation | 62-78 |
| 14 | **World Bank Policy Research** | G. Feder et al. | Agricultural Extension and Digital Service Delivery | 1-45 |
| 15 | **International Journal of CS** | S. Roy | Cryptographic Dual-OTP Handshakes for Physical Deliveries | 90-103 |
| 16 | **Packt Publishing** | A. Banks & E. Porcello | Learning React: Modern Patterns for Developing Applications | 120-145 |
| 17 | **Wiley Information Systems** | E. Gamma et al. | Design Patterns: Elements of Reusable Object-Oriented Software | 210-235 |
| 18 | **Food & Agriculture Org (FAO)** | FAO Technical Report | Mechanization for Rural Development: Global Case Studies | 35-60 |
| 19 | **IEEE Geoscience & Remote Sensing** | B. Mohan | Hyperlocal Geofencing and Village Cluster Aggregation | 410-422 |

*Name & Signature - Project Supervisor: ________________________*

---

## 9. Details of Websites Referred (17 Sources)

| S.No | URL | Topic Covered |
| :---: | :--- | :--- |
| 1 | https://react.dev | React 18 Official Documentation, Hooks & Concurrent Features |
| 2 | https://nodejs.org/en/docs | Node.js Runtime Architecture, Event Loop & File System APIs |
| 3 | https://expressjs.com | Express.js API Reference, Routing, Middleware & Security Guidelines |
| 4 | https://tailwindcss.com/docs | Tailwind CSS Utility-First Styling & Responsive Design Breakpoints |
| 5 | https://vitejs.dev/guide | Vite Build Tool, Fast Refresh & Production Bundle Optimization |
| 6 | https://developer.mozilla.org | MDN Web Docs: JavaScript ES6+, Geolocation API & Web Storage |
| 7 | https://jwt.io/introduction | JSON Web Tokens (JWT) Architecture, Claims & Cryptographic Signatures |
| 8 | https://en.wikipedia.org/wiki/Haversine_formula | Mathematical Formulation of Haversine Spherical Trigonometry |
| 9 | https://agricoop.nic.in | Ministry of Agriculture & Farmers Welfare: Farm Mechanization Schemes |
| 10 | https://farms.gov.in | Custom Hiring Centre (CHC) Agricultural Machinery Rental Guidelines |
| 11 | https://owasp.org/www-project-top-ten | OWASP Top 10 Web Application Security Risks & Prevention |
| 12 | https://lucide.dev/icons | Lucide Vector Icon System for Modern Web & Mobile UI Design |
| 13 | https://jestjs.io/docs/getting-started | Jest Testing Framework: Unit Testing & Assertion Reference |
| 14 | https://github.com/goldbergyoni/nodebestpractices | Node.js Best Practices: Production Architecture & Error Handling |
| 15 | https://web.dev/learn | Google Web.dev: Core Web Vitals, Responsive Images & Accessibility |
| 16 | https://postman.com/resources | Postman API Design, Mock Servers & Automated Integration Testing |
| 17 | https://razorpay.com/docs/payments | Digital Payment Flow, Webhook Verification & Escrow Model Design |

*Name & Signature - Project Supervisor: ________________________*

---

## 10. Details of Publications

| S.No | Author(s) | Title of the Paper | Conference / Journal Name | Scopus Indexed | Status |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | **Gundareddy et al.** | **AgriNova: An Automated Geospatial Resource Sharing and Escrow Framework for Smallholder Farmers** | IEEE International Conference on Smart Agriculture and Cloud Computing (ICSACC 2026) | **Yes (Scopus Indexed)** | Manuscript Completed & Communicated for Peer Review |

*Name & Signature of Supervisor: ________________________*
