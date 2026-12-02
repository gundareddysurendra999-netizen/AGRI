import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';
import { hashPassword } from '../utils/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '..', 'data');
export const DB_FILE_PATH = path.join(DATA_DIR, 'agrinova.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SEED_JSON_PATH = path.join(DATA_DIR, 'store.json');

let SQL = null;
let dbInstance = null;
let activeDbPath = DB_FILE_PATH;
let inTransaction = false;

const sanitizeParams = (params = []) =>
  params.map(v => (v === undefined ? null : v));

const safeJsonParse = (str, fallback) => {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
};

export const saveDatabase = () => {
  if (!dbInstance || inTransaction || activeDbPath === ':memory:') return;
  const dir = path.dirname(activeDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const data = dbInstance.export();
  fs.writeFileSync(activeDbPath, Buffer.from(data));
};

export const queryAll = (sql, params = []) => {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  try {
    stmt.bind(sanitizeParams(params));
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
};

export const queryOne = (sql, params = []) => {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
};

export const run = (sql, params = []) => {
  if (!dbInstance) throw new Error('Database not initialized');
  dbInstance.run(sql, sanitizeParams(params));
  saveDatabase();
};

export const transaction = (fn) => {
  if (!dbInstance) throw new Error('Database not initialized');
  if (inTransaction) {
    return fn();
  }
  dbInstance.run('BEGIN TRANSACTION');
  inTransaction = true;
  try {
    const result = fn();
    dbInstance.run('COMMIT');
    inTransaction = false;
    saveDatabase();
    return result;
  } catch (err) {
    try {
      dbInstance.run('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction wasn't active
    }
    inTransaction = false;
    throw err;
  }
};

// ==========================================
// ROW MAPPERS (SQLite snake_case <-> API camelCase)
// ==========================================
export const mapUserRow = (u, { includeSensitive = false } = {}) => {
  if (!u) return null;
  const base = {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    village: u.village,
    villageId: u.village,
    status: u.status,
    verificationStatus: u.verification_status,
    isDemo: Boolean(u.is_demo),
    ...(u.rejection_reason ? { rejectionReason: u.rejection_reason } : {}),
    ...(u.store_name ? { storeName: u.store_name } : {}),
    ...(u.machine_proof_doc ? { storeProofDoc: u.machine_proof_doc, machineProofDoc: u.machine_proof_doc } : {}),
    ...(u.skills ? { skills: safeJsonParse(u.skills, []) } : {}),
    ...(u.daily_rate != null ? { dailyRate: u.daily_rate } : {}),
    ...(u.hourly_rate != null ? { hourlyRate: u.hourly_rate } : {}),
    createdAt: u.created_at
  };

  if (includeSensitive) {
    if (u.pan) base.pan = u.pan;
    if (u.bank_account) base.bankAccount = u.bank_account;
    if (u.ifsc) base.ifsc = u.ifsc;
  }

  return base;
};

export const mapMachineryRow = (m) => {
  if (!m) return null;
  const images = safeJsonParse(m.images, m.image ? [m.image] : []);
  return {
    id: m.id,
    ownerId: m.owner_id,
    ownerName: m.owner_name,
    ownerVerified: Boolean(m.owner_verified),
    name: m.name,
    category: m.category,
    hp: m.hp,
    fuelType: m.fuel_type,
    year: m.year,
    pricePerDay: m.price_per_day,
    rateUnit: m.rate_unit || 'day',
    village: m.village,
    villageId: m.village,
    availabilityStart: m.availability_start || null,
    availabilityEnd: m.availability_end || null,
    operatingCondition: m.operating_condition || 'Good',
    rating: m.rating,
    reviews: m.reviews,
    includesOperator: Boolean(m.includes_operator),
    available: Boolean(m.available),
    isVerified: Boolean(m.is_verified),
    verificationStatus: m.verification_status || (m.is_verified ? 'APPROVED' : 'PENDING'),
    image: m.image || images[0] || null,
    images,
    ...(m.proof_doc ? { proofDoc: m.proof_doc } : {}),
    ...(m.admin_review_note ? { adminReviewNote: m.admin_review_note } : {}),
    specs: safeJsonParse(m.specs, {}),
    createdAt: m.created_at,
    updatedAt: m.updated_at
  };
};

export const mapWorkerRow = (w) => {
  if (!w) return null;
  return {
    id: w.id,
    userId: w.user_id,
    name: w.name,
    skills: safeJsonParse(w.skills, []),
    workType: w.work_type || 'General Farm Work',
    experienceYears: w.experience_years,
    dailyRate: w.daily_rate,
    hourlyRate: w.hourly_rate,
    village: w.village,
    villageId: w.village,
    availabilityStart: w.availability_start || null,
    availabilityEnd: w.availability_end || null,
    rating: w.rating,
    completedJobs: w.completed_jobs,
    isVerified: Boolean(w.is_verified),
    available: Boolean(w.available),
    image: w.image,
    createdAt: w.created_at,
    updatedAt: w.updated_at
  };
};

export const mapProductRow = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    supplierId: p.supplier_id,
    name: p.name,
    category: p.category,
    description: p.description || '',
    price: p.price,
    pricePerUnit: p.price,
    unit: p.unit,
    stock: p.stock,
    seller: p.seller,
    sellerVerified: Boolean(p.seller_verified),
    rating: p.rating,
    status: p.status,
    image: p.image,
    ...(p.proof_doc ? { proofDoc: p.proof_doc } : {}),
    createdAt: p.created_at,
    updatedAt: p.updated_at
  };
};

export const mapBookingRow = (b) => {
  if (!b) return null;
  return {
    id: b.id,
    farmerId: b.farmer_id,
    farmerName: b.farmer_name,
    ownerId: b.owner_id,
    ownerName: b.owner_name,
    machineryId: b.machinery_id,
    equipmentName: b.equipment_name,
    village: b.village,
    startDate: b.start_date,
    endDate: b.end_date,
    days: b.days,
    totalDays: b.days,
    farmLocation: b.farm_location || '',
    includeOperator: Boolean(b.include_operator),
    grossAmount: b.gross_amount,
    grossPrice: b.gross_amount,
    commissionFee: b.commission_fee,
    platformCommission: b.commission_fee,
    ownerPayout: b.owner_payout,
    providerPayout: b.owner_payout,
    status: b.status,
    escrowStatus: b.escrow_status,
    paymentMode: 'SIMULATED',
    cancellationReason: b.cancellation_reason || null,
    createdAt: b.created_at,
    updatedAt: b.updated_at
  };
};

export const mapOrderItemRow = (i) => {
  if (!i) return null;
  return {
    id: i.id,
    orderId: i.order_id,
    productId: i.product_id,
    supplierId: i.supplier_id,
    name: i.product_name,
    productName: i.product_name,
    unit: i.unit,
    qty: i.quantity,
    quantity: i.quantity,
    price: i.unit_price,
    unitPrice: i.unit_price,
    lineTotal: i.line_total
  };
};

export const mapOrderRow = (o, orderItems = null) => {
  if (!o) return null;
  const parsedItems = orderItems ?? safeJsonParse(o.items, []);
  return {
    id: o.id,
    farmerId: o.farmer_id,
    farmerName: o.farmer_name,
    productName: o.product_name,
    items: parsedItems,
    totalAmount: o.total_amount,
    status: o.status,
    paymentStatus: o.payment_status || 'SIMULATED_PENDING',
    paymentMode: 'SIMULATED',
    deliveryAddress: o.delivery_address,
    cancellationReason: o.cancellation_reason || null,
    createdAt: o.created_at,
    updatedAt: o.updated_at
  };
};

export const mapHireRow = (h) => {
  if (!h) return null;
  return {
    id: h.id,
    workerId: h.worker_id,
    workerUserId: h.worker_user_id,
    workerName: h.worker_name,
    farmerId: h.farmer_id,
    farmerName: h.farmer_name,
    workType: h.work_type || 'General Farm Work',
    location: h.location || '',
    dailyRate: h.daily_rate,
    startDate: h.start_date || h.date,
    endDate: h.end_date || h.date,
    days: h.days || 1,
    totalAmount: h.total_amount ?? h.daily_rate,
    date: h.date || h.start_date,
    status: h.status,
    workerConfirmed: Boolean(h.worker_confirmed),
    farmerConfirmed: Boolean(h.farmer_confirmed),
    cancellationReason: h.cancellation_reason || null,
    createdAt: h.created_at,
    updatedAt: h.updated_at
  };
};

export const mapDisputeRow = (d) => {
  if (!d) return null;
  return {
    id: d.id,
    targetType: d.target_type || 'booking',
    targetId: d.target_id || d.booking_id,
    bookingId: d.booking_id || null,
    hireId: d.hire_id || null,
    equipmentName: d.equipment_name,
    raisedByUserId: d.raised_by_user_id,
    raisedBy: d.raised_by,
    reason: d.reason,
    status: d.status,
    ...(d.resolution ? { resolution: d.resolution } : {}),
    ...(d.resolved_by_user_id ? { resolvedByUserId: d.resolved_by_user_id } : {}),
    ...(d.resolved_by_name ? { resolvedByName: d.resolved_by_name } : {}),
    createdAt: d.created_at,
    updatedAt: d.updated_at
  };
};

export const mapNotificationRow = (n) => {
  if (!n) return null;
  return {
    id: n.id,
    userId: n.user_id,
    type: n.type || 'INFO',
    referenceType: n.reference_type || null,
    referenceId: n.reference_id || null,
    text: n.text,
    isRead: Boolean(n.is_read),
    time: n.time,
    createdAt: n.created_at
  };
};

export const mapPaymentTransactionRow = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    referenceType: p.reference_type,
    referenceId: p.reference_id,
    payerId: p.payer_id,
    payeeId: p.payee_id,
    grossAmount: p.gross_amount,
    platformFee: p.platform_fee,
    netPayout: p.net_payout,
    mode: p.mode,
    status: p.status,
    notes: p.notes || '',
    createdAt: p.created_at,
    updatedAt: p.updated_at
  };
};

export const mapAuditLogRow = (l) => {
  if (!l) return null;
  return {
    id: l.id,
    timestamp: l.timestamp,
    actorUserId: l.actor_user_id || null,
    actor: l.actor,
    action: l.action,
    targetType: l.target_type || null,
    targetId: l.target_id || null,
    beforeState: safeJsonParse(l.before_state, null),
    afterState: safeJsonParse(l.after_state, null),
    createdAt: l.created_at
  };
};

// ==========================================
// INITIALIZATION & SEEDING
// ==========================================
export const seedVillagesOnly = () => {
  if (!fs.existsSync(SEED_JSON_PATH)) return;
  const seed = JSON.parse(fs.readFileSync(SEED_JSON_PATH, 'utf8'));
  transaction(() => {
    for (const v of seed.villages || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO villages (id, code, name, lat, lng) VALUES (?, ?, ?, ?, ?)`,
        [v.id, v.code || null, v.name, v.lat, v.lng]
      );
    }
  });
};

export const seedFromStoreJson = ({ demoPassword = process.env.DEMO_USER_PASSWORD || 'AgriNova#2026' } = {}) => {
  if (!fs.existsSync(SEED_JSON_PATH)) return;
  const seed = JSON.parse(fs.readFileSync(SEED_JSON_PATH, 'utf8'));
  const defaultDemoHash = hashPassword(demoPassword);

  transaction(() => {
    for (const v of seed.villages || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO villages (id, code, name, lat, lng) VALUES (?, ?, ?, ?, ?)`,
        [v.id, v.code || null, v.name, v.lat, v.lng]
      );
    }

    for (const u of seed.users || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO users (
          id, name, email, phone, password_hash, role, village, status, verification_status,
          pan, bank_account, ifsc, store_name, machine_proof_doc, skills, daily_rate, hourly_rate, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.name,
          u.email,
          u.phone || null,
          defaultDemoHash,
          u.role,
          u.village || u.villageId || 'Village A',
          u.status || 'Active',
          u.verificationStatus || 'APPROVED',
          u.pan || null,
          u.bankAccount || null,
          u.ifsc || null,
          u.storeName || null,
          u.machineProofDoc || null,
          u.skills ? JSON.stringify(u.skills) : null,
          u.dailyRate ?? null,
          u.hourlyRate ?? null,
          u.isDemo === false ? 0 : 1
        ]
      );
    }

    for (const m of seed.machinery || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO machinery (
          id, owner_id, owner_name, owner_verified, name, category, hp, fuel_type,
          year, price_per_day, rate_unit, village, availability_start, availability_end,
          operating_condition, rating, reviews, includes_operator, available,
          is_verified, verification_status, image, images, proof_doc, specs
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.ownerId || 'usr_owner',
          m.ownerName || 'Gurdeep Singh',
          m.ownerVerified !== false ? 1 : 0,
          m.name,
          m.category,
          m.hp || null,
          m.fuelType || null,
          m.year || 2024,
          m.pricePerDay,
          m.rateUnit || 'day',
          m.village || m.villageId || 'Village A',
          m.availabilityStart || '2026-01-01',
          m.availabilityEnd || '2027-12-31',
          m.operatingCondition || 'Good',
          m.rating ?? 5.0,
          m.reviews ?? 0,
          m.includesOperator ? 1 : 0,
          m.available !== false ? 1 : 0,
          m.isVerified !== false ? 1 : 0,
          m.verificationStatus || 'APPROVED',
          m.image || null,
          JSON.stringify(m.images || (m.image ? [m.image] : [])),
          m.proofDoc || null,
          JSON.stringify(m.specs || {})
        ]
      );
    }

    for (const w of seed.workers || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO workers (
          id, user_id, name, skills, work_type, experience_years, daily_rate, hourly_rate,
          village, availability_start, availability_end, rating, completed_jobs, is_verified, available, image
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          w.id,
          w.userId,
          w.name,
          JSON.stringify(w.skills || []),
          w.workType || 'General Farm Work',
          w.experienceYears ?? 1,
          w.dailyRate,
          w.hourlyRate,
          w.village || w.villageId || 'Village A',
          w.availabilityStart || '2026-01-01',
          w.availabilityEnd || '2027-12-31',
          w.rating ?? 5.0,
          w.completedJobs ?? 0,
          w.isVerified !== false ? 1 : 0,
          w.available !== false ? 1 : 0,
          w.image || null
        ]
      );
    }

    for (const p of seed.seeds || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO products (
          id, supplier_id, name, category, description, price, unit, stock, seller, seller_verified, rating, status, image
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.supplierId || 'usr_supplier',
          p.name,
          p.category,
          p.description || '',
          p.price ?? p.pricePerUnit,
          p.unit,
          p.stock ?? 0,
          p.seller,
          p.sellerVerified !== false ? 1 : 0,
          p.rating ?? 4.8,
          p.status || 'ACTIVE',
          p.image || null
        ]
      );
    }

    for (const b of seed.bookings || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO bookings (
          id, farmer_id, farmer_name, owner_id, owner_name, machinery_id, equipment_name,
          village, start_date, end_date, days, gross_amount, commission_fee,
          owner_payout, status, escrow_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.id,
          b.farmerId || 'usr_farmer',
          b.farmerName || 'Ramesh Kumar',
          b.ownerId || 'usr_owner',
          b.ownerName || 'Gurdeep Singh',
          b.machineryId,
          b.equipmentName,
          b.village || 'Village A',
          b.startDate,
          b.endDate,
          b.days ?? b.totalDays ?? 1,
          b.grossAmount ?? b.grossPrice ?? 0,
          b.commissionFee ?? b.platformCommission ?? 0,
          b.ownerPayout ?? b.providerPayout ?? 0,
          b.status || 'CONFIRMED',
          b.escrowStatus || 'SIMULATED_PAID'
        ]
      );

      dbInstance.run(
        `INSERT OR IGNORE INTO payment_transactions (
          id, reference_type, reference_id, payer_id, payee_id, gross_amount, platform_fee, net_payout, mode, status, notes
        ) VALUES (?, 'booking', ?, ?, ?, ?, ?, ?, 'SIMULATED', ?, 'Seeded simulated demo transaction')`,
        [
          `TXN_${b.id}`,
          b.id,
          b.farmerId || 'usr_farmer',
          b.ownerId || 'usr_owner',
          b.grossAmount ?? 0,
          b.commissionFee ?? 0,
          b.ownerPayout ?? 0,
          b.escrowStatus || 'SIMULATED_PENDING'
        ]
      );
    }

    for (const o of seed.orders || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO orders (
          id, farmer_id, farmer_name, product_name, items, total_amount, status, payment_status, delivery_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          o.id,
          o.farmerId || 'usr_farmer',
          o.farmerName || 'Ramesh Kumar',
          o.productName,
          JSON.stringify(o.items || []),
          o.totalAmount,
          o.status || 'PLACED',
          o.paymentStatus || 'SIMULATED_PAID',
          o.deliveryAddress || 'North Field plot, Kisan Nagar'
        ]
      );

      (o.items || []).forEach((item, idx) => {
        const qty = item.qty ?? item.quantity ?? 1;
        const unitPrice = item.price ?? item.unitPrice ?? 0;
        dbInstance.run(
          `INSERT OR IGNORE INTO order_items (
            id, order_id, product_id, supplier_id, product_name, unit, quantity, unit_price, line_total
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `OI_${o.id}_${idx + 1}`,
            o.id,
            item.id || item.productId || null,
            item.supplierId || 'usr_supplier',
            item.name || item.productName || o.productName,
            item.unit || 'Unit',
            qty,
            unitPrice,
            qty * unitPrice
          ]
        );
      });

      dbInstance.run(
        `INSERT OR IGNORE INTO payment_transactions (
          id, reference_type, reference_id, payer_id, payee_id, gross_amount, platform_fee, net_payout, mode, status, notes
        ) VALUES (?, 'order', ?, ?, ?, ?, 0, ?, 'SIMULATED', ?, 'Seeded simulated order payment')`,
        [
          `TXN_${o.id}`,
          o.id,
          o.farmerId || 'usr_farmer',
          o.items?.[0]?.supplierId || 'usr_supplier',
          o.totalAmount,
          o.totalAmount,
          o.paymentStatus || 'SIMULATED_PAID'
        ]
      );
    }

    for (const h of seed.workerHires || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO worker_hires (
          id, worker_id, worker_user_id, worker_name, farmer_id, farmer_name, work_type,
          location, daily_rate, start_date, end_date, days, total_amount, date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.id,
          h.workerId,
          h.workerUserId || 'usr_worker',
          h.workerName,
          h.farmerId || 'usr_farmer',
          h.farmerName,
          h.workType || 'General Farm Work',
          h.location || 'Village A',
          h.dailyRate,
          h.startDate || h.date,
          h.endDate || h.date,
          h.days || 1,
          h.totalAmount || h.dailyRate,
          h.date || h.startDate,
          h.status || 'REQUESTED'
        ]
      );
    }

    for (const d of seed.disputes || []) {
      dbInstance.run(
        `INSERT OR IGNORE INTO disputes (
          id, target_type, target_id, booking_id, hire_id, equipment_name, raised_by_user_id, raised_by, reason, status, resolution
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.id,
          d.targetType || 'booking',
          d.targetId || d.bookingId,
          d.bookingId || null,
          d.hireId || null,
          d.equipmentName,
          d.raisedByUserId || 'usr_farmer',
          d.raisedBy,
          d.reason,
          d.status || 'OPEN',
          d.resolution || null
        ]
      );
    }

    for (const n of [...(seed.notifications || [])].reverse()) {
      dbInstance.run(
        `INSERT INTO notifications (user_id, type, reference_type, reference_id, text, time) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          n.userId || 'usr_farmer',
          n.type || 'INFO',
          n.referenceType || null,
          n.referenceId || null,
          n.text,
          n.time || 'Recently'
        ]
      );
    }

    for (const l of [...(seed.auditLogs || [])].reverse()) {
      dbInstance.run(
        `INSERT INTO audit_logs (timestamp, actor_user_id, actor, action, target_type, target_id) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          l.timestamp,
          l.actorUserId || null,
          l.actor,
          l.action,
          l.targetType || null,
          l.targetId || null
        ]
      );
    }
  });
};

export const initDatabase = async ({
  reset = false,
  seedDemo = false,
  seedVillages = true,
  dbPath = DB_FILE_PATH,
  demoPassword
} = {}) => {
  if (!SQL) {
    SQL = await initSqlJs();
  }

  activeDbPath = dbPath;

  if (reset && activeDbPath !== ':memory:' && fs.existsSync(activeDbPath)) {
    fs.unlinkSync(activeDbPath);
  }

  if (activeDbPath !== ':memory:' && fs.existsSync(activeDbPath)) {
    const fileBuffer = fs.readFileSync(activeDbPath);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run('PRAGMA foreign_keys = ON;');
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  dbInstance.run(schemaSql);

  const ensureColumn = (tableName, colName, colDef) => {
    const cols = queryAll(`PRAGMA table_info("${tableName}")`);
    if (!cols.some(c => c.name === colName)) {
      dbInstance.run(`ALTER TABLE "${tableName}" ADD COLUMN ${colName} ${colDef}`);
    }
  };
  ensureColumn('users', 'machine_proof_doc', 'TEXT');
  ensureColumn('machinery', 'proof_doc', 'TEXT');
  ensureColumn('machinery', 'admin_review_note', 'TEXT');
  ensureColumn('products', 'proof_doc', 'TEXT');

  const machTableMeta = queryOne(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'machinery'`);
  if (machTableMeta?.sql && !machTableMeta.sql.includes('NEEDS_PROOF')) {
    dbInstance.run('PRAGMA foreign_keys = OFF;');
    dbInstance.run('BEGIN TRANSACTION;');
    try {
      dbInstance.run(`
        CREATE TABLE machinery_migrated (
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
          images TEXT,
          proof_doc TEXT,
          admin_review_note TEXT,
          specs TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      dbInstance.run(`
        INSERT INTO machinery_migrated (
          id, owner_id, owner_name, owner_verified, name, category, hp, fuel_type, year,
          price_per_day, rate_unit, village, availability_start, availability_end,
          operating_condition, rating, reviews, includes_operator, available,
          is_verified, verification_status, image, images, proof_doc, admin_review_note, specs, created_at, updated_at
        )
        SELECT
          id, owner_id, owner_name, owner_verified, name, category, hp, fuel_type, year,
          price_per_day, rate_unit, village, availability_start, availability_end,
          operating_condition, rating, reviews, includes_operator, available,
          is_verified, verification_status, image, images, proof_doc, admin_review_note, specs, created_at, updated_at
        FROM machinery;
      `);
      dbInstance.run(`DROP TABLE machinery;`);
      dbInstance.run(`ALTER TABLE machinery_migrated RENAME TO machinery;`);
      dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_machinery_owner ON machinery(owner_id);`);
      dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_machinery_village_cat ON machinery(village, category);`);
      dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_machinery_status ON machinery(available, verification_status);`);
      dbInstance.run('COMMIT;');
    } catch (err) {
      dbInstance.run('ROLLBACK;');
      throw err;
    } finally {
      dbInstance.run('PRAGMA foreign_keys = ON;');
    }
  }

  const villageCountRow = queryOne('SELECT COUNT(*) AS cnt FROM villages');
  const isEmpty = !villageCountRow || villageCountRow.cnt === 0;

  const backfillMissingDeliveries = () => {
    const existingOrders = queryAll(`SELECT * FROM orders`);
    for (const o of existingOrders) {
      const oi = queryOne(`SELECT supplier_id FROM order_items WHERE order_id = ? LIMIT 1`, [o.id]);
      const sup = oi?.supplier_id
        ? queryOne(`SELECT id, name, store_name, village FROM users WHERE id = ?`, [oi.supplier_id])
        : null;
      const dStatus = o.status === 'PACKED' ? 'PACKED'
        : o.status === 'DISPATCHED' ? 'IN_TRANSIT'
          : o.status === 'DELIVERED' ? 'DELIVERED'
            : o.status === 'CANCELLED' ? 'CANCELLED'
              : 'PENDING';
      dbInstance.run(
        `INSERT OR IGNORE INTO deliveries (
          id, reference_type, reference_id, sender_id, sender_name, recipient_id, recipient_name,
          item_summary, pickup_village, delivery_address, status
        ) VALUES (?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `DEL_ORD_${o.id}`,
          o.id,
          sup?.id || null,
          sup ? (sup.store_name || sup.name) : 'AgriNova Supplier',
          o.farmer_id,
          o.farmer_name,
          o.product_name,
          sup?.village || 'Village A',
          o.delivery_address,
          dStatus
        ]
      );
    }

    const existingBookings = queryAll(`SELECT * FROM bookings`);
    for (const b of existingBookings) {
      const dStatus = b.status === 'IN_TRANSIT' ? 'IN_TRANSIT'
        : ['WORKING', 'COMPLETED'].includes(b.status) ? 'DELIVERED'
          : ['CANCELLED', 'DECLINED'].includes(b.status) ? 'CANCELLED'
            : 'PENDING';
      dbInstance.run(
        `INSERT OR IGNORE INTO deliveries (
          id, reference_type, reference_id, sender_id, sender_name, recipient_id, recipient_name,
          item_summary, pickup_village, delivery_address, status
        ) VALUES (?, 'booking', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `DEL_BK_${b.id}`,
          b.id,
          b.owner_id,
          b.owner_name,
          b.farmer_id,
          b.farmer_name,
          `${b.equipment_name} (${b.start_date} to ${b.end_date})`,
          b.village || 'Village A',
          b.farm_location || `${b.village || 'Village A'} Farm`,
          dStatus
        ]
      );
    }
  };

  if (isEmpty) {
    if (seedDemo) {
      seedFromStoreJson({ demoPassword });
      backfillMissingDeliveries();
      saveDatabase();
    } else if (seedVillages) {
      seedVillagesOnly();
    } else {
      saveDatabase();
    }
  } else {
    backfillMissingDeliveries();
    saveDatabase();
  }

  return dbInstance;
};
