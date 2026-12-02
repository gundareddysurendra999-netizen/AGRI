import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { initDatabase, queryOne } from '../server/db/database.js';

const TEST_SECRET = 'test_e2e_jwt_secret_minimum_32_characters_abcdef';
const DEMO_PW = 'AgriNova#2026';

async function startCleanServer() {
  const dbPath = path.join(os.tmpdir(), `agrinova_e2e_${Date.now()}.db`);
  await initDatabase({ reset: true, seedDemo: true, dbPath, demoPassword: DEMO_PW });
  const config = loadConfig({ JWT_SECRET: TEST_SECRET, APP_MODE: 'production', PORT: '0', DEMO_USER_PASSWORD: DEMO_PW });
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

async function api(baseUrl, ep, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${ep}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runE2ETests() {
  console.log('🧪 Running Full End-to-End Lifecycle Tests...\n');
  const srv = await startCleanServer();

  try {
    // Login admin
    const adminLogin = await api(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'admin@agrinova.demo', password: DEMO_PW, role: 'admin' }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    // 1. E2E Admin Verification + Owner Listing
    const regOwner = await api(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'Harbans Singh',
        email: 'harbans@e2e.test',
        phone: '9876543290',
        password: 'OwnerPass123',
        role: 'owner',
        village: 'Village A',
        pan: 'ABCDE9999F',
        bankAccount: '1122334455',
        ifsc: 'HDFC0009999',
        machineName: 'E2E Registration Tractor 55HP',
        machineCategory: 'tractor',
        machinePricePerDay: 2000,
        machineProofDoc: 'RC-PB10-E2E-0001'
      }
    });
    assert.equal(regOwner.status, 201);
    assert.equal(regOwner.data.user.verificationStatus, 'PENDING');
    const newOwnerToken = regOwner.data.token;
    const newOwnerId = regOwner.data.user.id;

    // Unapproved owner blocked from publishing
    const blockedMach = await api(srv.baseUrl, '/machinery', {
      method: 'POST',
      token: newOwnerToken,
      body: { name: 'E2E Tractor 60HP', category: 'tractor', pricePerDay: 2100, village: 'Village A' }
    });
    assert.equal(blockedMach.status, 403);

    // Admin approves owner
    const approveRes = await api(srv.baseUrl, `/admin/verification/${newOwnerId}/approve`, {
      method: 'PUT',
      token: adminToken
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.user.verificationStatus, 'APPROVED');

    // Approved owner publishes machinery
    const pubMach = await api(srv.baseUrl, '/machinery', {
      method: 'POST',
      token: newOwnerToken,
      body: {
        name: 'E2E Swaraj 855 FE',
        category: 'tractor',
        pricePerDay: 2200,
        rateUnit: 'day',
        village: 'Village A',
        operatingCondition: 'Excellent',
        proofDoc: 'RC-PB10-E2E-855FE'
      }
    });
    assert.equal(pubMach.status, 201);
    const machId = pubMach.data.data.id;
    console.log('  ✓ Passed: E2E Admin verification & owner machinery listing');

    // 2. E2E Farmer Booking Lifecycle
    const regFarmer = await api(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        name: 'Kishan Lal',
        email: 'kishan@e2e.test',
        phone: '9876543291',
        password: 'FarmerPass123',
        role: 'farmer',
        village: 'Village B'
      }
    });
    assert.equal(regFarmer.status, 201);
    const farmerToken = regFarmer.data.token;

    const bookRes = await api(srv.baseUrl, '/bookings', {
      method: 'POST',
      token: farmerToken,
      body: {
        machineryId: machId,
        startDate: '2026-12-10',
        endDate: '2026-12-11',
        includeOperator: true,
        farmLocation: 'South Canal Plot'
      }
    });
    assert.equal(bookRes.status, 201);
    const bookingId = bookRes.data.data.id;
    assert.equal(bookRes.data.data.grossAmount, 5400); // 2 * (2200 + 500)
    assert.equal(bookRes.data.data.status, 'REQUESTED');

    // Owner accepts -> Farmer simulates payment -> Owner dispatches -> Owner working -> Farmer completes
    assert.equal((await api(srv.baseUrl, `/bookings/${bookingId}/status`, { method: 'PUT', token: newOwnerToken, body: { status: 'CONFIRMED' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/bookings/${bookingId}/status`, { method: 'PUT', token: farmerToken, body: { status: 'PAYMENT_CONFIRMED' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/bookings/${bookingId}/status`, { method: 'PUT', token: newOwnerToken, body: { status: 'IN_TRANSIT' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/bookings/${bookingId}/status`, { method: 'PUT', token: newOwnerToken, body: { status: 'WORKING' } })).status, 200);
    const finalBook = await api(srv.baseUrl, `/bookings/${bookingId}/status`, { method: 'PUT', token: farmerToken, body: { status: 'COMPLETED' } });
    assert.equal(finalBook.status, 200);
    assert.equal(finalBook.data.data.escrowStatus, 'SIMULATED_RELEASED');
    console.log('  ✓ Passed: E2E Machinery booking lifecycle (REQUESTED -> COMPLETED)');

    // 3. E2E Worker Hiring Lifecycle
    const workerLogin = await api(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'worker@agrinova.demo', password: DEMO_PW, role: 'worker' }
    });
    const workerToken = workerLogin.data.token;
    const jobsBefore = queryOne(`SELECT completed_jobs FROM workers WHERE id = 'w_1'`).completed_jobs;

    const hireRes = await api(srv.baseUrl, '/workers/hire', {
      method: 'POST',
      token: farmerToken,
      body: { workerId: 'w_1', startDate: '2026-12-15', endDate: '2026-12-16', workType: 'Paddy Harvesting', location: 'Plot 5' }
    });
    assert.equal(hireRes.status, 201);
    const hireId = hireRes.data.data.id;

    assert.equal((await api(srv.baseUrl, `/workers/hire/${hireId}/status`, { method: 'PUT', token: workerToken, body: { status: 'ACCEPTED' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/workers/hire/${hireId}/status`, { method: 'PUT', token: workerToken, body: { status: 'IN_PROGRESS' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/workers/hire/${hireId}/status`, { method: 'PUT', token: workerToken, body: { status: 'WORKER_COMPLETED' } })).status, 200);
    const doneHire = await api(srv.baseUrl, `/workers/hire/${hireId}/status`, { method: 'PUT', token: farmerToken, body: { status: 'COMPLETED' } });
    assert.equal(doneHire.status, 200);
    assert.equal(doneHire.data.data.workerConfirmed, true);
    assert.equal(doneHire.data.data.farmerConfirmed, true);
    assert.equal(queryOne(`SELECT completed_jobs FROM workers WHERE id = 'w_1'`).completed_jobs, jobsBefore + 1);
    console.log('  ✓ Passed: E2E Worker hiring lifecycle with mutual completion confirmation');

    // 4. E2E Supplier Order Lifecycle
    const supplierLogin = await api(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'supplier@agrinova.demo', password: DEMO_PW, role: 'supplier' }
    });
    const supplierToken = supplierLogin.data.token;

    const orderRes = await api(srv.baseUrl, '/orders', {
      method: 'POST',
      token: farmerToken,
      body: { items: [{ id: 'p_1', qty: 3 }], deliveryAddress: 'Village B Main Road' }
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.data.id;
    assert.equal(orderRes.data.data.items.length, 1);
    assert.equal(orderRes.data.data.items[0].quantity, 3);

    assert.equal((await api(srv.baseUrl, `/orders/${orderId}/status`, { method: 'PUT', token: supplierToken, body: { status: 'PACKED' } })).status, 200);
    assert.equal((await api(srv.baseUrl, `/orders/${orderId}/status`, { method: 'PUT', token: supplierToken, body: { status: 'DISPATCHED' } })).status, 200);
    const deliv = await api(srv.baseUrl, `/orders/${orderId}/status`, { method: 'PUT', token: farmerToken, body: { status: 'DELIVERED' } });
    assert.equal(deliv.status, 200);
    assert.equal(deliv.data.data.status, 'DELIVERED');
    console.log('  ✓ Passed: E2E Supplier order lifecycle (PLACED -> DELIVERED)');

    console.log('\n📊 E2E Lifecycle Tests: All assertions passed.');
  } finally {
    await srv.close();
  }
}

runE2ETests().catch((err) => {
  console.error('❌ E2E tests failed:', err);
  process.exit(1);
});
