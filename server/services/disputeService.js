import { queryAll, queryOne, run, transaction, mapDisputeRow } from '../db/database.js';
import { addAuditLog, addNotification, createHttpError, notifyAdmins } from './auditService.js';

export function createBookingDispute({ bookingId, actingUser, reason }) {
  const booking = queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]);
  if (!booking) throw createHttpError(404, 'Booking not found');

  const isParty = actingUser.id === booking.farmer_id || actingUser.id === booking.owner_id || actingUser.role === 'admin';
  if (!isParty) {
    throw createHttpError(403, 'Forbidden: only the booking farmer, machinery owner, or admin can open a dispute');
  }

  const cleanReason = String(reason || '').trim();
  if (!cleanReason || cleanReason.length < 5) {
    throw createHttpError(400, 'Please provide a clear dispute reason (at least 5 characters)');
  }

  const existingOpen = queryOne(
    `SELECT id FROM disputes WHERE booking_id = ? AND status IN ('OPEN', 'UNDER_REVIEW') LIMIT 1`,
    [bookingId]
  );
  if (existingOpen) {
    throw createHttpError(409, `An open dispute (${existingOpen.id}) already exists for this booking`);
  }

  const disputeId = `DSP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    run(
      `INSERT INTO disputes (
        id, target_type, target_id, booking_id, equipment_name, raised_by_user_id, raised_by, reason, status
      ) VALUES (?, 'booking', ?, ?, ?, ?, ?, ?, 'OPEN')`,
      [disputeId, booking.id, booking.id, booking.equipment_name, actingUser.id, actingUser.name, cleanReason]
    );

    const counterpartyId = actingUser.id === booking.farmer_id ? booking.owner_id : booking.farmer_id;
    addNotification({
      userId: counterpartyId,
      type: 'DISPUTE',
      referenceType: 'dispute',
      referenceId: disputeId,
      text: `Dispute ${disputeId} opened on booking ${booking.id} (${booking.equipment_name}) by ${actingUser.name}.`
    });
    notifyAdmins({
      type: 'DISPUTE',
      referenceType: 'dispute',
      referenceId: disputeId,
      text: `New booking dispute ${disputeId} raised by ${actingUser.name} for ${booking.id}.`
    });

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Raised dispute ${disputeId} on booking ${booking.id}`,
      targetType: 'dispute',
      targetId: disputeId,
      afterState: { status: 'OPEN', bookingId: booking.id, reason: cleanReason }
    });
  });

  return mapDisputeRow(queryOne(`SELECT * FROM disputes WHERE id = ?`, [disputeId]));
}

export function createWorkerHireDispute({ hireId, actingUser, reason }) {
  const hire = queryOne(`SELECT * FROM worker_hires WHERE id = ?`, [hireId]);
  if (!hire) throw createHttpError(404, 'Worker hire request not found');

  const isParty = actingUser.id === hire.farmer_id || actingUser.id === hire.worker_user_id || actingUser.role === 'admin';
  if (!isParty) {
    throw createHttpError(403, 'Forbidden: only the hiring farmer, hired worker, or admin can open a dispute');
  }

  const cleanReason = String(reason || '').trim();
  if (!cleanReason || cleanReason.length < 5) {
    throw createHttpError(400, 'Please provide a clear dispute reason (at least 5 characters)');
  }

  const existingOpen = queryOne(
    `SELECT id FROM disputes WHERE hire_id = ? AND status IN ('OPEN', 'UNDER_REVIEW') LIMIT 1`,
    [hireId]
  );
  if (existingOpen) {
    throw createHttpError(409, `An open dispute (${existingOpen.id}) already exists for this hire`);
  }

  const disputeId = `DSP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    run(
      `INSERT INTO disputes (
        id, target_type, target_id, hire_id, equipment_name, raised_by_user_id, raised_by, reason, status
      ) VALUES (?, 'worker_hire', ?, ?, ?, ?, ?, ?, 'OPEN')`,
      [disputeId, hire.id, hire.id, `Worker: ${hire.worker_name}`, actingUser.id, actingUser.name, cleanReason]
    );

    const counterpartyId = actingUser.id === hire.farmer_id ? hire.worker_user_id : hire.farmer_id;
    addNotification({
      userId: counterpartyId,
      type: 'DISPUTE',
      referenceType: 'dispute',
      referenceId: disputeId,
      text: `Dispute ${disputeId} opened on worker hire ${hire.id} by ${actingUser.name}.`
    });
    notifyAdmins({
      type: 'DISPUTE',
      referenceType: 'dispute',
      referenceId: disputeId,
      text: `New worker hire dispute ${disputeId} raised by ${actingUser.name}.`
    });

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Raised dispute ${disputeId} on worker hire ${hire.id}`,
      targetType: 'dispute',
      targetId: disputeId,
      afterState: { status: 'OPEN', hireId: hire.id, reason: cleanReason }
    });
  });

  return mapDisputeRow(queryOne(`SELECT * FROM disputes WHERE id = ?`, [disputeId]));
}

export function listDisputesForUser(actingUser) {
  if (actingUser.role === 'admin') {
    return queryAll(`SELECT * FROM disputes ORDER BY created_at DESC, rowid DESC`).map(mapDisputeRow);
  }
  const rows = queryAll(
    `SELECT DISTINCT d.* FROM disputes d
     LEFT JOIN bookings b ON d.booking_id = b.id
     LEFT JOIN worker_hires h ON d.hire_id = h.id
     WHERE d.raised_by_user_id = ?
        OR b.farmer_id = ?
        OR b.owner_id = ?
        OR h.farmer_id = ?
        OR h.worker_user_id = ?
     ORDER BY d.created_at DESC, d.rowid DESC`,
    [actingUser.id, actingUser.id, actingUser.id, actingUser.id, actingUser.id]
  );
  return rows.map(mapDisputeRow);
}

export function resolveDispute({ disputeId, adminUser, resolution, nextStatus = 'RESOLVED' }) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw createHttpError(403, 'Only administrators can resolve disputes');
  }
  const existing = queryOne(`SELECT * FROM disputes WHERE id = ?`, [disputeId]);
  if (!existing) throw createHttpError(404, 'Dispute not found');
  if (['RESOLVED', 'DISMISSED'].includes(existing.status)) {
    throw createHttpError(400, `Dispute is already ${existing.status}`);
  }

  const cleanResolution = String(resolution || '').trim();
  if (!cleanResolution || cleanResolution.length < 5) {
    throw createHttpError(400, 'Resolution explanation (at least 5 characters) is required');
  }
  const normalizedStatus = String(nextStatus).toUpperCase();
  if (!['RESOLVED', 'DISMISSED'].includes(normalizedStatus)) {
    throw createHttpError(400, 'Resolution status must be RESOLVED or DISMISSED');
  }

  transaction(() => {
    run(
      `UPDATE disputes
       SET status = ?, resolution = ?, resolved_by_user_id = ?, resolved_by_name = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [normalizedStatus, cleanResolution, adminUser.id, adminUser.name, disputeId]
    );

    const recipients = new Set([existing.raised_by_user_id]);
    if (existing.booking_id) {
      const b = queryOne(`SELECT farmer_id, owner_id FROM bookings WHERE id = ?`, [existing.booking_id]);
      if (b) {
        recipients.add(b.farmer_id);
        recipients.add(b.owner_id);
      }
    }
    if (existing.hire_id) {
      const h = queryOne(`SELECT farmer_id, worker_user_id FROM worker_hires WHERE id = ?`, [existing.hire_id]);
      if (h) {
        recipients.add(h.farmer_id);
        recipients.add(h.worker_user_id);
      }
    }

    for (const uid of recipients) {
      if (uid) {
        addNotification({
          userId: uid,
          type: 'DISPUTE',
          referenceType: 'dispute',
          referenceId: disputeId,
          text: `Dispute ${disputeId} marked ${normalizedStatus} by ${adminUser.name}: ${cleanResolution}`
        });
      }
    }

    addAuditLog({
      actorUserId: adminUser.id,
      actor: adminUser.name,
      action: `Resolved dispute ${disputeId} (${normalizedStatus}): ${cleanResolution}`,
      targetType: 'dispute',
      targetId: disputeId,
      beforeState: { status: existing.status },
      afterState: { status: normalizedStatus, resolution: cleanResolution, resolvedBy: adminUser.name }
    });
  });

  return mapDisputeRow(queryOne(`SELECT * FROM disputes WHERE id = ?`, [disputeId]));
}
