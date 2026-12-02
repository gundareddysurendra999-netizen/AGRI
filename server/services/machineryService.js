import { queryOne, run, transaction, mapMachineryRow } from '../db/database.js';
import {
  addAuditLog,
  addNotification,
  createHttpError,
  findVillage,
  isValidIsoDate
} from './auditService.js';

const ALLOWED_CATEGORIES = new Set(['tractor', 'harvester', 'tiller', 'sprayer', 'other']);
const CATEGORY_IMAGES = {
  tractor: 'assets/images/john_deere_tractor.jpg',
  harvester: 'assets/images/combine_harvester.jpg',
  tiller: 'assets/images/rotary_tiller.jpg',
  sprayer: 'assets/images/power_sprayer.jpg',
  other: 'assets/images/john_deere_tractor.jpg'
};

export function createMachinery({ ownerUser, body }) {
  if (!ownerUser || !['owner', 'admin'].includes(ownerUser.role)) {
    throw createHttpError(403, 'Only equipment owners or admins can publish machinery');
  }
  if (ownerUser.role === 'owner' && ownerUser.verification_status !== 'APPROVED') {
    throw createHttpError(403, 'Unapproved owners cannot publish machinery');
  }

  const {
    name,
    category = 'tractor',
    pricePerDay,
    rateUnit = 'day',
    village,
    villageId,
    hp,
    fuelType,
    year,
    includesOperator = true,
    availabilityStart = null,
    availabilityEnd = null,
    operatingCondition = 'Good',
    proofDoc = null,
    image,
    images
  } = body || {};

  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.length < 3) {
    throw createHttpError(400, 'Machinery name is required (min 3 characters)');
  }

  const catLower = String(category).trim().toLowerCase();
  if (!ALLOWED_CATEGORIES.has(catLower)) {
    throw createHttpError(400, `Invalid machine type. Must be one of: ${Array.from(ALLOWED_CATEGORIES).join(', ')}`);
  }

  const unitLower = String(rateUnit).trim().toLowerCase();
  if (!['day', 'hour'].includes(unitLower)) {
    throw createHttpError(400, 'Rate unit must be day or hour');
  }

  const parsedRate = Number(pricePerDay);
  if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
    throw createHttpError(400, 'Rental rate must be a positive number');
  }

  const resolvedVillage = findVillage(village || villageId || ownerUser.village);
  if (!resolvedVillage) {
    throw createHttpError(400, 'Valid village/location is required');
  }

  if (availabilityStart && !isValidIsoDate(availabilityStart)) {
    throw createHttpError(400, 'Invalid availabilityStart date (expected YYYY-MM-DD)');
  }
  if (availabilityEnd && !isValidIsoDate(availabilityEnd)) {
    throw createHttpError(400, 'Invalid availabilityEnd date (expected YYYY-MM-DD)');
  }
  if (availabilityStart && availabilityEnd && availabilityEnd < availabilityStart) {
    throw createHttpError(400, 'availabilityEnd must be on or after availabilityStart');
  }

  const cleanCondition = String(operatingCondition || 'Good').trim() || 'Good';
  const cleanProof = proofDoc ? String(proofDoc).trim() : '';
  const hasUploadedImage = image && String(image).trim().startsWith('data:image/');
  if (ownerUser.role === 'owner' && cleanProof.length < 4 && !hasUploadedImage) {
    throw createHttpError(400, 'Machine ownership proof (RC/Invoice/Serial reference or photo upload) is required');
  }
  const resolvedProof = cleanProof || (hasUploadedImage ? 'Uploaded Machine Photo Proof' : null);
  const defaultImg = CATEGORY_IMAGES[catLower] || CATEGORY_IMAGES.tractor;
  const normalizedImages = Array.isArray(images) && images.length
    ? images.map(s => String(s).trim()).filter(Boolean)
    : [image ? String(image).trim() : defaultImg];

  const machId = `m_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const specs = { horsepower: hp || '55 HP', fuel: fuelType || 'Diesel' };
  const isOwnerApproved = ownerUser.verification_status === 'APPROVED';

  transaction(() => {
    run(
      `INSERT INTO machinery (
        id, owner_id, owner_name, owner_verified, name, category, hp, fuel_type,
        year, price_per_day, rate_unit, village, availability_start, availability_end,
        operating_condition, rating, reviews, includes_operator, available,
        is_verified, verification_status, image, images, proof_doc, specs
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, 0, ?, 1, ?, ?, ?, ?, ?, ?)`,
      [
        machId,
        ownerUser.id,
        ownerUser.name,
        isOwnerApproved ? 1 : 0,
        cleanName,
        catLower,
        String(hp || '55 HP').trim(),
        String(fuelType || 'Diesel').trim(),
        Number.isInteger(Number(year)) ? Number(year) : new Date().getFullYear(),
        parsedRate,
        unitLower,
        resolvedVillage.id,
        availabilityStart || null,
        availabilityEnd || null,
        cleanCondition,
        includesOperator ? 1 : 0,
        isOwnerApproved ? 1 : 0,
        isOwnerApproved ? 'APPROVED' : 'PENDING',
        normalizedImages[0],
        JSON.stringify(normalizedImages),
        resolvedProof,
        JSON.stringify(specs)
      ]
    );

    addAuditLog({
      actorUserId: ownerUser.id,
      actor: ownerUser.name,
      action: `Published machinery: ${cleanName} (₹${parsedRate}/${unitLower})`,
      targetType: 'machinery',
      targetId: machId,
      afterState: { name: cleanName, category: catLower, village: resolvedVillage.id, pricePerDay: parsedRate }
    });
    addNotification({
      userId: ownerUser.id,
      type: 'MACHINERY',
      referenceType: 'machinery',
      referenceId: machId,
      text: `Machinery "${cleanName}" published in ${resolvedVillage.name}.`
    });
  });

  return mapMachineryRow(queryOne(`SELECT * FROM machinery WHERE id = ?`, [machId]));
}

export function updateMachinery({ machineryId, actingUser, updates = {} }) {
  const existing = queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]);
  if (!existing) throw createHttpError(404, 'Machinery listing not found');

  if (actingUser.role !== 'admin' && existing.owner_id !== actingUser.id) {
    throw createHttpError(403, 'Forbidden: you can only modify your own machinery listings');
  }

  const nextName = updates.name !== undefined ? String(updates.name).trim() : existing.name;
  const nextCategory = updates.category !== undefined ? String(updates.category).trim().toLowerCase() : existing.category;
  const nextRate = updates.pricePerDay !== undefined ? Number(updates.pricePerDay) : existing.price_per_day;
  const nextRateUnit = updates.rateUnit !== undefined ? String(updates.rateUnit).trim().toLowerCase() : existing.rate_unit;
  const nextHp = updates.hp !== undefined ? String(updates.hp).trim() : existing.hp;
  const nextFuel = updates.fuelType !== undefined ? String(updates.fuelType).trim() : existing.fuel_type;
  const nextCondition = updates.operatingCondition !== undefined ? String(updates.operatingCondition).trim() : existing.operating_condition;
  const nextAvailable = updates.available !== undefined ? (updates.available ? 1 : 0) : existing.available;
  const nextIncludesOp = updates.includesOperator !== undefined ? (updates.includesOperator ? 1 : 0) : existing.includes_operator;
  const nextProofDoc = updates.proofDoc !== undefined ? (String(updates.proofDoc).trim() || null) : existing.proof_doc;
  const nextImage = updates.image !== undefined && String(updates.image).trim()
    ? String(updates.image).trim()
    : existing.image;
  const nextImages = updates.image !== undefined && String(updates.image).trim()
    ? JSON.stringify([String(updates.image).trim()])
    : existing.images;

  if (!nextName || nextName.length < 3) throw createHttpError(400, 'Machinery name must be at least 3 characters');
  if (!ALLOWED_CATEGORIES.has(nextCategory)) throw createHttpError(400, 'Invalid machinery category');
  if (!Number.isFinite(nextRate) || nextRate <= 0) throw createHttpError(400, 'Price per day must be positive');
  if (!['day', 'hour'].includes(nextRateUnit)) throw createHttpError(400, 'Rate unit must be day or hour');

  let nextVillage = existing.village;
  if (updates.village || updates.villageId) {
    const v = findVillage(updates.village || updates.villageId);
    if (!v) throw createHttpError(400, 'Invalid village selected');
    nextVillage = v.id;
  }

  const nextStart = updates.availabilityStart !== undefined ? (updates.availabilityStart || null) : existing.availability_start;
  const nextEnd = updates.availabilityEnd !== undefined ? (updates.availabilityEnd || null) : existing.availability_end;
  if (nextStart && !isValidIsoDate(nextStart)) throw createHttpError(400, 'Invalid availabilityStart date');
  if (nextEnd && !isValidIsoDate(nextEnd)) throw createHttpError(400, 'Invalid availabilityEnd date');
  if (nextStart && nextEnd && nextEnd < nextStart) throw createHttpError(400, 'availabilityEnd must be on or after availabilityStart');

  let nextVerificationStatus = existing.verification_status;
  let nextIsVerified = existing.is_verified;
  let nextReviewNote = existing.admin_review_note;
  if (actingUser.role === 'admin' && updates.verificationStatus) {
    const vs = String(updates.verificationStatus).toUpperCase();
    if (!['PENDING', 'APPROVED', 'REJECTED', 'NEEDS_PROOF'].includes(vs)) {
      throw createHttpError(400, 'Invalid verificationStatus');
    }
    nextVerificationStatus = vs;
    nextIsVerified = vs === 'APPROVED' ? 1 : 0;
  } else if (
    actingUser.role !== 'admin' &&
    ['NEEDS_PROOF', 'REJECTED'].includes(existing.verification_status) &&
    (updates.proofDoc !== undefined || updates.image !== undefined)
  ) {
    nextVerificationStatus = 'PENDING';
    nextIsVerified = 0;
    nextReviewNote = null;
  }

  transaction(() => {
    run(
      `UPDATE machinery
       SET name = ?, category = ?, price_per_day = ?, rate_unit = ?, hp = ?, fuel_type = ?,
           operating_condition = ?, village = ?, availability_start = ?, availability_end = ?,
           available = ?, includes_operator = ?, image = ?, images = ?, proof_doc = ?,
           verification_status = ?, is_verified = ?, admin_review_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [
        nextName,
        nextCategory,
        nextRate,
        nextRateUnit,
        nextHp,
        nextFuel,
        nextCondition,
        nextVillage,
        nextStart,
        nextEnd,
        nextAvailable,
        nextIncludesOp,
        nextImage,
        nextImages,
        nextProofDoc,
        nextVerificationStatus,
        nextIsVerified,
        nextReviewNote,
        machineryId
      ]
    );
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Updated machinery ${nextName}`,
      targetType: 'machinery',
      targetId: machineryId,
      beforeState: { pricePerDay: existing.price_per_day, available: Boolean(existing.available), verificationStatus: existing.verification_status },
      afterState: { pricePerDay: nextRate, available: Boolean(nextAvailable), verificationStatus: nextVerificationStatus }
    });
  });

  return mapMachineryRow(queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]));
}

export function reviewMachineryVerification({ machineryId, actingUser, status, note = '' }) {
  if (!actingUser || actingUser.role !== 'admin') {
    throw createHttpError(403, 'Only administrators can review machinery verification');
  }
  const existing = queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]);
  if (!existing) throw createHttpError(404, 'Machinery listing not found');

  const nextStatus = String(status || '').trim().toUpperCase();
  if (!['APPROVED', 'PENDING', 'REJECTED', 'NEEDS_PROOF'].includes(nextStatus)) {
    throw createHttpError(400, 'Status must be APPROVED, PENDING, REJECTED, or NEEDS_PROOF');
  }

  const cleanNote = String(note || '').trim();
  if (nextStatus === 'NEEDS_PROOF' && cleanNote.length < 4) {
    throw createHttpError(400, 'Please enter what additional proof is required (min 4 characters)');
  }
  if (nextStatus === 'REJECTED' && !cleanNote) {
    throw createHttpError(400, 'Please provide a rejection reason');
  }

  const nextIsVerified = nextStatus === 'APPROVED' ? 1 : 0;
  const savedNote = cleanNote || (nextStatus === 'APPROVED' ? null : existing.admin_review_note);

  transaction(() => {
    run(
      `UPDATE machinery
       SET verification_status = ?,
           is_verified = ?,
           owner_verified = CASE WHEN ? = 'APPROVED' THEN 1 ELSE owner_verified END,
           admin_review_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [nextStatus, nextIsVerified, nextStatus, savedNote, machineryId]
    );

    const statusLabel = nextStatus === 'NEEDS_PROOF' ? 'NEEDS ADDITIONAL PROOF' : nextStatus;
    addNotification({
      userId: existing.owner_id,
      type: 'VERIFICATION',
      referenceType: 'machinery',
      referenceId: machineryId,
      text: `Machinery "${existing.name}" status set to ${statusLabel}${savedNote ? `: ${savedNote}` : '.'}`
    });
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Reviewed machinery ${existing.name} -> ${nextStatus}`,
      targetType: 'machinery',
      targetId: machineryId,
      beforeState: { verificationStatus: existing.verification_status },
      afterState: { verificationStatus: nextStatus, note: savedNote }
    });
  });

  return mapMachineryRow(queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]));
}

export function deleteMachinery({ machineryId, actingUser }) {
  const existing = queryOne(`SELECT * FROM machinery WHERE id = ?`, [machineryId]);
  if (!existing) throw createHttpError(404, 'Machinery listing not found');

  if (actingUser.role !== 'admin' && existing.owner_id !== actingUser.id) {
    throw createHttpError(403, 'Forbidden: you can only remove your own machinery listings');
  }

  const activeBooking = queryOne(
    `SELECT id FROM bookings
     WHERE machinery_id = ? AND UPPER(status) IN ('REQUESTED', 'CONFIRMED', 'PAYMENT_CONFIRMED', 'IN_TRANSIT', 'WORKING')
     LIMIT 1`,
    [machineryId]
  );
  if (activeBooking) {
    throw createHttpError(409, 'Cannot delete machinery with active or pending bookings');
  }

  transaction(() => {
    run(`DELETE FROM machinery WHERE id = ?`, [machineryId]);
    addAuditLog({
      actorUserId: actingUser.id,
      actor: actingUser.name,
      action: `Removed machinery listing ${existing.name}`,
      targetType: 'machinery',
      targetId: machineryId,
      beforeState: { name: existing.name, village: existing.village }
    });
  });

  return { deletedId: machineryId };
}
