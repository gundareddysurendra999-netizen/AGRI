import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { initDatabase, queryOne } from '../server/db/database.js';

const TEST_SECRET = 'test_marketplace_secret_minimum_32_characters_12345';
const DEMO_PW = 'AgriNova#2026';

async function startTestServer() {
  const dbPath = path.join(os.tmpdir(), `agrinova_mkt_test_${Date.now()}_${Math.random().toString(16).slice(2)}.db`);
  await initDatabase({ reset: true, seedDemo: true, dbPath, demoPassword: DEMO_PW });
  const config = loadConfig({ JWT_SECRET: TEST_SECRET, APP_MODE: 'demo', PORT: '0', DEMO_USER_PASSWORD: DEMO_PW });
  const app = createApp(config);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    close: () => new Promise((resolve) => {
      server.close(() => {
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
        resolve();
      });
    })
  };
}

async function req(baseUrl, endpoint, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(baseUrl, email, password, role) {
  const r = await req(baseUrl, '/auth/login', { method: 'POST', body: { email, password, role } });
  assert.equal(r.status, 200, `Login failed for ${email}`);
  return r.data.token;
}

async function runMarketplaceTests() {
  console.log('🧪 Running Ownership, Concurrency, Inventory & Notification Isolation Tests...\n');
  const srv = await startTestServer();
  try {
    // Register a second farmer
    const regF2 = await req(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'Farmer Two', email: 'farmer2@test.com', phone: '9876500002', password: 'Password123', role: 'farmer', village: 'Village B' }
    });
    assert.equal(regF2.status, 201);
    const farmer2Token = regF2.data.token;

    const farmer1Token = await login(srv.baseUrl, 'farmer@agrinova.demo', DEMO_PW, 'farmer');
    const owner1Token = await login(srv.baseUrl, 'owner@agrinova.demo', DEMO_PW, 'owner');
    const owner2Token = await login(srv.baseUrl, 'owner2@agrinova.demo', DEMO_PW, 'owner');
    const worker1Token = await login(srv.baseUrl, 'worker@agrinova.demo', DEMO_PW, 'worker');
    const worker2Token = await login(srv.baseUrl, 'worker2@agrinova.demo', DEMO_PW, 'worker');
    const supplier1Token = await login(srv.baseUrl, 'supplier@agrinova.demo', DEMO_PW, 'supplier');
    const supplier2Token = await login(srv.baseUrl, 'supplier2@agrinova.demo', DEMO_PW, 'supplier');
    const adminToken = await login(srv.baseUrl, 'admin@agrinova.demo', DEMO_PW, 'admin');

    // 1. Ownership isolation: Owner 2 cannot edit/delete Owner 1's machinery (m_1)
    const editOtherMach = await req(srv.baseUrl, '/machinery/m_1', {
      method: 'PUT',
      token: owner2Token,
      body: { pricePerDay: 9999 }
    });
    assert.equal(editOtherMach.status, 403);
    const delOtherMach = await req(srv.baseUrl, '/machinery/m_1', { method: 'DELETE', token: owner2Token });
    assert.equal(delOtherMach.status, 403);
    console.log('  ✓ Passed: Owner cannot edit or delete another owner machinery');

    // 2. Simultaneous machinery booking requests on overlapping dates -> 1 wins (201), 1 conflicts (409)
    const [bRes1, bRes2] = await Promise.all([
      req(srv.baseUrl, '/bookings', {
        method: 'POST',
        token: farmer1Token,
        body: { machineryId: 'm_1', startDate: '2026-11-10', endDate: '2026-11-12', farmLocation: 'Plot A' }
      }),
      req(srv.baseUrl, '/bookings', {
        method: 'POST',
        token: farmer2Token,
        body: { machineryId: 'm_1', startDate: '2026-11-11', endDate: '2026-11-13', farmLocation: 'Plot B' }
      })
    ]);
    const bookingStatuses = [bRes1.status, bRes2.status].sort();
    assert.deepEqual(bookingStatuses, [201, 409]);
    const winnerBooking = bRes1.status === 201 ? bRes1.data.data : bRes2.data.data;
    const loserToken = bRes1.status === 201 ? farmer2Token : farmer1Token;
    console.log('  ✓ Passed: Simultaneous overlapping machinery bookings yield 201 + 409');

    // 3. Other farmer cannot cancel or raise dispute on winnerBooking; Owner 2 cannot confirm Owner 1's booking
    const crossCancel = await req(srv.baseUrl, `/bookings/${winnerBooking.id}/status`, {
      method: 'PUT',
      token: loserToken,
      body: { status: 'CANCELLED' }
    });
    assert.equal(crossCancel.status, 403);

    const crossOwnerConfirm = await req(srv.baseUrl, `/bookings/${winnerBooking.id}/status`, {
      method: 'PUT',
      token: owner2Token,
      body: { status: 'CONFIRMED' }
    });
    assert.equal(crossOwnerConfirm.status, 403);

    const nonPartyDispute = await req(srv.baseUrl, `/bookings/${winnerBooking.id}/dispute`, {
      method: 'POST',
      token: loserToken,
      body: { reason: 'Trying to disrupt another booking' }
    });
    assert.equal(nonPartyDispute.status, 403);
    console.log('  ✓ Passed: Booking modification and dispute creation restricted to involved parties');

    // 4. Simultaneous overlapping worker hire requests -> 1 wins (201), 1 conflicts (409)
    const [hRes1, hRes2] = await Promise.all([
      req(srv.baseUrl, '/workers/hire', {
        method: 'POST',
        token: farmer1Token,
        body: { workerId: 'w_1', startDate: '2026-11-20', endDate: '2026-11-22', workType: 'Harvesting', location: 'Field 1' }
      }),
      req(srv.baseUrl, '/workers/hire', {
        method: 'POST',
        token: farmer2Token,
        body: { workerId: 'w_1', startDate: '2026-11-21', endDate: '2026-11-22', workType: 'Sowing', location: 'Field 2' }
      })
    ]);
    assert.deepEqual([hRes1.status, hRes2.status].sort(), [201, 409]);

    // Worker 2 cannot toggle Worker 1 availability
    const crossWorkerToggle = await req(srv.baseUrl, '/workers/w_1/availability', {
      method: 'PUT',
      token: worker2Token,
      body: { available: false }
    });
    assert.equal(crossWorkerToggle.status, 403);
    console.log('  ✓ Passed: Simultaneous overlapping worker hires yield 201 + 409; worker ownership enforced');

    // 5. Supplier ownership & transactional stock rollback
    const crossEditProd = await req(srv.baseUrl, '/products/p_1', {
      method: 'PUT',
      token: supplier2Token,
      body: { price: 1 }
    });
    assert.equal(crossEditProd.status, 403);

    // Order with p_1 (stock 45) qty 2 AND p_4 (stock 25) qty 999 -> must fail 409 AND roll back p_1 stock!
    const stockBefore = queryOne(`SELECT stock FROM products WHERE id = 'p_1'`).stock;
    const failedOrder = await req(srv.baseUrl, '/orders', {
      method: 'POST',
      token: farmer1Token,
      body: {
        items: [{ id: 'p_1', qty: 2 }, { id: 'p_4', qty: 999 }],
        deliveryAddress: 'North Field, Kisan Nagar'
      }
    });
    assert.equal(failedOrder.status, 409);
    const stockAfterRollback = queryOne(`SELECT stock FROM products WHERE id = 'p_1'`).stock;
    assert.equal(stockAfterRollback, stockBefore, 'p_1 stock must roll back completely on failed multi-item order');

    // Duplicate item IDs in same order exceeding stock must also fail
    const dupExceed = await req(srv.baseUrl, '/orders', {
      method: 'POST',
      token: farmer1Token,
      body: {
        items: [{ id: 'p_4', qty: 15 }, { id: 'p_4', qty: 15 }],
        deliveryAddress: 'North Field, Kisan Nagar'
      }
    });
    assert.equal(dupExceed.status, 409);

    // Valid order reduces stock; cancellation restores stock
    const validOrder = await req(srv.baseUrl, '/orders', {
      method: 'POST',
      token: farmer1Token,
      body: {
        items: [{ id: 'p_1', qty: 5 }],
        deliveryAddress: 'North Field, Kisan Nagar'
      }
    });
    assert.equal(validOrder.status, 201);
    assert.equal(queryOne(`SELECT stock FROM products WHERE id = 'p_1'`).stock, stockBefore - 5);

    const cancelOrder = await req(srv.baseUrl, `/orders/${validOrder.data.data.id}/status`, {
      method: 'PUT',
      token: farmer1Token,
      body: { status: 'CANCELLED', reason: 'Ordered wrong bag size' }
    });
    assert.equal(cancelOrder.status, 200);
    assert.equal(cancelOrder.data.data.paymentStatus, 'SIMULATED_REFUNDED');
    assert.equal(queryOne(`SELECT stock FROM products WHERE id = 'p_1'`).stock, stockBefore);
    console.log('  ✓ Passed: Supplier ownership, stock validation, rollback on failure, and cancel stock restore verified');

    // 6. Dispute resolution permissions
    const ownerTokenForWinner = winnerBooking.ownerId === 'usr_owner' ? owner1Token : owner2Token;
    const partyTokenForWinner = bRes1.status === 201 ? farmer1Token : farmer2Token;
    const openDisp = await req(srv.baseUrl, `/bookings/${winnerBooking.id}/dispute`, {
      method: 'POST',
      token: partyTokenForWinner,
      body: { reason: 'Machine arrived late by 3 hours' }
    });
    assert.equal(openDisp.status, 201);
    const disputeId = openDisp.data.data.id;

    // Non-admin cannot resolve dispute
    const farmerResolve = await req(srv.baseUrl, `/admin/disputes/${disputeId}/resolve`, {
      method: 'PUT',
      token: partyTokenForWinner,
      body: { resolution: 'Self resolved' }
    });
    assert.equal(farmerResolve.status, 403);

    const adminResolve = await req(srv.baseUrl, `/admin/disputes/${disputeId}/resolve`, {
      method: 'PUT',
      token: adminToken,
      body: { resolution: 'Partial simulated refund approved by Admin' }
    });
    assert.equal(adminResolve.status, 200);
    assert.equal(adminResolve.data.data.resolvedByUserId, 'usr_admin');
    console.log('  ✓ Passed: Dispute creation & admin-only resolution with actor tracking verified');

    // 7. Notifications isolation per user
    const f1Notifs = await req(srv.baseUrl, '/notifications', { token: farmer1Token });
    const f2Notifs = await req(srv.baseUrl, '/notifications', { token: farmer2Token });
    assert.ok(f1Notifs.data.data.every(n => n.userId === 'usr_farmer'));
    assert.ok(f2Notifs.data.data.every(n => n.userId !== 'usr_farmer'));

    if (f1Notifs.data.data.length > 0) {
      const f1NotifId = f1Notifs.data.data[0].id;
      const crossRead = await req(srv.baseUrl, `/notifications/${f1NotifId}/read`, { method: 'PUT', token: farmer2Token });
      assert.equal(crossRead.status, 403);
    }

    const delF2Notifs = await req(srv.baseUrl, '/notifications', { method: 'DELETE', token: farmer2Token });
    assert.equal(delF2Notifs.status, 200);
    const f1NotifsAfter = await req(srv.baseUrl, '/notifications', { token: farmer1Token });
    assert.ok(f1NotifsAfter.data.data.length > 0, 'Deleting farmer2 notifications must not delete farmer1 notifications');
    console.log('  ✓ Passed: Notifications scoped strictly to recipient user');

    // 8. Booked-slots preview, two-way reviews & owner/worker bootstrap payment ledger
    const machSlots = await req(srv.baseUrl, '/machinery/m_1/booked-slots');
    assert.equal(machSlots.status, 200);
    assert.ok(Array.isArray(machSlots.data.data));

    const completeRevBooking = await req(srv.baseUrl, '/bookings', {
      method: 'POST',
      token: farmer1Token,
      body: {
        machineryId: 'm_1',
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        includeOperator: false,
        farmLocation: 'South Plot'
      }
    });
    assert.equal(completeRevBooking.status, 201);
    const revBookingId = completeRevBooking.data.data.id;

    // Booked-slots now includes our active booking range
    const machSlotsAfter = await req(srv.baseUrl, '/machinery/m_1/booked-slots');
    assert.ok(machSlotsAfter.data.data.some(s => s.startDate === '2026-12-20' && s.endDate === '2026-12-21'));

    await req(srv.baseUrl, `/bookings/${revBookingId}/status`, { method: 'PUT', token: owner1Token, body: { status: 'CONFIRMED' } });
    await req(srv.baseUrl, `/bookings/${revBookingId}/status`, { method: 'PUT', token: farmer1Token, body: { status: 'PAYMENT_CONFIRMED' } });
    await req(srv.baseUrl, `/bookings/${revBookingId}/status`, { method: 'PUT', token: owner1Token, body: { status: 'IN_TRANSIT' } });
    const doneBooking = await req(srv.baseUrl, `/bookings/${revBookingId}/status`, { method: 'PUT', token: farmer1Token, body: { status: 'COMPLETED' } });
    assert.equal(doneBooking.status, 200);

    // Non-party farmer2 cannot review farmer1's booking
    const badReviewer = await req(srv.baseUrl, '/reviews', {
      method: 'POST',
      token: farmer2Token,
      body: { targetType: 'booking', targetId: revBookingId, rating: 4, comment: 'Intruder' }
    });
    assert.equal(badReviewer.status, 403);

    // Farmer1 & Owner1 both submit two-way reviews
    const f1Review = await req(srv.baseUrl, '/reviews', {
      method: 'POST',
      token: farmer1Token,
      body: { targetType: 'booking', targetId: revBookingId, rating: 5, comment: 'Smooth tractor delivery!' }
    });
    assert.equal(f1Review.status, 201);

    const o1Review = await req(srv.baseUrl, '/reviews', {
      method: 'POST',
      token: owner1Token,
      body: { targetType: 'booking', targetId: revBookingId, rating: 5, comment: 'Great farmer, returned on time.' }
    });
    assert.equal(o1Review.status, 201);

    const dupReview = await req(srv.baseUrl, '/reviews', {
      method: 'POST',
      token: farmer1Token,
      body: { targetType: 'booking', targetId: revBookingId, rating: 4 }
    });
    assert.equal(dupReview.status, 409);

    const ownerBoot = await req(srv.baseUrl, '/bootstrap', { token: owner1Token });
    assert.equal(ownerBoot.status, 200);
    assert.ok(Array.isArray(ownerBoot.data.data.paymentTransactions) && ownerBoot.data.data.paymentTransactions.length > 0);
    assert.ok(ownerBoot.data.data.myReviewedKeys.includes(`booking:${revBookingId}`));
    console.log('  ✓ Passed: Booked slots, two-way reviews, and owner ledger bootstrap verified');

    // 9. Delivery tracking table sync + provider update & authorization
    const f1Deliveries = await req(srv.baseUrl, '/deliveries', { token: farmer1Token });
    assert.equal(f1Deliveries.status, 200);
    const revDel = f1Deliveries.data.data.find(d => d.referenceType === 'booking' && d.referenceId === revBookingId);
    assert.ok(revDel && revDel.status === 'DELIVERED', 'Completed booking auto-syncs delivery record');

    const badDelUpdate = await req(srv.baseUrl, `/deliveries/${revDel.id}`, {
      method: 'PUT',
      token: farmer1Token,
      body: { carrierName: 'Unauthorized' }
    });
    assert.equal(badDelUpdate.status, 403);

    const ownerDelUpdate = await req(srv.baseUrl, `/deliveries/${revDel.id}`, {
      method: 'PUT',
      token: owner1Token,
      body: {
        status: 'DELIVERED',
        carrierName: 'Balwant Transport',
        carrierPhone: '9876543210',
        vehicleInfo: 'Tractor Carrier PB-10-XX-9001',
        trackingNotes: 'Dropped at South Plot gate'
      }
    });
    assert.equal(ownerDelUpdate.status, 200);
    assert.equal(ownerDelUpdate.data.data.carrierName, 'Balwant Transport');
    assert.equal(ownerDelUpdate.data.data.vehicleInfo, 'Tractor Carrier PB-10-XX-9001');
    console.log('  ✓ Passed: Delivery tracking persistence & sender-only updates verified');

    // 10. Supplier strictly manages Seeds/Fertilizers/Bio-pesticides/Tools/Other (+ proof), NOT machinery
    const supNoProof = await req(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'No Proof Supplier',
        email: 'noproof@test.com',
        phone: '9876541111',
        password: 'Password123',
        role: 'supplier',
        village: 'Village A',
        storeName: 'Empty Hands Store'
      }
    });
    assert.equal(supNoProof.status, 400, 'Supplier registration without store proof and initial supply item must be rejected');

    const supWithProof = await req(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'Verified Proof Supplier',
        email: 'withproof@test.com',
        phone: '9876542222',
        password: 'Password123',
        role: 'supplier',
        village: 'Village B',
        storeName: 'Agro Seed & Fertilizer Hub',
        storeProofDoc: 'LIC-PB10-AGRO-2026',
        productName: 'Groundnut Certified Seeds G-20',
        productCategory: 'Seeds',
        productPrice: 1200,
        productUnit: '25 kg Bag',
        productStock: 40
      }
    });
    assert.equal(supWithProof.status, 201);
    assert.equal(supWithProof.data.user.storeProofDoc, 'LIC-PB10-AGRO-2026');
    const newSupId = supWithProof.data.user.id;
    const newSupToken = supWithProof.data.token;

    // Supplier cannot post machinery (owner role handles machinery)
    const supMachBlocked = await req(srv.baseUrl, '/machinery', {
      method: 'POST',
      token: newSupToken,
      body: { name: 'Tractor Not Allowed', category: 'tractor', pricePerDay: 2000, village: 'Village B', proofDoc: 'RC-X1' }
    });
    assert.equal(supMachBlocked.status, 403, 'Suppliers manage Seeds/Fertilizers/Supplies, not rental machinery');

    // Before Admin approval, supplier can manage their own catalog (single & batch) but items are hidden publicly
    const preApproveBatch = await req(srv.baseUrl, '/products', {
      method: 'POST',
      token: newSupToken,
      body: {
        items: [
          { name: 'Organic Potash Fertilizer', category: 'Fertilizers', price: 950, unit: '50 kg Bag', stock: 25 },
          { name: 'Neem Bio-Pesticide 1L', category: 'Bio-pesticides', price: 420, unit: '1 Litre', stock: 30 }
        ]
      }
    });
    assert.equal(preApproveBatch.status, 201);
    assert.equal(preApproveBatch.data.data.length, 2);
    assert.equal(preApproveBatch.data.data[0].sellerVerified, false);

    const pubBeforeApprove = await req(srv.baseUrl, '/products');
    assert.ok(!pubBeforeApprove.data.data.some(p => p.supplierId === newSupId), 'Unapproved supplier items hidden from public store');

    // Admin can directly approve an individual product (also activates supplier & publishes to farmers)
    const approveOneProd = await req(srv.baseUrl, `/admin/products/${preApproveBatch.data.data[1].id}/verification`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'APPROVED' }
    });
    assert.equal(approveOneProd.status, 200);
    assert.equal(approveOneProd.data.data.sellerVerified, true);

    const pubAfterApprove = await req(srv.baseUrl, '/products');
    assert.ok(pubAfterApprove.data.data.some(p => p.id === preApproveBatch.data.data[1].id), 'Approved supplier item visible to farmers immediately');

    // Approve the new supplier via Admin -> all remaining items go live publicly
    const approveSup = await req(srv.baseUrl, `/admin/verification/${newSupId}/approve`, {
      method: 'PUT',
      token: adminToken
    });
    assert.equal(approveSup.status, 200);

    const supBoot = await req(srv.baseUrl, '/bootstrap', { token: newSupToken });
    assert.equal(supBoot.status, 200);
    assert.equal(supBoot.data.data.machinery, undefined, 'Supplier bootstrap does not include machinery');
    assert.equal(supBoot.data.data.products.length, 3, 'Supplier has initial item + 2 batch items');

    const delProdItem = await req(srv.baseUrl, `/products/${preApproveBatch.data.data[0].id}`, {
      method: 'DELETE',
      token: newSupToken
    });
    assert.equal(delProdItem.status, 200);
    console.log('  ✓ Passed: Supplier Seeds/Fertilizers proof, single/batch CRUD & isolation from Machinery verified');

    // 11. Owner registration requires machine proof & Admin machinery verification states (APPROVED / PENDING / NEEDS_PROOF / REJECTED)
    const ownerNoProof = await req(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'No Proof Owner',
        email: 'ownernoproof@test.com',
        phone: '9876548888',
        password: 'Password123',
        role: 'owner',
        village: 'Village A',
        pan: 'ABCDE1234G',
        bankAccount: '9988776655',
        ifsc: 'SBIN0001122'
      }
    });
    assert.equal(ownerNoProof.status, 400, 'Owner registration without machine proof must be rejected');

    const ownerWithProof = await req(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'Proof Owner',
        email: 'ownerwithproof@test.com',
        phone: '9876549999',
        password: 'Password123',
        role: 'owner',
        village: 'Village A',
        pan: 'ABCDE1234H',
        bankAccount: '9988776656',
        ifsc: 'SBIN0001122',
        machineName: 'Mahindra Arjun Novo 605',
        machineCategory: 'tractor',
        machinePricePerDay: 2400,
        machineProofDoc: 'RC-PB10-OWN-6050'
      }
    });
    assert.equal(ownerWithProof.status, 201);
    assert.equal(ownerWithProof.data.user.machineProofDoc, 'RC-PB10-OWN-6050');
    const ownerBoot2 = await req(srv.baseUrl, '/bootstrap', { token: ownerWithProof.data.token });
    assert.equal(ownerBoot2.status, 200);
    assert.equal(ownerBoot2.data.data.machinery.length, 1);
    const ownerMachId = ownerBoot2.data.data.machinery[0].id;
    assert.equal(ownerBoot2.data.data.machinery[0].proofDoc, 'RC-PB10-OWN-6050');

    const nonAdminReview = await req(srv.baseUrl, `/admin/machinery/${ownerMachId}/verification`, {
      method: 'PUT',
      token: ownerWithProof.data.token,
      body: { status: 'APPROVED' }
    });
    assert.equal(nonAdminReview.status, 403);

    const reqNeedsProof = await req(srv.baseUrl, `/admin/machinery/${ownerMachId}/verification`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'NEEDS_PROOF', note: 'Upload front RC photo with serial number visible' }
    });
    assert.equal(reqNeedsProof.status, 200);
    assert.equal(reqNeedsProof.data.data.verificationStatus, 'NEEDS_PROOF');
    assert.equal(reqNeedsProof.data.data.isVerified, false);

    // Owner updates proof -> returns to PENDING for Admin re-review
    const ownerResubmit = await req(srv.baseUrl, `/machinery/${ownerMachId}`, {
      method: 'PUT',
      token: ownerWithProof.data.token,
      body: { proofDoc: 'RC-PB10-OWN-UPDATED-PHOTO-2026' }
    });
    assert.equal(ownerResubmit.status, 200);
    assert.equal(ownerResubmit.data.data.verificationStatus, 'PENDING');
    assert.equal(ownerResubmit.data.data.proofDoc, 'RC-PB10-OWN-UPDATED-PHOTO-2026');

    const adminRejectMach = await req(srv.baseUrl, `/admin/machinery/${ownerMachId}/verification`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'REJECTED', note: 'Serial mismatch in photo' }
    });
    assert.equal(adminRejectMach.status, 200);
    assert.equal(adminRejectMach.data.data.verificationStatus, 'REJECTED');

    const adminAcceptMach = await req(srv.baseUrl, `/admin/machinery/${ownerMachId}/verification`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'APPROVED', note: 'Verified RC & machine photo' }
    });
    assert.equal(adminAcceptMach.status, 200);
    assert.equal(adminAcceptMach.data.data.verificationStatus, 'APPROVED');
    assert.equal(adminAcceptMach.data.data.isVerified, true);
    console.log('  ✓ Passed: Owner machine proof registration & Admin APPROVED/PENDING/NEEDS_PROOF/REJECTED states verified');

    // Suppress unused variable lint warnings
    assert.ok(ownerTokenForWinner && worker1Token && supplier1Token);

    console.log('\n📊 Marketplace Integration Tests: All assertions passed.');
  } finally {
    await srv.close();
  }
}

runMarketplaceTests().catch((err) => {
  console.error('❌ Marketplace tests failed:', err);
  process.exit(1);
});
