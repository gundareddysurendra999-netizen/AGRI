-- ============================================================
-- AgriNova SQLite Relational Database Schema
-- Compatible with SQLite 3 / sql.js
-- ============================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS villages (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('farmer', 'owner', 'worker', 'supplier', 'admin')),
  village TEXT REFERENCES villages(id) ON UPDATE CASCADE,
  status TEXT NOT NULL DEFAULT 'Active',
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED')),
  rejection_reason TEXT,
  pan TEXT,
  bank_account TEXT,
  ifsc TEXT,
  store_name TEXT,
  machine_proof_doc TEXT,
  skills TEXT, -- JSON array for workers
  daily_rate REAL,
  hourly_rate REAL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(email, role)
);

CREATE TABLE IF NOT EXISTS machinery (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_name TEXT NOT NULL,
  owner_verified INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tractor', 'harvester', 'tiller', 'sprayer', 'other')),
  hp TEXT,
  fuel_type TEXT,
  year INTEGER,
  price_per_day REAL NOT NULL CHECK (price_per_day > 0),
  rate_unit TEXT NOT NULL DEFAULT 'day' CHECK (rate_unit IN ('day', 'hour')),
  village TEXT NOT NULL REFERENCES villages(id) ON UPDATE CASCADE,
  availability_start TEXT,
  availability_end TEXT,
  operating_condition TEXT NOT NULL DEFAULT 'Good',
  rating REAL NOT NULL DEFAULT 5.0,
  reviews INTEGER NOT NULL DEFAULT 0,
  includes_operator INTEGER NOT NULL DEFAULT 1,
  available INTEGER NOT NULL DEFAULT 1,
  is_verified INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'NEEDS_PROOF')),
  image TEXT,
  images TEXT, -- JSON array of image paths/URLs
  proof_doc TEXT,
  admin_review_note TEXT,
  specs TEXT,  -- JSON object
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  skills TEXT NOT NULL, -- JSON array
  work_type TEXT NOT NULL DEFAULT 'General Farm Work',
  experience_years INTEGER NOT NULL DEFAULT 1,
  daily_rate REAL NOT NULL CHECK (daily_rate > 0),
  hourly_rate REAL NOT NULL CHECK (hourly_rate > 0),
  village TEXT NOT NULL REFERENCES villages(id) ON UPDATE CASCADE,
  availability_start TEXT,
  availability_end TEXT,
  rating REAL NOT NULL DEFAULT 5.0,
  completed_jobs INTEGER NOT NULL DEFAULT 0,
  is_verified INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 1,
  image TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Seeds', 'Fertilizers', 'Bio-pesticides', 'Tools', 'Other')),
  description TEXT,
  price REAL NOT NULL CHECK (price > 0),
  unit TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  seller TEXT NOT NULL,
  seller_verified INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 4.8,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'OUT_OF_STOCK')),
  image TEXT,
  proof_doc TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_name TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_name TEXT NOT NULL,
  machinery_id TEXT NOT NULL REFERENCES machinery(id) ON DELETE CASCADE,
  equipment_name TEXT NOT NULL,
  village TEXT REFERENCES villages(id) ON UPDATE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days INTEGER NOT NULL CHECK (days >= 1),
  farm_location TEXT,
  include_operator INTEGER NOT NULL DEFAULT 0,
  gross_amount REAL NOT NULL,
  commission_fee REAL NOT NULL DEFAULT 0,
  owner_payout REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'CONFIRMED', 'PAYMENT_CONFIRMED', 'IN_TRANSIT', 'WORKING', 'COMPLETED', 'CANCELLED', 'DECLINED')),
  escrow_status TEXT NOT NULL DEFAULT 'SIMULATED_PENDING' CHECK (escrow_status IN ('SIMULATED_PENDING', 'SIMULATED_PAID', 'SIMULATED_RELEASED', 'SIMULATED_REFUNDED')),
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_name TEXT NOT NULL,
  product_name TEXT NOT NULL,
  items TEXT, -- Legacy summary JSON
  total_amount REAL NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'CANCELLED')),
  payment_status TEXT NOT NULL DEFAULT 'SIMULATED_PENDING' CHECK (payment_status IN ('SIMULATED_PENDING', 'SIMULATED_PAID', 'SIMULATED_REFUNDED')),
  delivery_address TEXT NOT NULL,
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  supplier_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price REAL NOT NULL CHECK (unit_price >= 0),
  line_total REAL NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS worker_hires (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  worker_name TEXT NOT NULL,
  farmer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_name TEXT NOT NULL,
  work_type TEXT NOT NULL DEFAULT 'General Farm Work',
  location TEXT,
  daily_rate REAL NOT NULL CHECK (daily_rate > 0),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days INTEGER NOT NULL DEFAULT 1 CHECK (days >= 1),
  total_amount REAL NOT NULL DEFAULT 0,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'WORKER_COMPLETED', 'COMPLETED', 'CANCELLED', 'DECLINED')),
  worker_confirmed INTEGER NOT NULL DEFAULT 0,
  farmer_confirmed INTEGER NOT NULL DEFAULT 0,
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  reference_type TEXT NOT NULL CHECK (reference_type IN ('booking', 'worker_hire', 'order')),
  reference_id TEXT NOT NULL,
  payer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  payee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  gross_amount REAL NOT NULL,
  platform_fee REAL NOT NULL DEFAULT 0,
  net_payout REAL NOT NULL,
  mode TEXT NOT NULL DEFAULT 'SIMULATED',
  status TEXT NOT NULL DEFAULT 'SIMULATED_PENDING' CHECK (status IN ('SIMULATED_PENDING', 'SIMULATED_PAID', 'SIMULATED_RELEASED', 'SIMULATED_REFUNDED')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS disputes (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL DEFAULT 'booking' CHECK (target_type IN ('booking', 'worker_hire', 'order')),
  target_id TEXT NOT NULL,
  booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  hire_id TEXT REFERENCES worker_hires(id) ON DELETE CASCADE,
  equipment_name TEXT NOT NULL,
  raised_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raised_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED')),
  resolution TEXT,
  resolved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolved_by_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'INFO',
  reference_type TEXT,
  reference_id TEXT,
  text TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  time TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('booking', 'worker_hire')),
  target_id TEXT NOT NULL,
  machinery_id TEXT REFERENCES machinery(id) ON DELETE CASCADE,
  worker_id TEXT REFERENCES workers(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(target_type, target_id, author_id)
);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  reference_type TEXT NOT NULL CHECK (reference_type IN ('order', 'booking')),
  reference_id TEXT NOT NULL,
  sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  recipient_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  item_summary TEXT NOT NULL,
  pickup_village TEXT REFERENCES villages(id) ON UPDATE CASCADE,
  delivery_address TEXT NOT NULL,
  carrier_name TEXT,
  carrier_phone TEXT,
  vehicle_info TEXT,
  tracking_notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PACKED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED', 'CANCELLED')),
  dispatched_at TEXT,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(reference_type, reference_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  actor_user_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  before_state TEXT,
  after_state TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for frequently queried columns
CREATE INDEX IF NOT EXISTS idx_users_role_email ON users(role, email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_village ON users(village);
CREATE INDEX IF NOT EXISTS idx_users_verification ON users(verification_status);

CREATE INDEX IF NOT EXISTS idx_machinery_owner ON machinery(owner_id);
CREATE INDEX IF NOT EXISTS idx_machinery_village_cat ON machinery(village, category);
CREATE INDEX IF NOT EXISTS idx_machinery_status ON machinery(available, verification_status);

CREATE INDEX IF NOT EXISTS idx_workers_user ON workers(user_id);
CREATE INDEX IF NOT EXISTS idx_workers_village ON workers(village);

CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_cat_status ON products(category, status);

CREATE INDEX IF NOT EXISTS idx_bookings_machinery_dates ON bookings(machinery_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_bookings_farmer ON bookings(farmer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_owner ON bookings(owner_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

CREATE INDEX IF NOT EXISTS idx_worker_hires_dates ON worker_hires(worker_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_worker_hires_farmer ON worker_hires(farmer_id);

CREATE INDEX IF NOT EXISTS idx_orders_farmer_status ON orders(farmer_id, status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_supplier ON order_items(supplier_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_ref ON payment_transactions(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_reviews_recipient ON reviews(recipient_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_ref ON deliveries(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_recipient ON deliveries(recipient_id, status);
CREATE INDEX IF NOT EXISTS idx_deliveries_sender ON deliveries(sender_id, status);
