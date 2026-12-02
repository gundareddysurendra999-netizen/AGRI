import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase, queryAll, queryOne, run } from '../server/db/database.js';

async function runDatabaseTests() {
  console.log('🧪 Running Clean & Seeded SQLite Database Tests...\n');

  const cleanDbPath = path.join(os.tmpdir(), `agrinova_clean_${Date.now()}.db`);
  const seededDbPath = path.join(os.tmpdir(), `agrinova_seeded_${Date.now()}.db`);

  try {
    // A. Clean database (no demo users/listings)
    await initDatabase({ reset: true, seedDemo: false, seedVillages: true, dbPath: cleanDbPath });
    assert.ok(fs.existsSync(cleanDbPath), 'Clean SQLite DB file created');

    const tables = queryAll(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
    const tableNames = tables.map(t => t.name).sort();
    for (const expected of [
      'audit_logs', 'bookings', 'deliveries', 'disputes', 'machinery', 'notifications',
      'order_items', 'orders', 'payment_transactions', 'products', 'reviews', 'users', 'villages', 'worker_hires', 'workers'
    ]) {
      assert.ok(tableNames.includes(expected), `Schema includes table ${expected}`);
    }
    assert.equal(tableNames.length, 15, 'Should initialize all 15 relational tables');
    assert.equal(queryOne(`SELECT COUNT(*) AS cnt FROM users`).cnt, 0, 'Clean DB has 0 users');
    assert.equal(queryOne(`SELECT COUNT(*) AS cnt FROM bookings`).cnt, 0, 'Clean DB has 0 bookings');
    assert.equal(queryOne(`SELECT COUNT(*) AS cnt FROM villages`).cnt, 4, 'Clean DB has 4 reference villages');
    console.log('  ✓ Passed: Clean database initializes 15 tables with 0 user/transaction rows');

    // Foreign key check on clean DB: inserting machinery with non-existent owner_id must fail
    assert.throws(
      () => run(
        `INSERT INTO machinery (id, owner_id, owner_name, name, category, price_per_day, village)
         VALUES ('m_bad', 'nonexistent_owner', 'Ghost', 'Bad Tractor', 'tractor', 1000, 'Village A')`
      ),
      /FOREIGN KEY constraint failed/i
    );
    console.log('  ✓ Passed: Foreign key constraints enforced on machinery.owner_id');

    // B. Seeded database
    await initDatabase({ reset: true, seedDemo: true, dbPath: seededDbPath });
    assert.ok(fs.existsSync(seededDbPath), 'Seeded SQLite DB file created');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM users`).cnt >= 11, 'Seeded DB has all demo users');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM machinery`).cnt >= 7, 'Seeded DB has 7 machinery listings');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM workers`).cnt >= 4, 'Seeded DB has 4 worker profiles');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM order_items`).cnt >= 1, 'Seeded DB populates order_items');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM payment_transactions`).cnt >= 3, 'Seeded DB populates payment_transactions');

    const usersMissingHash = queryOne(`SELECT COUNT(*) AS cnt FROM users WHERE password_hash IS NULL OR password_hash = ''`).cnt;
    assert.equal(usersMissingHash, 0, 'All seeded users have password_hash');

    const notifMissingUser = queryOne(`SELECT COUNT(*) AS cnt FROM notifications WHERE user_id IS NULL OR user_id = ''`).cnt;
    assert.equal(notifMissingUser, 0, 'All seeded notifications belong to a user_id');

    const conflict = queryOne(
      `SELECT id FROM bookings WHERE machinery_id = ? AND UPPER(status) NOT IN ('CANCELLED', 'DECLINED') AND ? <= end_date AND ? >= start_date`,
      ['m_1', '2026-10-06', '2026-10-07']
    );
    assert.ok(Boolean(conflict), 'SQL overlap query detects BK-8901 on m_1');
    assert.ok(queryOne(`SELECT COUNT(*) AS cnt FROM deliveries`).cnt >= 3, 'Seeded DB backfills deliveries for bookings & orders');

    // Non-destructive re-open test: custom user row survives initDatabase({ reset: false })
    run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, village, status, verification_status, is_demo)
       VALUES ('usr_custom_persist', 'Custom Persisted User', 'persist@test.com', '9999900001', 'hash', 'farmer', 'Village A', 'Active', 'APPROVED', 0)`
    );
    await initDatabase({ reset: false, seedDemo: true, dbPath: seededDbPath });
    const persisted = queryOne(`SELECT id, name FROM users WHERE id = 'usr_custom_persist'`);
    assert.equal(persisted?.name, 'Custom Persisted User', 'Non-reset migration preserves existing custom user accounts');
    console.log('  ✓ Passed: Seeded DB integrity, deliveries backfill & non-destructive persistence verified');

    console.log('\n📊 Database Tests: All assertions passed.');
  } finally {
    if (fs.existsSync(cleanDbPath)) fs.unlinkSync(cleanDbPath);
    if (fs.existsSync(seededDbPath)) fs.unlinkSync(seededDbPath);
  }
}

runDatabaseTests().catch((err) => {
  console.error('❌ Database tests failed:', err);
  process.exit(1);
});
