import { queryAll, queryOne, run, transaction } from '../db/database.js';
import { addAuditLog, addNotification, createHttpError } from './auditService.js';

export const mapReviewRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    machineryId: r.machinery_id || null,
    workerId: r.worker_id || null,
    authorId: r.author_id,
    authorName: r.author_name,
    recipientId: r.recipient_id,
    rating: r.rating,
    comment: r.comment || '',
    createdAt: r.created_at
  };
};

export function submitReview({ actingUser, targetType, targetId, rating, comment = '' }) {
  if (!['booking', 'worker_hire'].includes(targetType)) {
    throw createHttpError(400, 'targetType must be booking or worker_hire');
  }
  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    throw createHttpError(400, 'Rating must be an integer between 1 and 5');
  }
  const cleanComment = String(comment || '').trim();

  let recipientId = null;
  let machineryId = null;
  let workerId = null;
  let isFarmerAuthor = false;

  if (targetType === 'booking') {
    const b = queryOne(`SELECT * FROM bookings WHERE id = ?`, [targetId]);
    if (!b) throw createHttpError(404, 'Booking not found');
    if (b.status !== 'COMPLETED') {
      throw createHttpError(400, 'Reviews can only be submitted after booking is COMPLETED');
    }
    if (actingUser.id !== b.farmer_id && actingUser.id !== b.owner_id) {
      throw createHttpError(403, 'Forbidden: only booking parties can submit a review');
    }
    isFarmerAuthor = actingUser.id === b.farmer_id;
    recipientId = isFarmerAuthor ? b.owner_id : b.farmer_id;
    machineryId = b.machinery_id;
  } else {
    const h = queryOne(`SELECT * FROM worker_hires WHERE id = ?`, [targetId]);
    if (!h) throw createHttpError(404, 'Worker hire not found');
    if (h.status !== 'COMPLETED') {
      throw createHttpError(400, 'Reviews can only be submitted after worker hire is COMPLETED');
    }
    if (actingUser.id !== h.farmer_id && actingUser.id !== h.worker_user_id) {
      throw createHttpError(403, 'Forbidden: only hire parties can submit a review');
    }
    isFarmerAuthor = actingUser.id === h.farmer_id;
    recipientId = isFarmerAuthor ? h.worker_user_id : h.farmer_id;
    workerId = h.worker_id;
  }

  const existing = queryOne(
    `SELECT id FROM reviews WHERE target_type = ? AND target_id = ? AND author_id = ?`,
    [targetType, targetId, actingUser.id]
  );
  if (existing) {
    throw createHttpError(409, 'You have already submitted a review for this transaction');
  }

  const reviewId = `REV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  transaction(() => {
    run(
      `INSERT INTO reviews (
        id, target_type, target_id, machinery_id, worker_id, author_id, author_name, recipient_id, rating, comment
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [reviewId, targetType, targetId, machineryId, workerId, actingUser.id, actingUser.name, recipientId, numericRating, cleanComment]
    );

    if (isFarmerAuthor && machineryId) {
      const m = queryOne(`SELECT rating, reviews FROM machinery WHERE id = ?`, [machineryId]);
      if (m) {
        const prevCount = m.reviews || 0;
        const prevRating = m.rating || 5.0;
        const nextCount = prevCount + 1;
        const nextRating = Number((((prevRating * prevCount) + numericRating) / nextCount).toFixed(1));
        run(`UPDATE machinery SET rating = ?, reviews = ? WHERE id = ?`, [nextRating, nextCount, machineryId]);
      }
    }

    if (isFarmerAuthor && workerId) {
      const w = queryOne(`SELECT rating, completed_jobs FROM workers WHERE id = ?`, [workerId]);
      if (w) {
        const revCount = queryOne(`SELECT COUNT(*) AS cnt FROM reviews WHERE worker_id = ?`, [workerId])?.cnt || 1;
        const baseWeight = Math.max(1, (w.completed_jobs || 1) - (revCount - 1));
        const nextRating = Number((((w.rating * baseWeight) + numericRating) / (baseWeight + 1)).toFixed(1));
        run(`UPDATE workers SET rating = ? WHERE id = ?`, [nextRating, workerId]);
      }
    }

    addNotification({
      userId: recipientId,
      type: 'REVIEW',
      referenceType: targetType,
      referenceId: targetId,
      text: `${actingUser.name} left a ${numericRating}-star review for ${targetId}.`
    });
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Submitted ${numericRating}-star review on ${targetType} ${targetId}`,
      targetType: 'review',
      targetId: reviewId,
      afterState: { rating: numericRating, targetType, targetId }
    });
  });

  return mapReviewRow(queryOne(`SELECT * FROM reviews WHERE id = ?`, [reviewId]));
}

export function listBookedSlots({ targetType, targetId }) {
  if (targetType === 'machinery') {
    return queryAll(
      `SELECT start_date AS startDate, end_date AS endDate, status
       FROM bookings
       WHERE machinery_id = ? AND UPPER(status) NOT IN ('CANCELLED', 'DECLINED', 'COMPLETED')
       ORDER BY start_date ASC`,
      [targetId]
    );
  }
  return queryAll(
    `SELECT start_date AS startDate, end_date AS endDate, status
     FROM worker_hires
     WHERE worker_id = ? AND UPPER(status) NOT IN ('CANCELLED', 'DECLINED', 'COMPLETED')
     ORDER BY start_date ASC`,
    [targetId]
  );
}
