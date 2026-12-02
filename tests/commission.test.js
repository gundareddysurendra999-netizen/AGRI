import assert from 'node:assert/strict';
import { calculateBookingFinancials } from '../server/services/bookingService.js';

function runCommissionTests() {
  console.log('🧪 Running Production Financial Calculation Tests...\n');

  // 1. Standard 2-day rental @ ₹2,500/day = ₹5,000 total (0% fee)
  const case1 = calculateBookingFinancials({ dailyRate: 2500, days: 2, includeOperator: false });
  assert.equal(case1.equipmentCost, 5000);
  assert.equal(case1.operatorCost, 0);
  assert.equal(case1.grossAmount, 5000);
  assert.equal(case1.platformCommission, 0);
  assert.equal(case1.ownerPayout, 5000);
  console.log('  ✓ Passed: Standard 2-day rental calculation');

  // 2. 3-day rental with operator (+₹500/day)
  const case2 = calculateBookingFinancials({ dailyRate: 2000, days: 3, includeOperator: true });
  assert.equal(case2.equipmentCost, 6000);
  assert.equal(case2.operatorCost, 1500);
  assert.equal(case2.grossAmount, 7500);
  assert.equal(case2.platformCommission, 0);
  assert.equal(case2.ownerPayout, 7500);
  console.log('  ✓ Passed: 3-day rental with operator calculation');

  // 3. Invalid inputs rejected
  assert.throws(() => calculateBookingFinancials({ dailyRate: 0, days: 2 }), (e) => e.statusCode === 400);
  assert.throws(() => calculateBookingFinancials({ dailyRate: 2000, days: 0 }), (e) => e.statusCode === 400);
  console.log('  ✓ Passed: Rejects invalid daily rate or duration');

  console.log('\n📊 Financial Calculation Tests: All assertions passed.');
}

runCommissionTests();
