import { queryAll, queryOne, run, transaction } from '../db/database.js';
import { addAuditLog, addNotification, createHttpError } from './auditService.js';

const VALID_DELIVERY_STATUSES = new Set([
  'PENDING',
  'PACKED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RETURNED',
  'CANCELLED'
]);

export const mapDeliveryRow = (d) => {
  if (!d) return null;
  return {
    id: d.id,
    referenceType: d.reference_type,
    referenceId: d.reference_id,
    senderId: d.sender_id || null,
    senderName: d.sender_name,
    recipientId: d.recipient_id || null,
    recipientName: d.recipient_name,
    itemSummary: d.item_summary,
    pickupVillage: d.pickup_village || null,
    deliveryAddress: d.delivery_address,
    carrierName: d.carrier_name || '',
    carrierPhone: d.carrier_phone || '',
    vehicleInfo: d.vehicle_info || '',
    trackingNotes: d.tracking_notes || '',
    status: d.status,
    dispatchedAt: d.dispatched_at || null,
    deliveredAt: d.delivered_at || null,
    createdAt: d.created_at,
    updatedAt: d.updated_at
  };
};

export function mapOrderStatusToDeliveryStatus(orderStatus) {
  switch (String(orderStatus || '').toUpperCase()) {
    case 'PACKED':
      return 'PACKED';
    case 'DISPATCHED':
      return 'IN_TRANSIT';
    case 'DELIVERED':
      return 'DELIVERED';
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return 'PENDING';
  }
}

export function mapBookingStatusToDeliveryStatus(bookingStatus) {
  switch (String(bookingStatus || '').toUpperCase()) {
    case 'IN_TRANSIT':
      return 'IN_TRANSIT';
    case 'WORKING':
    case 'COMPLETED':
      return 'DELIVERED';
    case 'CANCELLED':
    case 'DECLINED':
      return 'CANCELLED';
    default:
      return 'PENDING';
  }
}

export function syncDeliveryForOrder(orderRow, firstSupplierUser = null) {
  if (!orderRow) return null;
  const deliveryStatus = mapOrderStatusToDeliveryStatus(orderRow.status);
  const existing = queryOne(
    `SELECT * FROM deliveries WHERE reference_type = 'order' AND reference_id = ?`,
    [orderRow.id]
  );

  if (!existing) {
    let senderId = firstSupplierUser?.id || null;
    let senderName = firstSupplierUser?.storeName || firstSupplierUser?.name || 'AgriNova Supplier';
    let pickupVillage = firstSupplierUser?.village || 'Village A';

    if (!senderId) {
      const oi = queryOne(`SELECT supplier_id FROM order_items WHERE order_id = ? LIMIT 1`, [orderRow.id]);
      if (oi?.supplier_id) {
        const sup = queryOne(`SELECT id, name, store_name, village FROM users WHERE id = ?`, [oi.supplier_id]);
        if (sup) {
          senderId = sup.id;
          senderName = sup.store_name || sup.name;
          pickupVillage = sup.village || 'Village A';
        }
      }
    }

    const delId = `DEL_ORD_${orderRow.id}`;
    run(
      `INSERT OR IGNORE INTO deliveries (
        id, reference_type, reference_id, sender_id, sender_name, recipient_id, recipient_name,
        item_summary, pickup_village, delivery_address, status, dispatched_at, delivered_at
      ) VALUES (?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        delId,
        orderRow.id,
        senderId,
        senderName,
        orderRow.farmer_id,
        orderRow.farmer_name,
        orderRow.product_name,
        pickupVillage,
        orderRow.delivery_address,
        deliveryStatus,
        deliveryStatus === 'IN_TRANSIT' ? new Date().toISOString() : null,
        deliveryStatus === 'DELIVERED' ? new Date().toISOString() : null
      ]
    );
    return mapDeliveryRow(queryOne(`SELECT * FROM deliveries WHERE id = ?`, [delId]));
  }

  run(
    `UPDATE deliveries
     SET status = ?,
         dispatched_at = CASE WHEN ? IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY') AND dispatched_at IS NULL THEN datetime('now') ELSE dispatched_at END,
         delivered_at = CASE WHEN ? = 'DELIVERED' AND delivered_at IS NULL THEN datetime('now') ELSE delivered_at END,
         updated_at = datetime('now')
     WHERE id = ?`,
    [deliveryStatus, deliveryStatus, deliveryStatus, existing.id]
  );
  return mapDeliveryRow(queryOne(`SELECT * FROM deliveries WHERE id = ?`, [existing.id]));
}

export function syncDeliveryForBooking(bookingRow) {
  if (!bookingRow) return null;
  const deliveryStatus = mapBookingStatusToDeliveryStatus(bookingRow.status);
  const existing = queryOne(
    `SELECT * FROM deliveries WHERE reference_type = 'booking' AND reference_id = ?`,
    [bookingRow.id]
  );

  if (!existing) {
    const delId = `DEL_BK_${bookingRow.id}`;
    run(
      `INSERT OR IGNORE INTO deliveries (
        id, reference_type, reference_id, sender_id, sender_name, recipient_id, recipient_name,
        item_summary, pickup_village, delivery_address, status, dispatched_at, delivered_at
      ) VALUES (?, 'booking', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        delId,
        bookingRow.id,
        bookingRow.owner_id,
        bookingRow.owner_name,
        bookingRow.farmer_id,
        bookingRow.farmer_name,
        `${bookingRow.equipment_name} (${bookingRow.start_date} to ${bookingRow.end_date})`,
        bookingRow.village || 'Village A',
        bookingRow.farm_location || `${bookingRow.village || 'Village A'} Farm`,
        deliveryStatus,
        deliveryStatus === 'IN_TRANSIT' ? new Date().toISOString() : null,
        deliveryStatus === 'DELIVERED' ? new Date().toISOString() : null
      ]
    );
    return mapDeliveryRow(queryOne(`SELECT * FROM deliveries WHERE id = ?`, [delId]));
  }

  run(
    `UPDATE deliveries
     SET status = ?,
         dispatched_at = CASE WHEN ? IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY') AND dispatched_at IS NULL THEN datetime('now') ELSE dispatched_at END,
         delivered_at = CASE WHEN ? = 'DELIVERED' AND delivered_at IS NULL THEN datetime('now') ELSE delivered_at END,
         updated_at = datetime('now')
     WHERE id = ?`,
    [deliveryStatus, deliveryStatus, deliveryStatus, existing.id]
  );
  return mapDeliveryRow(queryOne(`SELECT * FROM deliveries WHERE id = ?`, [existing.id]));
}

export function listDeliveriesForUser(user) {
  if (!user) return [];
  if (user.role === 'admin') {
    return queryAll(`SELECT * FROM deliveries ORDER BY updated_at DESC, rowid DESC`).map(mapDeliveryRow);
  }
  if (user.role === 'farmer') {
    return queryAll(
      `SELECT * FROM deliveries WHERE recipient_id = ? ORDER BY updated_at DESC, rowid DESC`,
      [user.id]
    ).map(mapDeliveryRow);
  }
  if (user.role === 'owner' || user.role === 'supplier') {
    return queryAll(
      `SELECT * FROM deliveries WHERE sender_id = ? ORDER BY updated_at DESC, rowid DESC`,
      [user.id]
    ).map(mapDeliveryRow);
  }
  return [];
}

export function updateDeliveryTracking({ deliveryId, actingUser, updates = {} }) {
  const existing = queryOne(`SELECT * FROM deliveries WHERE id = ?`, [deliveryId]);
  if (!existing) {
    throw createHttpError(404, 'Delivery record not found');
  }

  const isAdmin = actingUser.role === 'admin';
  const isSender = existing.sender_id === actingUser.id;
  if (!isAdmin && !isSender) {
    throw createHttpError(403, 'Forbidden: only the dispatching provider or admin can update delivery tracking');
  }

  const nextStatus = updates.status !== undefined
    ? String(updates.status).trim().toUpperCase()
    : existing.status;

  if (!VALID_DELIVERY_STATUSES.has(nextStatus)) {
    throw createHttpError(400, `Invalid delivery status: ${nextStatus}`);
  }

  const carrierName = updates.carrierName !== undefined ? String(updates.carrierName).trim() : existing.carrier_name;
  const carrierPhone = updates.carrierPhone !== undefined ? String(updates.carrierPhone).trim() : existing.carrier_phone;
  const vehicleInfo = updates.vehicleInfo !== undefined ? String(updates.vehicleInfo).trim() : existing.vehicle_info;
  const trackingNotes = updates.trackingNotes !== undefined ? String(updates.trackingNotes).trim() : existing.tracking_notes;

  transaction(() => {
    run(
      `UPDATE deliveries
       SET status = ?,
           carrier_name = ?,
           carrier_phone = ?,
           vehicle_info = ?,
           tracking_notes = ?,
           dispatched_at = CASE WHEN ? IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY') AND dispatched_at IS NULL THEN datetime('now') ELSE dispatched_at END,
           delivered_at = CASE WHEN ? = 'DELIVERED' AND delivered_at IS NULL THEN datetime('now') ELSE delivered_at END,
           updated_at = datetime('now')
       WHERE id = ?`,
      [nextStatus, carrierName || null, carrierPhone || null, vehicleInfo || null, trackingNotes || null, nextStatus, nextStatus, existing.id]
    );

    if (existing.recipient_id) {
      addNotification({
        userId: existing.recipient_id,
        type: 'DELIVERY',
        referenceType: existing.reference_type,
        referenceId: existing.reference_id,
        text: `Delivery update for ${existing.reference_id}: ${nextStatus}${carrierName ? ` (Driver: ${carrierName})` : ''}.`
      });
    }

    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated delivery ${existing.id} (${existing.reference_id}) to ${nextStatus}`,
      targetType: 'delivery',
      targetId: existing.id,
      beforeState: { status: existing.status, carrierName: existing.carrier_name },
      afterState: { status: nextStatus, carrierName, vehicleInfo }
    });
  });

  return mapDeliveryRow(queryOne(`SELECT * FROM deliveries WHERE id = ?`, [existing.id]));
}
