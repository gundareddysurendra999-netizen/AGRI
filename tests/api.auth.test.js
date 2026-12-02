import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { initDatabase, run } from '../server/db/database.js';
import { createSignedToken } from '../server/utils/auth.js';

const TEST_SECRET = 'test_strong_jwt_secret_minimum_32_characters_987654';

async function startTestServer(appMode = 'production') {
  const dbPath = path.join(os.tmpdir(), `agrinova_auth_test_${Date.now()}_${Math.random().toString(16).slice(2)}.db`);
  await initDatabase({ reset: true, seedDemo: true, dbPath });
  const config = loadConfig({
    JWT_SECRET: TEST_SECRET,
    APP_MODE: appMode,
    PORT: '0'
  });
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

async function jsonReq(baseUrl, endpoint, { method = 'GET', token = null, body = null } = {}) {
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

function makeExpiredToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    role: user.role,
    email: user.email,
    iat: now - 7200,
    exp: now - 3600
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', TEST_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

async function runAuthTests() {
  console.log('🧪 Running Authentication, Authorization & Data Exposure Tests...\n');

  // 1. Config fails safely if JWT_SECRET missing, weak, or hardcoded fallback
  assert.throws(() => loadConfig({}), /JWT_SECRET/i);
  assert.throws(() => loadConfig({ JWT_SECRET: 'too_short' }), /JWT_SECRET/i);
  assert.throws(() => loadConfig({ JWT_SECRET: 'agrinova_dev_secret_2026' }), /JWT_SECRET/i);
  console.log('  ✓ Passed: loadConfig rejects missing, short, and insecure JWT_SECRET');

  const srv = await startTestServer('production');
  try {
    // 2. Unauthenticated requests to protected routes must return 401
    for (const ep of [
      '/bootstrap',
      '/auth/me',
      '/users',
      '/bookings',
      '/orders',
      '/workers/hires',
      '/disputes',
      '/notifications',
      '/admin/verification',
      '/admin/analytics',
      '/admin/db-tables'
    ]) {
      const r = await jsonReq(srv.baseUrl, ep);
      assert.equal(r.status, 401, `GET ${ep} without token must return 401`);
    }
    console.log('  ✓ Passed: All protected routes reject missing token with 401');

    // 3. Public overview exposes no users, bookings, orders, disputes, or audit logs
    const pub = await jsonReq(srv.baseUrl, '/public/overview');
    assert.equal(pub.status, 200);
    assert.equal(pub.data.data.users, undefined);
    assert.equal(pub.data.data.bookings, undefined);
    assert.equal(pub.data.data.orders, undefined);
    assert.equal(pub.data.data.disputes, undefined);
    assert.equal(pub.data.data.auditLogs, undefined);
    console.log('  ✓ Passed: /public/overview exposes no private records');

    // 4. Invalid and expired tokens rejected with 401
    const badTok = await jsonReq(srv.baseUrl, '/auth/me', { token: 'invalid.jwt.token' });
    assert.equal(badTok.status, 401);

    const expiredTok = makeExpiredToken({ id: 'usr_farmer', role: 'farmer', email: 'farmer@agrinova.demo' });
    const expRes = await jsonReq(srv.baseUrl, '/auth/me', { token: expiredTok });
    assert.equal(expRes.status, 401);
    assert.match(expRes.data.message, /expired/i);
    console.log('  ✓ Passed: Invalid and expired tokens rejected with 401');

    // 5. Public registration rejects admin role and weak passwords
    const adminReg = await jsonReq(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'Attacker', email: 'hack@test.com', phone: '9876543210', password: 'StrongPass123', role: 'admin' }
    });
    assert.equal(adminReg.status, 403);

    const weakPwReg = await jsonReq(srv.baseUrl, '/auth/register', {
      method: 'POST',
      body: { name: 'Farmer', email: 'weak@test.com', phone: '9876543210', password: 'short', role: 'farmer' }
    });
    assert.equal(weakPwReg.status, 400);
    console.log('  ✓ Passed: Rejects admin registration (403) and weak passwords (400)');

    // 6. Role-only login fallback removed & empty password_hash rejected
    const roleOnlyLogin = await jsonReq(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { role: 'admin' }
    });
    assert.equal(roleOnlyLogin.status, 400);

    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, village, status, verification_status)
       VALUES ('usr_nopass', 'NoPass', 'nopass@test.com', '9000011111', '', 'farmer', 'Village A', 'Active', 'APPROVED')`
    );
    const emptyHashLogin = await jsonReq(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'nopass@test.com', password: 'anything' }
    });
    assert.equal(emptyHashLogin.status, 401);
    console.log('  ✓ Passed: Rejects role-only login and empty password_hash accounts');

    // 7. Wrong role rejected with 403
    const farmerLogin = await jsonReq(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'farmer@agrinova.demo', password: process.env.DEMO_USER_PASSWORD || 'AgriNova#2026', role: 'farmer' }
    });
    assert.equal(farmerLogin.status, 200);
    const farmerToken = farmerLogin.data.token;

    for (const adminEp of ['/users', '/admin/analytics', '/admin/verification', '/admin/db-tables']) {
      const r = await jsonReq(srv.baseUrl, adminEp, { token: farmerToken });
      assert.equal(r.status, 403, `Farmer calling ${adminEp} must return 403`);
    }
    const farmerPostMach = await jsonReq(srv.baseUrl, '/machinery', {
      method: 'POST',
      token: farmerToken,
      body: { name: 'Unauthorized Tractor', category: 'tractor', pricePerDay: 1500, village: 'Village A' }
    });
    assert.equal(farmerPostMach.status, 403);
    console.log('  ✓ Passed: Wrong role requests return 403 Forbidden');

    // 8. Signed token expiry claim is present
    const validDecoded = JSON.parse(Buffer.from(createSignedToken({ id: 'u1', role: 'farmer', email: 'a@b.c' }, TEST_SECRET, 600).split('.')[1], 'base64url').toString());
    assert.ok(validDecoded.exp > validDecoded.iat);

    // 9. Account profile update & password change
    const unauthProf = await jsonReq(srv.baseUrl, '/auth/profile', { method: 'PUT', body: { name: 'Hacker' } });
    assert.equal(unauthProf.status, 401);

    const profUpdate = await jsonReq(srv.baseUrl, '/auth/profile', {
      method: 'PUT',
      token: farmerToken,
      body: { name: 'Ramesh Updated', phone: '+91 98765-99999', village: 'Village B' }
    });
    assert.equal(profUpdate.status, 200);
    assert.equal(profUpdate.data.user.name, 'Ramesh Updated');
    assert.equal(profUpdate.data.user.village, 'Village B');

    const badPassChange = await jsonReq(srv.baseUrl, '/auth/password', {
      method: 'PUT',
      token: farmerToken,
      body: { currentPassword: 'WrongPassword1', newPassword: 'NewStrongPass99', confirmPassword: 'NewStrongPass99' }
    });
    assert.equal(badPassChange.status, 401);

    const okPassChange = await jsonReq(srv.baseUrl, '/auth/password', {
      method: 'PUT',
      token: farmerToken,
      body: {
        currentPassword: process.env.DEMO_USER_PASSWORD || 'AgriNova#2026',
        newPassword: 'NewStrongPass99',
        confirmPassword: 'NewStrongPass99'
      }
    });
    assert.equal(okPassChange.status, 200);

    const oldPwLogin = await jsonReq(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'farmer@agrinova.demo', password: process.env.DEMO_USER_PASSWORD || 'AgriNova#2026', role: 'farmer' }
    });
    assert.equal(oldPwLogin.status, 401);

    const newPwLogin = await jsonReq(srv.baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'farmer@agrinova.demo', password: 'NewStrongPass99', role: 'farmer' }
    });
    assert.equal(newPwLogin.status, 200);
    console.log('  ✓ Passed: Account profile update and password change verified');

    // 10. Auth rate limiter (429 after max attempts) & configurable CORS header
    const rlDbPath = path.join(os.tmpdir(), `agrinova_rl_test_${Date.now()}.db`);
    await initDatabase({ reset: true, seedDemo: true, dbPath: rlDbPath });
    const rlConfig = loadConfig({
      JWT_SECRET: TEST_SECRET,
      APP_MODE: 'production',
      PORT: '0',
      AUTH_RATE_LIMIT_MAX: '3',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      CORS_ORIGIN: 'http://localhost:5000'
    });
    const rlApp = createApp(rlConfig);
    const rlServer = await new Promise((resolve) => {
      const s = rlApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const rlUrl = `http://127.0.0.1:${rlServer.address().port}/api/v1`;
      for (let i = 0; i < 3; i++) {
        const attempt = await jsonReq(rlUrl, '/auth/login', {
          method: 'POST',
          body: { email: 'farmer@agrinova.demo', password: 'WrongPassword1', role: 'farmer' }
        });
        assert.equal(attempt.status, 401);
      }
      const blocked = await jsonReq(rlUrl, '/auth/login', {
        method: 'POST',
        body: { email: 'farmer@agrinova.demo', password: 'WrongPassword1', role: 'farmer' }
      });
      assert.equal(blocked.status, 429, '4th auth attempt within window must be rate-limited with 429');
      console.log('  ✓ Passed: Auth rate limiter enforces 429 Too Many Requests');
    } finally {
      await new Promise((resolve) => rlServer.close(() => {
        if (fs.existsSync(rlDbPath)) fs.unlinkSync(rlDbPath);
        resolve();
      }));
    }

    console.log('\n📊 Auth & Security Tests: All assertions passed.');
  } finally {
    await srv.close();
  }
}

runAuthTests().catch((err) => {
  console.error('❌ Auth tests failed:', err);
  process.exit(1);
});
