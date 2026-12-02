import { queryAll, queryOne, run } from '../db/database.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'token',
  'jwt',
  'secret',
  'bank_account',
  'bankAccount',
  'pan',
  'ifsc'
]);

export const nowTimeLabel = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function redactSensitiveFields(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redactSensitiveFields);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    out[k] = typeof v === 'object' && v !== null ? redactSensitiveFields(v) : v;
  }
  return out;
}

export function addAuditLog({
  actorUserId = null,
  actor = 'System',
  action,
  targetType = null,
  targetId = null,
  beforeState = null,
  afterState = null
}) {
  const safeBefore = beforeState ? JSON.stringify(redactSensitiveFields(beforeState)) : null;
  const safeAfter = afterState ? JSON.stringify(redactSensitiveFields(afterState)) : null;
  run(
    `INSERT INTO audit_logs (
      timestamp, actor_user_id, actor, action, target_type, target_id, before_state, after_state
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [nowTimeLabel(), actorUserId, actor, action, targetType, targetId, safeBefore, safeAfter]
  );
}

export function addNotification({
  userId,
  type = 'INFO',
  referenceType = null,
  referenceId = null,
  text,
  time = 'Just now'
}) {
  if (!userId || !text) return;
  run(
    `INSERT INTO notifications (user_id, type, reference_type, reference_id, text, time)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, type, referenceType, referenceId, text, time]
  );
}

export function notifyAdmins({ type = 'ADMIN', referenceType = null, referenceId = null, text }) {
  const admins = queryAll(`SELECT id FROM users WHERE role = 'admin' AND LOWER(status) = 'active'`);
  for (const admin of admins) {
    addNotification({ userId: admin.id, type, referenceType, referenceId, text });
  }
}

export function findVillage(vRef) {
  if (!vRef) return null;
  return queryOne(
    `SELECT * FROM villages WHERE id = ? OR code = ? OR LOWER(name) = LOWER(?) LIMIT 1`,
    [vRef, vRef, String(vRef)]
  );
}

export function isValidIsoDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function calculateDaysInclusive(startDate, endDate) {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return null;
  }
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  if (e < s) return null;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

export function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}
