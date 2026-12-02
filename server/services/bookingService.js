import {
  queryOne,
  run,
  transaction,
  mapBookingRow
} from '../db/database.js';
import {
  addAuditLog,
  addNotification,
  calculateDaysInclusive,
  createHttpError
} from './auditService.js';
import { syncDeliveryForBooking } from './deliveryService.js';

export const OPERATOR_DAILY_RATE = 500;

export const ALLOWED_BOOKING_TRANSITIONS = {
  REQUESTED: ['CONFIRMED', 'DECLINED', 'CANCELLED'],
  CONFIRMED: ['PAYMENT_CONFIRMED', 'IN_TRANSIT', 'CANCELLED'],
  PAYMENT_CONFIRMED: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['WORKING', 'COMPLETED'],
  WORKING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  DECLINED: []
};

export function calculateBookingFinancials({ dailyRate, days, includeOperator = false }) {
  const rate = Number(dailyRate);
  const numDays = Number(days);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw createHttpError(400, 'Daily rate must be a positive number');
  }
  if (!Number.isInteger(numDays) || numDays < 1) {
    throw createHttpError(400, 'Booking duration must be at least 1 day');
  }
  const equipmentCost = rate * numDays;
  const operatorCost = includeOperator ? OPERATOR_DAILY_RATE * numDays : 0;
  const grossAmount = equipmentCost + operatorCost;
  const platformCommission = 0; // Zero platform fee policy
  const ownerPayout = grossAmount;
  return {
    equipmentCost,
    operatorCost,
    grossAmount,
    platformCommission,
    ownerPayout
  };
}

export function createBooking({
  farmerUser,
  machineryId,
  startDate,
  endDate,
  includeOperator = false,
  farmLocation = ''
}) {
  if (!farmerUser || farmerUser.role !== 'farmer') {
    throw createHttpError(403, 'Only farmers can create machinery bookings');
  }
  if (!machineryId || !startDate || !endDate) {
    throw createHttpError(400, 'machineryId, startDate and endDate are required');
  }

  const days = calculateDaysInclusive(startDate, endDate);
  if (days === null) {
    throw createHttpError(400, 'Invalid date range: use YYYY-MM-DD and ensure endDate is on or after startDate');
  }

  const machine = queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]);
  if (!machine) {
    throw createHttpError(404, 'Selected machinery not found');
  }
  if (machine.owner_id === farmerUser.id) {
    throw createHttpError(403, 'You cannot book your own machinery');
  }
  if (!machine.available || !machine.is_verified || machine.verification_status !== 'APPROVED') {
    throw createHttpError(409, 'Selected machinery is currently unavailable or awaiting verification');
  }
  if (machine.availability_start && startDate < machine.availability_start) {
    throw createHttpError(400, `Machinery is only available starting ${machine.availability_start}`);
  }
  if (machine.availability_end && endDate > machine.availability_end) {
    throw createHttpError(400, `Machinery is only available until ${machine.availability_end}`);
  }

  const cleanLocation = String(farmLocation || '').trim();
  if (!cleanLocation) {
    throw createHttpError(400, 'Farm delivery location is required');
  }

  const operatorRequested = Boolean(includeOperator);
  const financials = calculateBookingFinancials({
    dailyRate: machine.price_per_day,
    days,
    includeOperator: operatorRequested
  });

  const bookingId = `BK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    const conflict = queryOne(
      `SELECT id, start_date, end_date FROM bookings
       WHERE machinery_id = ?
         AND UPPER(status) NOT IN ('CANCELLED', 'DECLINED')
         AND ? <= end_date
         AND ? >= start_date
       LIMIT 1`,
      [machineryId, startDate, endDate]
    );

    if (conflict) {
      throw createHttpError(
        409,
        `Double-Booking Conflict: ${machine.name} is already reserved from ${conflict.start_date} to ${conflict.end_date}`
      );
    }

    run(
      `INSERT INTO bookings (
        id, farmer_id, farmer_name, owner_id, owner_name, machinery_id, equipment_name, village,
        start_date, end_date, days, farm_location, include_operator,
        gross_amount, commission_fee, owner_payout, status, escrow_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', 'SIMULATED_PENDING')`,
      [
        bookingId,
        farmerUser.id,
        farmerUser.name,
        machine.owner_id,
        machine.owner_name,
        machineryId,
        machine.name,
        machine.village,
        startDate,
        endDate,
        days,
        cleanLocation,
        operatorRequested ? 1 : 0,
        financials.grossAmount,
        financials.platformCommission,
        financials.ownerPayout
      ]
    );

    run(
      `INSERT INTO payment_transactions (
        id, reference_type, reference_id, payer_id, payee_id, gross_amount, platform_fee, net_payout, mode, status, notes
      ) VALUES (?, 'booking', ?, ?, ?, ?, ?, ?, 'SIMULATED', 'SIMULATED_PENDING', ?)`,
      [
        `TXN_${bookingId}`,
        bookingId,
        farmerUser.id,
        machine.owner_id,
        financials.grossAmount,
        financials.platformCommission,
        financials.ownerPayout,
        'Simulated booking payment initialized (no real funds held)'
      ]
    );

    addNotification({
      userId: farmerUser.id,
      type: 'BOOKING',
      referenceType: 'booking',
      referenceId: bookingId,
      text: `Booking request ${bookingId} submitted for ${machine.name} (${startDate} to ${endDate}).`
    });
    addNotification({
      userId: machine.owner_id,
      type: 'BOOKING',
      referenceType: 'booking',
      referenceId: bookingId,
      text: `New rental request ${bookingId} from ${farmerUser.name} for ${machine.name} (${startDate} to ${endDate}).`
    });

    addAuditLog({
      actorUserId: farmerUser.id,
      actor: farmerUser.name,
      action: `Created booking ${bookingId} for ${machine.name} (Simulated total: ₹${financials.grossAmount})`,
      targetType: 'booking',
      targetId: bookingId,
      afterState: { status: 'REQUESTED', escrowStatus: 'SIMULATED_PENDING', startDate, endDate }
    });

    const createdBookingRow = queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]);
    syncDeliveryForBooking(createdBookingRow);
  });

  return mapBookingRow(queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]));
}

export function transitionBookingStatus({ bookingId, nextStatusRaw, actingUser, reason = '' }) {
  const existing = queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]);
  if (!existing) {
    throw createHttpError(404, 'Booking not found');
  }

  const nextStatus = String(nextStatusRaw || '').trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_BOOKING_TRANSITIONS, nextStatus)) {
    throw createHttpError(400, `Invalid booking status: ${nextStatusRaw}`);
  }

  const currentStatus = String(existing.status).toUpperCase();
  const allowedNext = ALLOWED_BOOKING_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw createHttpError(
      400,
      `Invalid status transition from ${currentStatus} to ${nextStatus}`
    );
  }

  const isFarmer = actingUser.id === existing.farmer_id;
  const isOwner = actingUser.id === existing.owner_id;
  const isAdmin = actingUser.role === 'admin';

  if (!isFarmer && !isOwner && !isAdmin) {
    throw createHttpError(403, 'Forbidden: you are not a party to this booking');
  }

  // Role/party permissions per transition
  if (['CONFIRMED', 'DECLINED', 'IN_TRANSIT', 'WORKING'].includes(nextStatus) && !isOwner && !isAdmin) {
    throw createHttpError(403, `Only the machinery owner or admin can mark a booking as ${nextStatus}`);
  }
  if (nextStatus === 'PAYMENT_CONFIRMED' && !isFarmer && !isAdmin) {
    throw createHttpError(403, 'Only the booking farmer or admin can confirm simulated payment');
  }
  if (nextStatus === 'COMPLETED' && !isFarmer && !isAdmin) {
    throw createHttpError(403, 'Only the booking farmer or admin can confirm work completion');
  }
  if (nextStatus === 'CANCELLED') {
    if (currentStatus === 'REQUESTED' && !isFarmer && !isAdmin) {
      throw createHttpError(403, 'Only the booking farmer or admin can cancel a pending request');
    }
    if (currentStatus === 'PAYMENT_CONFIRMED' && !isFarmer && !isAdmin) {
      throw createHttpError(403, 'Only the booking farmer or admin can cancel a payment-confirmed booking');
    }
  }

  let nextEscrow = existing.escrow_status;
  if (nextStatus === 'PAYMENT_CONFIRMED') nextEscrow = 'SIMULATED_PAID';
  else if (nextStatus === 'COMPLETED') nextEscrow = 'SIMULATED_RELEASED';
  else if (nextStatus === 'CANCELLED' || nextStatus === 'DECLINED') {
    nextEscrow = existing.escrow_status === 'SIMULATED_PAID' ? 'SIMULATED_REFUNDED' : 'SIMULATED_REFUNDED';
  }

  const cleanReason = String(reason || '').trim() || null;

  transaction(() => {
    run(
      `UPDATE bookings
       SET status = ?, escrow_status = ?, cancellation_reason = COALESCE(?, cancellation_reason), updated_at = datetime('now')
       WHERE id = ?`,
      [nextStatus, nextEscrow, cleanReason, bookingId]
    );

    run(
      `UPDATE payment_transactions
       SET status = ?, notes = ?, updated_at = datetime('now')
       WHERE reference_type = 'booking' AND reference_id = ?`,
      [
        nextEscrow,
        `Simulated payment state updated on booking transition ${currentStatus} -> ${nextStatus}`,
        bookingId
      ]
    );

    addNotification({
      userId: existing.farmer_id,
      type: 'BOOKING',
      referenceType: 'booking',
      referenceId: bookingId,
      text: `Booking ${bookingId} (${existing.equipment_name}) is now ${nextStatus}.`
    });
    addNotification({
      userId: existing.owner_id,
      type: 'BOOKING',
      referenceType: 'booking',
      referenceId: bookingId,
      text: `Booking ${bookingId} (${existing.equipment_name}) updated to ${nextStatus} by ${actingUser.name}.`
    });

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated booking ${bookingId} status from ${currentStatus} to ${nextStatus}`,
      targetType: 'booking',
      targetId: bookingId,
      beforeState: { status: currentStatus, escrowStatus: existing.escrow_status },
      afterState: { status: nextStatus, escrowStatus: nextEscrow, reason: cleanReason }
    });

    const updatedBookingRow = queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]);
    syncDeliveryForBooking(updatedBookingRow);
  });

  return mapBookingRow(queryOne(`SELECT * FROM bookings WHERE id = ?`, [bookingId]));
}
