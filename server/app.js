import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateHaversineDistance, estimateTransitTimeHours } from './utils/haversine.js';
import {
  createSignedToken,
  hashPassword,
  validatePasswordStrength,
  verifyPassword
} from './utils/auth.js';
import {
  queryAll,
  queryOne,
  run,
  transaction,
  mapUserRow,
  mapMachineryRow,
  mapWorkerRow,
  mapProductRow,
  mapBookingRow,
  mapHireRow,
  mapNotificationRow,
  mapPaymentTransactionRow,
  mapAuditLogRow
} from './db/database.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { addAuditLog, addNotification, createHttpError, findVillage } from './services/auditService.js';
import { createMachinery, deleteMachinery, reviewMachineryVerification, updateMachinery } from './services/machineryService.js';
import { createBooking, transitionBookingStatus } from './services/bookingService.js';
import { createWorkerHire, transitionWorkerHireStatus, updateWorkerProfile } from './services/workerService.js';
import {
  listBookedSlots,
  mapReviewRow,
  submitReview
} from './services/reviewService.js';
import {
  listDeliveriesForUser,
  updateDeliveryTracking
} from './services/deliveryService.js';
import {
  createOrder,
  createProduct,
  createProductsBatch,
  deleteProduct,
  listOrdersForUser,
  reviewProductVerification,
  transitionOrderStatus,
  updateProduct
} from './services/orderService.js';
import {
  createBookingDispute,
  createWorkerHireDispute,
  listDisputesForUser,
  resolveDispute
} from './services/disputeService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_REGISTER_ROLES = new Set(['farmer', 'owner', 'worker', 'supplier']);

export function createApp(config) {
  if (!config || !config.jwtSecret) {
    throw new Error('createApp requires valid config with jwtSecret');
  }

  const app = express();
  const { optionalAuth, authenticate, requireRole } = createAuthMiddleware(config);
  const authLimiter = createRateLimiter({
    windowMs: config.authRateLimitWindowMs || 900000,
    max: config.authRateLimitMax || 40
  });
  const corsOriginSetting = !config.corsOrigin || config.corsOrigin === '*'
    ? true
    : config.corsOrigin.split(',').map(o => o.trim()).filter(Boolean);

  app.use(cors({ origin: corsOriginSetting, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));
  app.use(express.static(path.join(__dirname, '..')));

  // ==========================================
  // 0. HEALTH & PUBLIC CATALOG OVERVIEW
  // ==========================================
  app.get('/api/v1/health', (req, res) => {
    const counts = {
      villages: queryOne(`SELECT COUNT(*) AS cnt FROM villages`)?.cnt || 0,
      machinery: queryOne(`SELECT COUNT(*) AS cnt FROM machinery WHERE available = 1 AND is_verified = 1`)?.cnt || 0,
      workers: queryOne(`SELECT COUNT(*) AS cnt FROM workers WHERE is_verified = 1`)?.cnt || 0,
      products: queryOne(`SELECT COUNT(*) AS cnt FROM products WHERE status = 'ACTIVE'`)?.cnt || 0
    };
    res.json({
      success: true,
      status: 'online',
      service: 'AgriNova REST API',
      appMode: config.appMode,
      isDemoMode: config.isDemoMode,
      database: 'SQLite',
      counts,
      timestamp: new Date().toISOString()
    });
  });

  // Public non-sensitive overview (NO users, NO bookings, NO orders, NO disputes, NO audit logs)
  app.get('/api/v1/public/overview', (req, res) => {
    const villages = queryAll(`SELECT * FROM villages ORDER BY id ASC`);
    const machinery = queryAll(
      `SELECT * FROM machinery WHERE available = 1 AND is_verified = 1 ORDER BY rowid DESC`
    ).map(mapMachineryRow);
    const workers = queryAll(
      `SELECT * FROM workers WHERE is_verified = 1 ORDER BY rowid ASC`
    ).map(mapWorkerRow);
    const products = queryAll(
      `SELECT * FROM products WHERE status = 'ACTIVE' AND seller_verified = 1 ORDER BY rowid DESC`
    ).map(mapProductRow);

    res.json({
      success: true,
      appMode: config.appMode,
      isDemoMode: config.isDemoMode,
      data: {
        villages,
        machinery,
        workers,
        products,
        counts: {
          villages: villages.length,
          machinery: machinery.length,
          workers: workers.length,
          products: products.length
        }
      }
    });
  });

  // Protected bootstrap returning only the minimum data needed by the signed-in role
  app.get('/api/v1/bootstrap', authenticate, (req, res) => {
    const u = req.userRow;
    const villages = queryAll(`SELECT * FROM villages ORDER BY id ASC`);
    const notifications = queryAll(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC`,
      [u.id]
    ).map(mapNotificationRow);
    const myReviewedKeys = queryAll(
      `SELECT target_type || ':' || target_id AS k FROM reviews WHERE author_id = ?`,
      [u.id]
    ).map(r => r.k);

    if (u.role === 'admin') {
      return res.json({
        success: true,
        appMode: config.appMode,
        data: {
          villages,
          users: queryAll(`SELECT * FROM users ORDER BY rowid ASC`).map(r => mapUserRow(r, { includeSensitive: false })),
          machinery: queryAll(`SELECT * FROM machinery ORDER BY rowid DESC`).map(mapMachineryRow),
          workers: queryAll(`SELECT * FROM workers ORDER BY rowid ASC`).map(mapWorkerRow),
          products: queryAll(`SELECT * FROM products ORDER BY rowid DESC`).map(mapProductRow),
          bookings: queryAll(`SELECT * FROM bookings ORDER BY created_at DESC, rowid DESC`).map(mapBookingRow),
          orders: listOrdersForUser(u),
          deliveries: listDeliveriesForUser(u),
          workerHires: queryAll(`SELECT * FROM worker_hires ORDER BY created_at DESC, rowid DESC`).map(mapHireRow),
          disputes: listDisputesForUser(u),
          reviews: queryAll(`SELECT * FROM reviews ORDER BY created_at DESC, rowid DESC`).map(mapReviewRow),
          myReviewedKeys,
          notifications,
          auditLogs: queryAll(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100`).map(mapAuditLogRow),
          paymentTransactions: queryAll(`SELECT * FROM payment_transactions ORDER BY created_at DESC, rowid DESC`).map(mapPaymentTransactionRow)
        }
      });
    }

    if (u.role === 'farmer') {
      return res.json({
        success: true,
        appMode: config.appMode,
        data: {
          villages,
          machinery: queryAll(
            `SELECT * FROM machinery WHERE available = 1 AND is_verified = 1 ORDER BY rowid DESC`
          ).map(mapMachineryRow),
          workers: queryAll(
            `SELECT * FROM workers WHERE is_verified = 1 ORDER BY rowid ASC`
          ).map(mapWorkerRow),
          products: queryAll(
            `SELECT * FROM products WHERE status = 'ACTIVE' AND seller_verified = 1 ORDER BY rowid DESC`
          ).map(mapProductRow),
          bookings: queryAll(
            `SELECT * FROM bookings WHERE farmer_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapBookingRow),
          orders: listOrdersForUser(u),
          deliveries: listDeliveriesForUser(u),
          workerHires: queryAll(
            `SELECT * FROM worker_hires WHERE farmer_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapHireRow),
          disputes: listDisputesForUser(u),
          paymentTransactions: queryAll(
            `SELECT * FROM payment_transactions WHERE payer_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapPaymentTransactionRow),
          myReviewedKeys,
          notifications
        }
      });
    }

    if (u.role === 'owner') {
      return res.json({
        success: true,
        appMode: config.appMode,
        data: {
          villages,
          machinery: queryAll(
            `SELECT * FROM machinery WHERE owner_id = ? ORDER BY rowid DESC`,
            [u.id]
          ).map(mapMachineryRow),
          bookings: queryAll(
            `SELECT * FROM bookings WHERE owner_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapBookingRow),
          deliveries: listDeliveriesForUser(u),
          disputes: listDisputesForUser(u),
          paymentTransactions: queryAll(
            `SELECT * FROM payment_transactions WHERE payee_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapPaymentTransactionRow),
          myReviewedKeys,
          notifications
        }
      });
    }

    if (u.role === 'worker') {
      return res.json({
        success: true,
        appMode: config.appMode,
        data: {
          villages,
          workers: queryAll(`SELECT * FROM workers WHERE user_id = ?`, [u.id]).map(mapWorkerRow),
          workerHires: queryAll(
            `SELECT * FROM worker_hires WHERE worker_user_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapHireRow),
          disputes: listDisputesForUser(u),
          paymentTransactions: queryAll(
            `SELECT * FROM payment_transactions WHERE payee_id = ? ORDER BY created_at DESC, rowid DESC`,
            [u.id]
          ).map(mapPaymentTransactionRow),
          myReviewedKeys,
          notifications
        }
      });
    }

    if (u.role === 'supplier') {
      return res.json({
        success: true,
        appMode: config.appMode,
        data: {
          villages,
          products: queryAll(
            `SELECT * FROM products WHERE supplier_id = ? ORDER BY rowid DESC`,
            [u.id]
          ).map(mapProductRow),
          orders: listOrdersForUser(u),
          deliveries: listDeliveriesForUser(u),
          notifications
        }
      });
    }

    res.json({ success: true, data: { villages, notifications } });
  });

  // ==========================================
  // 1. AUTHENTICATION & USERS
  // ==========================================
  app.post('/api/v1/auth/register', authLimiter, (req, res) => {
    const {
      name,
      email,
      phone,
      password,
      role,
      village,
      villageId,
      pan,
      bankAccount,
      ifsc,
      storeName,
      storeProofDoc,
      productName,
      productCategory,
      productPrice,
      productUnit,
      productStock,
      productImage,
      machineName,
      machineCategory,
      machinePricePerDay,
      machineProofDoc,
      machineImage,
      skills,
      workType,
      dailyRate,
      hourlyRate
    } = req.body || {};

    const cleanName = String(name || '').trim();
    const requestedRole = String(role || '').trim().toLowerCase();

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ success: false, message: 'Valid full name (min 2 characters) is required' });
    }
    if (requestedRole === 'admin') {
      return res.status(403).json({ success: false, message: 'Admin accounts cannot be created via public registration' });
    }
    if (!PUBLIC_REGISTER_ROLES.has(requestedRole)) {
      return res.status(400).json({ success: false, message: 'Role must be farmer, owner, worker, or supplier' });
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'A valid email address is required' });
    }
    if (!cleanPhone || cleanPhone.length < 8) {
      return res.status(400).json({ success: false, message: 'A valid mobile number is required' });
    }

    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      return res.status(400).json({ success: false, message: pwCheck.message });
    }

    const cleanMachineName = String(machineName || '').trim();
    const cleanMachineCategory = String(machineCategory || 'tractor').trim().toLowerCase();
    const cleanMachineProof = String(machineProofDoc || '').trim();
    const cleanMachineImg = machineImage ? String(machineImage).trim() : '';
    const parsedMachineRate = Number(machinePricePerDay) > 0 ? Number(machinePricePerDay) : 1500;
    const VALID_MACHINE_CATS = new Set(['tractor', 'harvester', 'tiller', 'sprayer', 'other']);

    const cleanStoreProof = String(storeProofDoc || machineProofDoc || '').trim();
    const cleanProdName = String(productName || '').trim();
    const cleanProdCategory = String(productCategory || 'Seeds').trim();
    const parsedProdPrice = Number(productPrice) > 0 ? Number(productPrice) : 500;
    const cleanProdUnit = String(productUnit || '25 kg Bag').trim();
    const parsedProdStock = Number.isInteger(Number(productStock)) && Number(productStock) >= 0 ? Number(productStock) : 25;
    const cleanProdImg = productImage ? String(productImage).trim() : '';
    const VALID_PROD_CATS = new Set(['Seeds', 'Fertilizers', 'Bio-pesticides', 'Tools', 'Other']);

    if (requestedRole === 'owner' && (!pan || !bankAccount || !ifsc)) {
      return res.status(400).json({ success: false, message: 'PAN, Bank Account, and IFSC are required for Equipment Owners' });
    }
    if (requestedRole === 'owner') {
      if (!cleanMachineName || cleanMachineName.length < 3) {
        return res.status(400).json({ success: false, message: 'Equipment Owners must register at least 1 actual machine (min 3 chars machine name)' });
      }
      if (!VALID_MACHINE_CATS.has(cleanMachineCategory)) {
        return res.status(400).json({ success: false, message: 'Invalid machine category for ownership proof' });
      }
      if ((!cleanMachineProof || cleanMachineProof.length < 4) && !cleanMachineImg) {
        return res.status(400).json({ success: false, message: 'Machine ownership proof (RC/Invoice/Serial reference or photo upload) is required to register as an owner' });
      }
    }
    if (requestedRole === 'supplier') {
      if (!String(storeName || '').trim()) {
        return res.status(400).json({ success: false, message: 'Store name is required for Suppliers' });
      }
      if (!cleanProdName || cleanProdName.length < 2) {
        return res.status(400).json({ success: false, message: 'Suppliers must list at least 1 supply item (Seeds, Fertilizers, Bio-pesticides, Tools, or Other)' });
      }
      if (!VALID_PROD_CATS.has(cleanProdCategory)) {
        return res.status(400).json({ success: false, message: 'Invalid supply category' });
      }
      if ((!cleanStoreProof || cleanStoreProof.length < 4) && !cleanProdImg) {
        return res.status(400).json({ success: false, message: 'Store license / dealer invoice / stock proof is required to register as a supplier' });
      }
    }

    const existing = queryOne(
      `SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND role = ?`,
      [cleanEmail, requestedRole]
    );
    if (existing) {
      return res.status(409).json({ success: false, message: 'An account with this email and role already exists' });
    }

    const resolvedVillageObj = findVillage(village || villageId || 'Village A');
    if (!resolvedVillageObj) {
      return res.status(400).json({ success: false, message: 'Invalid village selected' });
    }

    const verificationStatus = requestedRole === 'farmer' ? 'APPROVED' : 'PENDING';
    const userId = `usr_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
    const passHash = hashPassword(password);

    const parsedSkills = Array.isArray(skills)
      ? skills.map(s => String(s).trim()).filter(Boolean)
      : typeof skills === 'string'
        ? skills.split(',').map(s => s.trim()).filter(Boolean)
        : ['General Farm Work'];
    const resolvedDaily = Number(dailyRate) > 0 ? Number(dailyRate) : 600;
    const resolvedHourly = Number(hourlyRate) > 0 ? Number(hourlyRate) : 80;

    transaction(() => {
      run(
        `INSERT INTO users (
          id, name, email, phone, password_hash, role, village, status, verification_status,
          pan, bank_account, ifsc, store_name, machine_proof_doc, skills, daily_rate, hourly_rate, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          userId,
          cleanName,
          cleanEmail,
          cleanPhone,
          passHash,
          requestedRole,
          resolvedVillageObj.id,
          verificationStatus,
          pan ? String(pan).trim().toUpperCase() : null,
          bankAccount ? String(bankAccount).trim() : null,
          ifsc ? String(ifsc).trim().toUpperCase() : null,
          storeName ? String(storeName).trim() : null,
          requestedRole === 'owner'
            ? (cleanMachineProof || 'Uploaded Machine Proof Image')
            : requestedRole === 'supplier'
              ? (cleanStoreProof || 'Uploaded Store Proof Image')
              : null,
          requestedRole === 'worker' ? JSON.stringify(parsedSkills) : null,
          requestedRole === 'worker' ? resolvedDaily : null,
          requestedRole === 'worker' ? resolvedHourly : null
        ]
      );

      if (requestedRole === 'owner') {
        const ownMachId = `m_own_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
        const catFallbackMap = {
          tractor: 'assets/images/john_deere_tractor.jpg',
          harvester: 'assets/images/combine_harvester.jpg',
          tiller: 'assets/images/rotary_tiller.jpg',
          sprayer: 'assets/images/power_sprayer.jpg',
          other: 'assets/images/john_deere_tractor.jpg'
        };
        const resolvedImg = cleanMachineImg || catFallbackMap[cleanMachineCategory] || catFallbackMap.tractor;
        run(
          `INSERT INTO machinery (
            id, owner_id, owner_name, owner_verified, name, category, hp, fuel_type, year,
            price_per_day, rate_unit, village, operating_condition, rating, reviews,
            includes_operator, available, is_verified, verification_status, image, images, proof_doc, specs
          ) VALUES (?, ?, ?, 0, ?, ?, 'Utility Unit', 'Diesel', ?, ?, 'day', ?, 'Good', 5.0, 0, 1, 1, 0, 'PENDING', ?, ?, ?, '{}')`,
          [
            ownMachId,
            userId,
            cleanName,
            cleanMachineName,
            cleanMachineCategory,
            new Date().getFullYear(),
            parsedMachineRate,
            resolvedVillageObj.id,
            resolvedImg,
            JSON.stringify([resolvedImg]),
            cleanMachineProof || 'Uploaded Machine Photo Proof'
          ]
        );
      }

      if (requestedRole === 'supplier') {
        const initProdId = `p_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
        const prodImgMap = {
          Seeds: 'assets/images/product_seeds.svg',
          Fertilizers: 'assets/images/product_fertilizer.svg',
          'Bio-pesticides': 'assets/images/product_pesticide.svg',
          Tools: 'assets/images/product_paddy.svg',
          Other: 'assets/images/product_seeds.svg'
        };
        const resolvedProdImg = cleanProdImg || prodImgMap[cleanProdCategory] || prodImgMap.Seeds;
        run(
          `INSERT INTO products (
            id, supplier_id, name, category, description, price, unit, stock, seller, seller_verified, rating, status, image, proof_doc
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 4.8, 'ACTIVE', ?, ?)`,
          [
            initProdId,
            userId,
            cleanProdName,
            cleanProdCategory,
            `${cleanProdCategory} supply item`,
            parsedProdPrice,
            cleanProdUnit,
            parsedProdStock,
            String(storeName || cleanName).trim(),
            resolvedProdImg,
            cleanStoreProof || 'Uploaded Store Proof Image'
          ]
        );
      }

      if (requestedRole === 'worker') {
        const workerId = `w_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
        run(
          `INSERT INTO workers (
            id, user_id, name, skills, work_type, experience_years, daily_rate, hourly_rate,
            village, rating, completed_jobs, is_verified, available, image
          ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 5.0, 0, 0, 1, ?)`,
          [
            workerId,
            userId,
            cleanName,
            JSON.stringify(parsedSkills),
            String(workType || 'General Farm Work').trim(),
            resolvedDaily,
            resolvedHourly,
            resolvedVillageObj.id,
            'assets/images/worker_1.svg'
          ]
        );
      }

      addAuditLog({
        actorUserId: userId,
        actor: cleanName,
        action: `Registered new ${requestedRole} account (${verificationStatus})`,
        targetType: 'user',
        targetId: userId,
        afterState: { role: requestedRole, verificationStatus, village: resolvedVillageObj.id }
      });
    });

    const createdUser = mapUserRow(queryOne(`SELECT * FROM users WHERE id = ?`, [userId]), { includeSensitive: true });
    const token = createSignedToken(createdUser, config.jwtSecret, config.tokenTtlSeconds);
    res.status(201).json({ success: true, token, user: createdUser });
  });

  app.post('/api/v1/auth/login', authLimiter, (req, res) => {
    const { email, identifier, password, role } = req.body || {};
    const loginKey = String(email || identifier || '').trim().toLowerCase();

    if (!loginKey || !password) {
      return res.status(400).json({ success: false, message: 'Email/mobile and password are required' });
    }

    let row = null;
    if (role) {
      row = queryOne(
        `SELECT * FROM users WHERE (LOWER(email) = ? OR LOWER(COALESCE(phone, '')) = ?) AND role = ? LIMIT 1`,
        [loginKey, loginKey, String(role).trim().toLowerCase()]
      );
    } else {
      row = queryOne(
        `SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(COALESCE(phone, '')) = ? LIMIT 1`,
        [loginKey, loginKey]
      );
    }

    if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    if (row.status && row.status.toLowerCase() !== 'active') {
      return res.status(403).json({ success: false, message: 'Account is suspended or inactive' });
    }

    const user = mapUserRow(row, { includeSensitive: true });
    const token = createSignedToken(user, config.jwtSecret, config.tokenTtlSeconds);
    res.json({ success: true, token, user });
  });

  app.get('/api/v1/auth/me', authenticate, (req, res) => {
    res.json({ success: true, user: mapUserRow(req.userRow, { includeSensitive: true }) });
  });

  app.put('/api/v1/auth/profile', authenticate, (req, res) => {
    const existing = req.userRow;
    const { name, phone, village, villageId, storeName } = req.body || {};

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    if (!nextName || nextName.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters' });
    }

    const nextPhone = phone !== undefined ? String(phone).trim() : (existing.phone || '');
    if (nextPhone && nextPhone.length < 8) {
      return res.status(400).json({ success: false, message: 'Please enter a valid mobile number (min 8 digits)' });
    }

    let nextVillage = existing.village;
    if (village !== undefined || villageId !== undefined) {
      const resolved = findVillage(village || villageId);
      if (!resolved) {
        return res.status(400).json({ success: false, message: 'Invalid village selected' });
      }
      nextVillage = resolved.id;
    }

    let nextStoreName = existing.store_name;
    if (existing.role === 'supplier' && storeName !== undefined) {
      const cleanStore = String(storeName).trim();
      if (!cleanStore || cleanStore.length < 2) {
        return res.status(400).json({ success: false, message: 'Store name must be at least 2 characters' });
      }
      nextStoreName = cleanStore;
    }

    transaction(() => {
      run(
        `UPDATE users SET name = ?, phone = ?, village = ?, store_name = ? WHERE id = ?`,
        [nextName, nextPhone || null, nextVillage, nextStoreName || null, existing.id]
      );
      if (existing.role === 'owner') {
        run(`UPDATE machinery SET owner_name = ? WHERE owner_id = ?`, [nextName, existing.id]);
        run(`UPDATE bookings SET owner_name = ? WHERE owner_id = ?`, [nextName, existing.id]);
      } else if (existing.role === 'farmer') {
        run(`UPDATE bookings SET farmer_name = ? WHERE farmer_id = ?`, [nextName, existing.id]);
        run(`UPDATE orders SET farmer_name = ? WHERE farmer_id = ?`, [nextName, existing.id]);
        run(`UPDATE worker_hires SET farmer_name = ? WHERE farmer_id = ?`, [nextName, existing.id]);
      } else if (existing.role === 'worker') {
        run(`UPDATE workers SET name = ?, village = ? WHERE user_id = ?`, [nextName, nextVillage, existing.id]);
        run(`UPDATE worker_hires SET worker_name = ? WHERE worker_user_id = ?`, [nextName, existing.id]);
      } else if (existing.role === 'supplier') {
        run(`UPDATE products SET seller = ? WHERE supplier_id = ?`, [nextStoreName || nextName, existing.id]);
      }

      addAuditLog({
        actorUserId: existing.id,
        actor: nextName,
        action: 'Updated account profile settings',
        targetType: 'user',
        targetId: existing.id,
        beforeState: { name: existing.name, village: existing.village },
        afterState: { name: nextName, village: nextVillage }
      });
    });

    const updatedUser = mapUserRow(queryOne(`SELECT * FROM users WHERE id = ?`, [existing.id]), { includeSensitive: true });
    res.json({ success: true, message: 'Profile updated successfully', user: updatedUser });
  });

  app.put('/api/v1/auth/password', authenticate, (req, res) => {
    const existing = req.userRow;
    const { currentPassword, newPassword, confirmPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required' });
    }
    if (!verifyPassword(currentPassword, existing.password_hash)) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ success: false, message: 'New password must be different from your current password' });
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      return res.status(400).json({ success: false, message: pwCheck.message });
    }

    const newHash = hashPassword(newPassword);
    transaction(() => {
      run(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, existing.id]);
      addNotification({
        userId: existing.id,
        type: 'SECURITY',
        referenceType: 'user',
        referenceId: existing.id,
        text: 'Your account password was changed successfully.'
      });
      addAuditLog({
        actorUserId: existing.id,
        actor: existing.name,
        action: 'Changed account password',
        targetType: 'user',
        targetId: existing.id
      });
    });

    res.json({ success: true, message: 'Password updated successfully' });
  });

  app.get('/api/v1/users', authenticate, requireRole('admin'), (req, res) => {
    const { role, status } = req.query;
    const conditions = [];
    const params = [];

    if (role) {
      conditions.push(`role = ?`);
      params.push(role);
    }
    if (status) {
      conditions.push(`LOWER(status) = LOWER(?)`);
      params.push(status);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const results = queryAll(`SELECT * FROM users ${whereClause} ORDER BY rowid ASC`, params)
      .map(u => mapUserRow(u, { includeSensitive: false }));
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  // ==========================================
  // 2. ADMIN VERIFICATION SYSTEM
  // ==========================================
  app.get('/api/v1/admin/verification', authenticate, requireRole('admin'), (req, res) => {
    const results = queryAll(
      `SELECT * FROM users WHERE role NOT IN ('farmer', 'admin') ORDER BY rowid ASC`
    ).map(u => mapUserRow(u, { includeSensitive: false }));
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.put('/api/v1/admin/verification/:id/approve', authenticate, requireRole('admin'), (req, res) => {
    const { id } = req.params;
    const existing = queryOne(`SELECT * FROM users WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ success: false, message: 'User not found' });

    transaction(() => {
      run(`UPDATE users SET verification_status = 'APPROVED', rejection_reason = NULL WHERE id = ?`, [id]);
      run(`UPDATE machinery SET owner_verified = 1, is_verified = 1, verification_status = 'APPROVED' WHERE owner_id = ?`, [id]);
      run(`UPDATE workers SET is_verified = 1 WHERE user_id = ?`, [id]);
      run(`UPDATE products SET seller_verified = 1 WHERE supplier_id = ?`, [id]);

      addNotification({
        userId: id,
        type: 'VERIFICATION',
        referenceType: 'user',
        referenceId: id,
        text: `Your ${existing.role} account verification has been APPROVED by Admin.`
      });
      addAuditLog({
        actorUserId: req.userRow.id,
        actor: req.userRow.name,
        action: `Approved verification for ${existing.name} (${existing.role})`,
        targetType: 'user',
        targetId: id,
        beforeState: { verificationStatus: existing.verification_status },
        afterState: { verificationStatus: 'APPROVED' }
      });
    });

    const user = mapUserRow(queryOne(`SELECT * FROM users WHERE id = ?`, [id]), { includeSensitive: false });
    res.json({ success: true, message: 'User verification approved', user });
  });

  app.put('/api/v1/admin/verification/:id/reject', authenticate, requireRole('admin'), (req, res) => {
    const { id } = req.params;
    const { rejectionReason, status } = req.body || {};
    const existing = queryOne(`SELECT * FROM users WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ success: false, message: 'User not found' });
    if (existing.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Cannot suspend or reject an admin user via verification queue' });
    }

    const nextStatus = String(status || 'REJECTED').toUpperCase();
    if (!['REJECTED', 'SUSPENDED'].includes(nextStatus)) {
      return res.status(400).json({ success: false, message: 'Status must be REJECTED or SUSPENDED' });
    }
    const cleanReason = String(rejectionReason || '').trim() || 'Verification declined by administrator';

    transaction(() => {
      run(
        `UPDATE users SET verification_status = ?, rejection_reason = ? WHERE id = ?`,
        [nextStatus, cleanReason, id]
      );
      run(`UPDATE machinery SET owner_verified = 0, is_verified = 0, verification_status = 'REJECTED' WHERE owner_id = ?`, [id]);
      run(`UPDATE workers SET is_verified = 0 WHERE user_id = ?`, [id]);
      run(`UPDATE products SET seller_verified = 0 WHERE supplier_id = ?`, [id]);

      addNotification({
        userId: id,
        type: 'VERIFICATION',
        referenceType: 'user',
        referenceId: id,
        text: `Your account verification status was set to ${nextStatus}: ${cleanReason}`
      });
      addAuditLog({
        actorUserId: req.userRow.id,
        actor: req.userRow.name,
        action: `Set verification status of ${existing.name} to ${nextStatus}`,
        targetType: 'user',
        targetId: id,
        beforeState: { verificationStatus: existing.verification_status },
        afterState: { verificationStatus: nextStatus, rejectionReason: cleanReason }
      });
    });

    const user = mapUserRow(queryOne(`SELECT * FROM users WHERE id = ?`, [id]), { includeSensitive: false });
    res.json({ success: true, message: `User verification set to ${nextStatus}`, user });
  });

  app.put('/api/v1/admin/machinery/:id/verification', authenticate, requireRole('admin'), (req, res) => {
    const updated = reviewMachineryVerification({
      machineryId: req.params.id,
      actingUser: req.userRow,
      status: req.body?.status,
      note: req.body?.note || req.body?.reason
    });
    res.json({ success: true, message: `Machinery status updated to ${updated.verificationStatus}`, data: updated });
  });

  app.put('/api/v1/admin/products/:id/verification', authenticate, requireRole('admin'), (req, res) => {
    const updated = reviewProductVerification({
      productId: req.params.id,
      actingUser: req.userRow,
      status: req.body?.status,
      note: req.body?.note || req.body?.reason
    });
    res.json({ success: true, message: `Product verification updated to ${req.body?.status || 'UPDATED'}`, data: updated });
  });

  // ==========================================
  // 3. MACHINERY MARKETPLACE & GEOLOCATION
  // ==========================================
  app.get('/api/v1/machinery', optionalAuth, (req, res) => {
    const { category, village, villageId, maxDistance, mine } = req.query;
    const conditions = [];
    const params = [];

    if (mine === 'true' && req.userRow) {
      conditions.push(`owner_id = ?`);
      params.push(req.userRow.id);
    } else if (!req.userRow || req.userRow.role !== 'admin') {
      conditions.push(`available = 1 AND is_verified = 1`);
    }

    if (category && category !== 'all') {
      conditions.push(`LOWER(category) = LOWER(?)`);
      params.push(category);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    let results = queryAll(`SELECT * FROM machinery ${where} ORDER BY rowid DESC`, params).map(mapMachineryRow);

    const originRef = village || villageId;
    if (originRef) {
      const originVillage = findVillage(originRef);
      if (originVillage) {
        results = results.map(m => {
          const itemVillage = findVillage(m.village || m.villageId);
          const distanceKm = itemVillage
            ? calculateHaversineDistance(originVillage.lat, originVillage.lng, itemVillage.lat, itemVillage.lng)
            : 0;
          const transitHours = estimateTransitTimeHours(distanceKm);
          return {
            ...m,
            distanceKm,
            distanceType: 'straight-line-haversine',
            transitHours
          };
        });

        if (maxDistance) {
          results = results.filter(m => m.distanceKm <= parseFloat(maxDistance));
        }
      }
    }

    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.post('/api/v1/machinery', authenticate, requireRole('owner', 'admin'), (req, res) => {
    const created = createMachinery({ ownerUser: req.userRow, body: req.body });
    res.status(201).json({ success: true, data: created });
  });

  app.put('/api/v1/machinery/:id', authenticate, requireRole('owner', 'admin'), (req, res) => {
    const updated = updateMachinery({ machineryId: req.params.id, actingUser: req.userRow, updates: req.body });
    res.json({ success: true, data: updated });
  });

  app.delete('/api/v1/machinery/:id', authenticate, requireRole('owner', 'admin'), (req, res) => {
    const result = deleteMachinery({ machineryId: req.params.id, actingUser: req.userRow });
    res.json({ success: true, ...result });
  });

  app.get('/api/v1/machinery/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'machinery', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  // ==========================================
  // 4. WORKERS MARKETPLACE
  // ==========================================
  app.get('/api/v1/workers', optionalAuth, (req, res) => {
    const { skill } = req.query;
    const isAdmin = req.userRow?.role === 'admin';
    let results = isAdmin
      ? queryAll(`SELECT * FROM workers ORDER BY rowid ASC`).map(mapWorkerRow)
      : queryAll(`SELECT * FROM workers WHERE is_verified = 1 OR user_id = ? ORDER BY rowid ASC`, [req.userRow?.id || '']).map(mapWorkerRow);

    if (skill && skill !== 'all') {
      results = results.filter(w =>
        w.skills.some(s => s.toLowerCase().includes(String(skill).toLowerCase()))
      );
    }
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.put('/api/v1/workers/:id/availability', authenticate, requireRole('worker', 'admin'), (req, res) => {
    const updated = updateWorkerProfile({
      workerIdOrUserId: req.params.id,
      actingUser: req.userRow,
      updates: req.body || {}
    });
    res.json({ success: true, data: updated });
  });

  app.put('/api/v1/workers/:id', authenticate, requireRole('worker', 'admin'), (req, res) => {
    const updated = updateWorkerProfile({
      workerIdOrUserId: req.params.id,
      actingUser: req.userRow,
      updates: req.body || {}
    });
    res.json({ success: true, data: updated });
  });

  app.get('/api/v1/workers/hires', authenticate, (req, res) => {
    const u = req.userRow;
    let rows = [];
    if (u.role === 'admin') {
      rows = queryAll(`SELECT * FROM worker_hires ORDER BY created_at DESC, rowid DESC`);
    } else if (u.role === 'farmer') {
      rows = queryAll(`SELECT * FROM worker_hires WHERE farmer_id = ? ORDER BY created_at DESC, rowid DESC`, [u.id]);
    } else if (u.role === 'worker') {
      rows = queryAll(`SELECT * FROM worker_hires WHERE worker_user_id = ? ORDER BY created_at DESC, rowid DESC`, [u.id]);
    }
    res.json({ success: true, count: rows.length, data: rows.map(mapHireRow) });
  });

  app.post('/api/v1/workers/hire', authenticate, requireRole('farmer'), (req, res) => {
    const { workerId, startDate, endDate, date, workType, location } = req.body || {};
    const hire = createWorkerHire({
      farmerUser: req.userRow,
      workerId,
      startDate,
      endDate,
      date,
      workType,
      location
    });
    res.status(201).json({ success: true, data: hire });
  });

  app.put('/api/v1/workers/hire/:id/status', authenticate, (req, res) => {
    const { status, reason } = req.body || {};
    const hire = transitionWorkerHireStatus({
      hireId: req.params.id,
      nextStatusRaw: status,
      actingUser: req.userRow,
      reason
    });
    res.json({ success: true, data: hire });
  });

  app.post('/api/v1/workers/hire/:id/dispute', authenticate, (req, res) => {
    const { reason } = req.body || {};
    const dispute = createWorkerHireDispute({
      hireId: req.params.id,
      actingUser: req.userRow,
      reason
    });
    res.status(201).json({ success: true, data: dispute });
  });

  // ==========================================
  // 5. SUPPLIERS & STORE PRODUCTS + ORDERS
  // ==========================================
  app.get('/api/v1/products', optionalAuth, (req, res) => {
    const { category, mine } = req.query;
    const conditions = [];
    const params = [];

    if (mine === 'true' && req.userRow) {
      conditions.push(`supplier_id = ?`);
      params.push(req.userRow.id);
    } else if (!req.userRow || req.userRow.role !== 'admin') {
      conditions.push(`status = 'ACTIVE' AND seller_verified = 1`);
    }

    if (category && category !== 'all') {
      conditions.push(`LOWER(category) = LOWER(?)`);
      params.push(category);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const results = queryAll(`SELECT * FROM products ${where} ORDER BY rowid DESC`, params).map(mapProductRow);
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.post('/api/v1/products', authenticate, requireRole('supplier', 'admin'), (req, res) => {
    if (Array.isArray(req.body?.items)) {
      const createdList = createProductsBatch({ supplierUser: req.userRow, items: req.body.items });
      return res.status(201).json({ success: true, count: createdList.length, data: createdList });
    }
    const created = createProduct({ supplierUser: req.userRow, body: req.body });
    res.status(201).json({ success: true, data: created });
  });

  app.put('/api/v1/products/:id', authenticate, requireRole('supplier', 'admin'), (req, res) => {
    const updated = updateProduct({ productId: req.params.id, actingUser: req.userRow, updates: req.body });
    res.json({ success: true, data: updated });
  });

  app.delete('/api/v1/products/:id', authenticate, requireRole('supplier', 'admin'), (req, res) => {
    const result = deleteProduct({ productId: req.params.id, actingUser: req.userRow });
    res.json({ success: true, ...result });
  });

  app.get('/api/v1/orders', authenticate, (req, res) => {
    const results = listOrdersForUser(req.userRow);
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.post('/api/v1/orders', authenticate, requireRole('farmer'), (req, res) => {
    const { items, deliveryAddress } = req.body || {};
    const newOrder = createOrder({
      farmerUser: req.userRow,
      items,
      deliveryAddress
    });
    const updatedProducts = queryAll(`SELECT * FROM products WHERE status = 'ACTIVE' ORDER BY rowid DESC`).map(mapProductRow);
    res.status(201).json({ success: true, data: newOrder, products: updatedProducts });
  });

  app.put('/api/v1/orders/:id/status', authenticate, (req, res) => {
    const { status, reason } = req.body || {};
    const order = transitionOrderStatus({
      orderId: req.params.id,
      nextStatusRaw: status,
      actingUser: req.userRow,
      reason
    });
    res.json({ success: true, data: order });
  });

  // ==========================================
  // 6. BOOKINGS, STATUS MACHINE & SIMULATED ESCROW
  // ==========================================
  app.get('/api/v1/bookings', authenticate, (req, res) => {
    const u = req.userRow;
    let rows = [];
    if (u.role === 'admin') {
      rows = queryAll(`SELECT * FROM bookings ORDER BY created_at DESC, rowid DESC`);
    } else if (u.role === 'farmer') {
      rows = queryAll(`SELECT * FROM bookings WHERE farmer_id = ? ORDER BY created_at DESC, rowid DESC`, [u.id]);
    } else if (u.role === 'owner') {
      rows = queryAll(`SELECT * FROM bookings WHERE owner_id = ? ORDER BY created_at DESC, rowid DESC`, [u.id]);
    }
    res.json({ success: true, count: rows.length, data: rows.map(mapBookingRow) });
  });

  app.post('/api/v1/bookings', authenticate, requireRole('farmer'), (req, res) => {
    const { machineryId, startDate, endDate, includeOperator, farmLocation } = req.body || {};
    const created = createBooking({
      farmerUser: req.userRow,
      machineryId,
      startDate,
      endDate,
      includeOperator,
      farmLocation
    });
    res.status(201).json({ success: true, data: created });
  });

  app.put('/api/v1/bookings/:id/status', authenticate, (req, res) => {
    const { status, reason } = req.body || {};
    const booking = transitionBookingStatus({
      bookingId: req.params.id,
      nextStatusRaw: status,
      actingUser: req.userRow,
      reason
    });
    res.json({ success: true, data: booking });
  });

  app.post('/api/v1/bookings/:id/dispute', authenticate, (req, res) => {
    const { reason } = req.body || {};
    const dispute = createBookingDispute({
      bookingId: req.params.id,
      actingUser: req.userRow,
      reason
    });
    res.status(201).json({ success: true, data: dispute });
  });

  app.get('/api/v1/disputes', authenticate, (req, res) => {
    const results = listDisputesForUser(req.userRow);
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.put('/api/v1/admin/disputes/:id/resolve', authenticate, requireRole('admin'), (req, res) => {
    const { resolution, status } = req.body || {};
    const dispute = resolveDispute({
      disputeId: req.params.id,
      adminUser: req.userRow,
      resolution,
      nextStatus: status || 'RESOLVED'
    });
    res.json({ success: true, data: dispute });
  });

  // ==========================================
  // 7. USER-SCOPED NOTIFICATIONS & ADMIN ANALYTICS
  // ==========================================
  app.get('/api/v1/notifications', authenticate, (req, res) => {
    const results = queryAll(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC`,
      [req.userRow.id]
    ).map(mapNotificationRow);
    res.json({ success: true, count: results.length, data: results });
  });

  app.get('/api/v1/workers/:id/booked-slots', optionalAuth, (req, res) => {
    const slots = listBookedSlots({ targetType: 'worker_hire', targetId: req.params.id });
    res.json({ success: true, count: slots.length, data: slots });
  });

  app.put('/api/v1/notifications/:id/read', authenticate, (req, res) => {
    const notifId = parseInt(req.params.id, 10);
    if (!Number.isInteger(notifId)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID' });
    }
    const notif = queryOne(`SELECT * FROM notifications WHERE id = ?`, [notifId]);
    if (!notif) return res.status(404).json({ success: false, message: 'Notification not found' });
    if (notif.user_id !== req.userRow.id && req.userRow.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot modify another user notification' });
    }
    run(`UPDATE notifications SET is_read = 1 WHERE id = ?`, [notifId]);
    res.json({ success: true, data: mapNotificationRow(queryOne(`SELECT * FROM notifications WHERE id = ?`, [notifId])) });
  });

  app.delete('/api/v1/notifications', authenticate, (req, res) => {
    run(`DELETE FROM notifications WHERE user_id = ?`, [req.userRow.id]);
    res.json({ success: true, message: 'Your notifications were cleared' });
  });

  // ==========================================
  // 7B. TWO-WAY REVIEWS & RATINGS
  // ==========================================
  app.get('/api/v1/reviews', optionalAuth, (req, res) => {
    const { targetType, targetId, machineryId, workerId } = req.query;
    const conds = [];
    const params = [];
    if (targetType) {
      conds.push(`target_type = ?`);
      params.push(targetType);
    }
    if (targetId) {
      conds.push(`target_id = ?`);
      params.push(targetId);
    }
    if (machineryId) {
      conds.push(`machinery_id = ?`);
      params.push(machineryId);
    }
    if (workerId) {
      conds.push(`worker_id = ?`);
      params.push(workerId);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = queryAll(`SELECT * FROM reviews ${where} ORDER BY created_at DESC, rowid DESC`, params).map(mapReviewRow);
    res.json({ success: true, count: rows.length, data: rows });
  });

  app.post('/api/v1/reviews', authenticate, (req, res) => {
    const review = submitReview({
      actingUser: req.userRow,
      ...(req.body || {})
    });
    res.status(201).json({ success: true, data: review });
  });

  // ==========================================
  // 7C. DELIVERIES & LOGISTICS TRACKING
  // ==========================================
  app.get('/api/v1/deliveries', authenticate, (req, res) => {
    const rows = listDeliveriesForUser(req.userRow);
    res.json({ success: true, count: rows.length, data: rows });
  });

  app.put('/api/v1/deliveries/:id', authenticate, requireRole('supplier', 'owner', 'admin'), (req, res) => {
    const updated = updateDeliveryTracking({
      deliveryId: req.params.id,
      actingUser: req.userRow,
      updates: req.body || {}
    });
    res.json({ success: true, data: updated });
  });

  app.get('/api/v1/admin/analytics', authenticate, requireRole('admin'), (req, res) => {
    const bookingAgg = queryOne(
      `SELECT COALESCE(SUM(gross_amount), 0) AS vol, COALESCE(SUM(commission_fee), 0) AS comm FROM bookings WHERE status NOT IN ('CANCELLED', 'DECLINED')`
    );
    const orderAgg = queryOne(
      `SELECT COALESCE(SUM(total_amount), 0) AS vol FROM orders WHERE status != 'CANCELLED'`
    );
    const activeCount = queryOne(
      `SELECT COUNT(*) AS cnt FROM bookings WHERE UPPER(status) IN ('CONFIRMED', 'IN_TRANSIT', 'WORKING', 'PAYMENT_CONFIRMED')`
    );
    const usersCount = queryOne(`SELECT COUNT(*) AS cnt FROM users`);
    const pendingCount = queryOne(`SELECT COUNT(*) AS cnt FROM users WHERE verification_status = 'PENDING'`);
    const openDisputes = queryOne(`SELECT COUNT(*) AS cnt FROM disputes WHERE status IN ('OPEN', 'UNDER_REVIEW')`);
    const auditLogs = queryAll(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 30`).map(mapAuditLogRow);

    res.json({
      success: true,
      data: {
        totalVolume: (bookingAgg?.vol || 0) + (orderAgg?.vol || 0),
        totalCommission: bookingAgg?.comm || 0,
        activeBookings: activeCount?.cnt || 0,
        totalUsers: usersCount?.cnt || 0,
        pendingVerifications: pendingCount?.cnt || 0,
        openDisputes: openDisputes?.cnt || 0,
        auditLogs
      }
    });
  });

  app.get('/api/v1/admin/db-tables', authenticate, requireRole('admin'), (req, res) => {
    const allowedTables = [
      'users',
      'machinery',
      'workers',
      'products',
      'bookings',
      'orders',
      'order_items',
      'deliveries',
      'worker_hires',
      'payment_transactions',
      'disputes',
      'villages',
      'notifications',
      'reviews',
      'audit_logs'
    ];

    const tables = {};
    for (const tbl of allowedTables) {
      const rows = queryAll(`SELECT * FROM "${tbl}" ORDER BY rowid DESC`);
      tables[tbl] = tbl === 'users'
        ? rows.map(({ password_hash, ...safeRow }) => safeRow)
        : rows;
    }

    res.json({
      success: true,
      database: 'SQLite',
      tables
    });
  });

  // Centralized error handler
  app.use((err, req, res, next) => {
    const status = err.statusCode || 500;
    if (status >= 500) {
      console.error('❌ Unhandled server error:', err);
    }
    res.status(status).json({
      success: false,
      message: status >= 500 ? 'Internal server error' : err.message
    });
  });

  return app;
}
