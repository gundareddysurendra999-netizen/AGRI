import {
  queryOne,
  run,
  transaction,
  mapWorkerRow,
  mapHireRow
} from '../db/database.js';
import {
  addAuditLog,
  addNotification,
  calculateDaysInclusive,
  createHttpError,
  findVillage,
  isValidIsoDate
} from './auditService.js';

export const ALLOWED_HIRE_TRANSITIONS = {
  REQUESTED: ['ACCEPTED', 'DECLINED', 'CANCELLED'],
  ACCEPTED: ['IN_PROGRESS', 'WORKER_COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['WORKER_COMPLETED', 'COMPLETED', 'CANCELLED'],
  WORKER_COMPLETED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  DECLINED: []
};

export function updateWorkerProfile({ workerIdOrUserId, actingUser, updates = {} }) {
  const existing = queryOne(
    `SELECT * FROM workers WHERE id = ? OR user_id = ? LIMIT 1`,
    [workerIdOrUserId, workerIdOrUserId]
  );
  if (!existing) {
    throw createHttpError(404, 'Worker profile not found');
  }

  const isOwner = existing.user_id === actingUser.id;
  const isAdmin = actingUser.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw createHttpError(403, 'Forbidden: you can only update your own worker profile');
  }

  const nextAvailable =
    typeof updates.available === 'boolean'
      ? (updates.available ? 1 : 0)
      : existing.available;

  let nextSkillsJson = existing.skills;
  if (updates.skills !== undefined) {
    const arr = Array.isArray(updates.skills)
      ? updates.skills.map(s => String(s).trim()).filter(Boolean)
      : String(updates.skills).split(',').map(s => s.trim()).filter(Boolean);
    if (arr.length === 0) {
      throw createHttpError(400, 'At least one skill is required');
    }
    nextSkillsJson = JSON.stringify(arr);
  }

  const nextWorkType =
    updates.workType !== undefined ? String(updates.workType).trim() : existing.work_type;
  if (!nextWorkType) {
    throw createHttpError(400, 'Work type cannot be empty');
  }

  const nextDailyRate =
    updates.dailyRate !== undefined ? Number(updates.dailyRate) : existing.daily_rate;
  const nextHourlyRate =
    updates.hourlyRate !== undefined ? Number(updates.hourlyRate) : existing.hourly_rate;
  if (!Number.isFinite(nextDailyRate) || nextDailyRate <= 0) {
    throw createHttpError(400, 'Daily rate must be greater than 0');
  }
  if (!Number.isFinite(nextHourlyRate) || nextHourlyRate <= 0) {
    throw createHttpError(400, 'Hourly rate must be greater than 0');
  }

  let nextVillage = existing.village;
  if (updates.village || updates.villageId) {
    const v = findVillage(updates.village || updates.villageId);
    if (!v) throw createHttpError(400, 'Invalid village selected');
    nextVillage = v.id;
  }

  const nextStart = updates.availabilityStart !== undefined
    ? (updates.availabilityStart || null)
    : existing.availability_start;
  const nextEnd = updates.availabilityEnd !== undefined
    ? (updates.availabilityEnd || null)
    : existing.availability_end;

  if (nextStart && !isValidIsoDate(nextStart)) {
    throw createHttpError(400, 'Invalid availabilityStart date (expected YYYY-MM-DD)');
  }
  if (nextEnd && !isValidIsoDate(nextEnd)) {
    throw createHttpError(400, 'Invalid availabilityEnd date (expected YYYY-MM-DD)');
  }
  if (nextStart && nextEnd && nextEnd < nextStart) {
    throw createHttpError(400, 'availabilityEnd must be on or after availabilityStart');
  }

  transaction(() => {
    run(
      `UPDATE workers
       SET available = ?, skills = ?, work_type = ?, daily_rate = ?, hourly_rate = ?,
           village = ?, availability_start = ?, availability_end = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [
        nextAvailable,
        nextSkillsJson,
        nextWorkType,
        nextDailyRate,
        nextHourlyRate,
        nextVillage,
        nextStart,
        nextEnd,
        existing.id
      ]
    );
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated worker profile (${existing.name}) — ${nextAvailable ? 'Available for Hire' : 'Off-Duty'}`,
      targetType: 'worker',
      targetId: existing.id,
      beforeState: { available: Boolean(existing.available), dailyRate: existing.daily_rate },
      afterState: { available: Boolean(nextAvailable), dailyRate: nextDailyRate }
    });
  });

  return mapWorkerRow(queryOne(`SELECT * FROM workers WHERE id = ?`, [existing.id]));
}

export function createWorkerHire({
  farmerUser,
  workerId,
  startDate,
  endDate,
  date,
  workType = 'General Farm Work',
  location = ''
}) {
  if (!farmerUser || farmerUser.role !== 'farmer') {
    throw createHttpError(403, 'Only farmers can send worker hire requests');
  }
  if (!workerId) {
    throw createHttpError(400, 'workerId is required');
  }

  const effectiveStart = startDate || date;
  const effectiveEnd = endDate || effectiveStart;
  const days = calculateDaysInclusive(effectiveStart, effectiveEnd);
  if (days === null) {
    throw createHttpError(400, 'Valid startDate and endDate (YYYY-MM-DD) are required');
  }

  const worker = queryOne(`SELECT * FROM workers WHERE id = ?`, [workerId]);
  if (!worker) {
    throw createHttpError(404, 'Worker not found');
  }
  if (worker.user_id === farmerUser.id) {
    throw createHttpError(403, 'You cannot hire yourself');
  }
  if (!worker.is_verified || !worker.available) {
    throw createHttpError(409, 'Worker is currently off-duty or unverified');
  }
  if (worker.availability_start && effectiveStart < worker.availability_start) {
    throw createHttpError(400, `Worker is only available starting ${worker.availability_start}`);
  }
  if (worker.availability_end && effectiveEnd > worker.availability_end) {
    throw createHttpError(400, `Worker is only available until ${worker.availability_end}`);
  }

  const cleanWorkType = String(workType || '').trim() || worker.work_type || 'General Farm Work';
  const cleanLocation = String(location || '').trim() || farmerUser.village || 'Farm Field';
  const totalAmount = worker.daily_rate * days;
  const hireId = `WRK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    const conflict = queryOne(
      `SELECT id, start_date, end_date FROM worker_hires
       WHERE worker_id = ?
         AND UPPER(status) NOT IN ('CANCELLED', 'DECLINED')
         AND ? <= end_date
         AND ? >= start_date
       LIMIT 1`,
      [worker.id, effectiveStart, effectiveEnd]
    );
    if (conflict) {
      throw createHttpError(
        409,
        `Double-Hiring Conflict: ${worker.name} is already booked from ${conflict.start_date} to ${conflict.end_date}`
      );
    }

    run(
      `INSERT INTO worker_hires (
        id, worker_id, worker_user_id, worker_name, farmer_id, farmer_name, work_type,
        location, daily_rate, start_date, end_date, days, total_amount, date, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED')`,
      [
        hireId,
        worker.id,
        worker.user_id,
        worker.name,
        farmerUser.id,
        farmerUser.name,
        cleanWorkType,
        cleanLocation,
        worker.daily_rate,
        effectiveStart,
        effectiveEnd,
        days,
        totalAmount,
        effectiveStart
      ]
    );

    run(
      `INSERT INTO payment_transactions (
        id, reference_type, reference_id, payer_id, payee_id, gross_amount, platform_fee, net_payout, mode, status, notes
      ) VALUES (?, 'worker_hire', ?, ?, ?, ?, 0, ?, 'SIMULATED', 'SIMULATED_PENDING', ?)`,
      [
        `TXN_${hireId}`,
        hireId,
        farmerUser.id,
        worker.user_id,
        totalAmount,
        totalAmount,
        'Simulated worker wage arrangement (0% fee)'
      ]
    );

    addNotification({
      userId: farmerUser.id,
      type: 'WORKER_HIRE',
      referenceType: 'worker_hire',
      referenceId: hireId,
      text: `Hire request ${hireId} sent to ${worker.name} for ${effectiveStart} to ${effectiveEnd}.`
    });
    addNotification({
      userId: worker.user_id,
      type: 'WORKER_HIRE',
      referenceType: 'worker_hire',
      referenceId: hireId,
      text: `New work request ${hireId} from ${farmerUser.name} (${cleanWorkType}, ₹${worker.daily_rate}/day).`
    });

    addAuditLog({
      actorUserId: farmerUser.id,
      actor: farmerUser.name,
      action: `Created worker hire ${hireId} for ${worker.name} (${effectiveStart} to ${effectiveEnd})`,
      targetType: 'worker_hire',
      targetId: hireId,
      afterState: { status: 'REQUESTED', startDate: effectiveStart, endDate: effectiveEnd }
    });
  });

  return mapHireRow(queryOne(`SELECT * FROM worker_hires WHERE id = ?`, [hireId]));
}

export function transitionWorkerHireStatus({ hireId, nextStatusRaw, actingUser, reason = '' }) {
  const existing = queryOne(`SELECT * FROM worker_hires WHERE id = ?`, [hireId]);
  if (!existing) {
    throw createHttpError(404, 'Hire request not found');
  }

  const nextStatus = String(nextStatusRaw || '').trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_HIRE_TRANSITIONS, nextStatus)) {
    throw createHttpError(400, `Invalid worker hire status: ${nextStatusRaw}`);
  }

  const currentStatus = String(existing.status).toUpperCase();
  const allowedNext = ALLOWED_HIRE_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw createHttpError(400, `Invalid hire transition from ${currentStatus} to ${nextStatus}`);
  }

  const isFarmer = actingUser.id === existing.farmer_id;
  const isWorker = actingUser.id === existing.worker_user_id;
  const isAdmin = actingUser.role === 'admin';

  if (!isFarmer && !isWorker && !isAdmin) {
    throw createHttpError(403, 'Forbidden: you are not a party to this hire request');
  }

  if (['ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'WORKER_COMPLETED'].includes(nextStatus) && !isWorker && !isAdmin) {
    throw createHttpError(403, `Only the hired worker or admin can mark hire as ${nextStatus}`);
  }
  if (nextStatus === 'COMPLETED' && !isFarmer && !isAdmin) {
    throw createHttpError(403, 'Only the hiring farmer or admin can confirm final job completion');
  }
  if (nextStatus === 'CANCELLED' && currentStatus === 'REQUESTED' && !isFarmer && !isAdmin) {
    throw createHttpError(403, 'Only the hiring farmer or admin can cancel a pending hire request');
  }

  const workerConfirmed = nextStatus === 'WORKER_COMPLETED' || nextStatus === 'COMPLETED'
    ? (isWorker || isAdmin || existing.worker_confirmed ? 1 : existing.worker_confirmed)
    : existing.worker_confirmed;
  const farmerConfirmed = nextStatus === 'COMPLETED' ? 1 : existing.farmer_confirmed;
  const cleanReason = String(reason || '').trim() || null;

  transaction(() => {
    run(
      `UPDATE worker_hires
       SET status = ?, worker_confirmed = ?, farmer_confirmed = ?,
           cancellation_reason = COALESCE(?, cancellation_reason), updated_at = datetime('now')
       WHERE id = ?`,
      [nextStatus, workerConfirmed, farmerConfirmed, cleanReason, hireId]
    );

    if (nextStatus === 'COMPLETED') {
      run(`UPDATE workers SET completed_jobs = completed_jobs + 1 WHERE id = ?`, [existing.worker_id]);
      run(
        `UPDATE payment_transactions SET status = 'SIMULATED_RELEASED', updated_at = datetime('now')
         WHERE reference_type = 'worker_hire' AND reference_id = ?`,
        [hireId]
      );
    } else if (nextStatus === 'CANCELLED' || nextStatus === 'DECLINED') {
      run(
        `UPDATE payment_transactions SET status = 'SIMULATED_REFUNDED', updated_at = datetime('now')
         WHERE reference_type = 'worker_hire' AND reference_id = ?`,
        [hireId]
      );
    }

    addNotification({
      userId: existing.farmer_id,
      type: 'WORKER_HIRE',
      referenceType: 'worker_hire',
      referenceId: hireId,
      text: `Worker hire ${hireId} (${existing.worker_name}) updated to ${nextStatus}.`
    });
    addNotification({
      userId: existing.worker_user_id,
      type: 'WORKER_HIRE',
      referenceType: 'worker_hire',
      referenceId: hireId,
      text: `Work request ${hireId} updated to ${nextStatus} by ${actingUser.name}.`
    });

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated worker hire ${hireId} from ${currentStatus} to ${nextStatus}`,
      targetType: 'worker_hire',
      targetId: hireId,
      beforeState: { status: currentStatus },
      afterState: { status: nextStatus, reason: cleanReason }
    });
  });

  return mapHireRow(queryOne(`SELECT * FROM worker_hires WHERE id = ?`, [hireId]));
}
