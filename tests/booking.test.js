import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase, queryOne, run } from '../server/db/database.js';
import { createBooking, transitionBookingStatus } from '../server/services/bookingService.js';

async function runBookingTests() {
  console.log('🧪 Running Production-Linked Booking Service Tests...\n');
  const tmpDb = path.join(os.tmpdir(), `agrinova_booking_test_${Date.now()}.db`);

  try {
    await initDatabase({ reset: true, seedDemo: true, dbPath: tmpDb });

    const farmer = queryOne(`SELECT * FROM users WHERE id = 'usr_farmer'`);
    const owner = queryOne(`SELECT * FROM users WHERE id = 'usr_owner'`);
    const otherFarmer = { ...farmer, id: 'usr_farmer_other', name: 'Other Farmer' };
    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, village, status, verification_status)
       VALUES (?, ?, ?, ?, 'salt:hash', 'farmer', 'Village A', 'Active', 'APPROVED')`,
      [otherFarmer.id, otherFarmer.name, 'other@agrinova.test', '9999988888']
    );

    // 1. Overlapping booking against seeded BK-8901 (m_1: 2026-10-06 .. 2026-10-07) must throw 409
    assert.throws(
      () => createBooking({
        farmerUser: farmer,
        machineryId: 'm_1',
        startDate: '2026-10-07',
        endDate: '2026-10-09',
        farmLocation: 'North Plot'
      }),
      (err) => err.statusCode === 409 && /Double-Booking Conflict/i.test(err.message),
      'Rejects overlapping booking on m_1'
    );
    console.log('  ✓ Passed: Rejects overlapping booking against seeded reservation');

    // 2. Non-overlapping booking succeeds and computes server-side total
    const created = createBooking({
      farmerUser: farmer,
      machineryId: 'm_1',
      startDate: '2026-10-15',
      endDate: '2026-10-16',
      includeOperator: true,
      farmLocation: 'East Canal Plot'
    });
    assert.equal(created.status, 'REQUESTED');
    assert.equal(created.escrowStatus, 'SIMULATED_PENDING');
    assert.equal(created.days, 2);
    assert.equal(created.grossAmount, 6000); // 2 * (2500 + 500)
    assert.equal(created.commissionFee, 0);
    assert.equal(created.ownerId, 'usr_owner');
    console.log('  ✓ Passed: Creates non-overlapping booking with server-computed cost');

    // 3. Farmer cannot confirm own booking; Owner can confirm
    assert.throws(
      () => transitionBookingStatus({ bookingId: created.id, nextStatusRaw: 'CONFIRMED', actingUser: farmer }),
      (err) => err.statusCode === 403
    );
    const confirmed = transitionBookingStatus({ bookingId: created.id, nextStatusRaw: 'CONFIRMED', actingUser: owner });
    assert.equal(confirmed.status, 'CONFIRMED');
    console.log('  ✓ Passed: Enforces owner-only confirmation');

    // 4. Other farmer cannot cancel or pay for another farmer's booking
    assert.throws(
      () => transitionBookingStatus({ bookingId: created.id, nextStatusRaw: 'CANCELLED', actingUser: otherFarmer }),
      (err) => err.statusCode === 403
    );
    console.log('  ✓ Passed: Blocks cross-farmer cancellation');

    // 5. Invalid status transition rejected (CONFIRMED -> COMPLETED directly without IN_TRANSIT)
    assert.throws(
      () => transitionBookingStatus({ bookingId: created.id, nextStatusRaw: 'COMPLETED', actingUser: farmer }),
      (err) => err.statusCode === 400
    );
    console.log('  ✓ Passed: Rejects invalid state transition CONFIRMED -> COMPLETED');

    // 6. Cancellation frees slot and updates simulated payment status
    const cancelled = transitionBookingStatus({
      bookingId: created.id,
      nextStatusRaw: 'CANCELLED',
      actingUser: farmer,
      reason: 'Schedule changed'
    });
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.escrowStatus, 'SIMULATED_REFUNDED');

    const rebooked = createBooking({
      farmerUser: otherFarmer,
      machineryId: 'm_1',
      startDate: '2026-10-15',
      endDate: '2026-10-16',
      farmLocation: 'South Plot'
    });
    assert.equal(rebooked.status, 'REQUESTED');
    console.log('  ✓ Passed: Cancelled slot becomes re-bookable');

    console.log('\n📊 Production Booking Service Tests: All assertions passed.');
  } finally {
    if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  }
}

runBookingTests().catch((err) => {
  console.error('❌ Booking tests failed:', err);
  process.exit(1);
});
