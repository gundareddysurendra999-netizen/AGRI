import { calculateHaversineDistance, estimateTransitTimeHours } from '../server/utils/haversine.js';

function runTests() {
  console.log('🧪 Starting AgriNova Geolocation & Haversine Algorithm Tests...\n');

  let passed = 0;
  let total = 0;

  function assert(condition, message) {
    total++;
    if (condition) {
      console.log(`  ✓ Passed: ${message}`);
      passed++;
    } else {
      console.error(`  ✗ Failed: ${message}`);
    }
  }

  // Coordinates
  // Kisan Nagar (Village A): 30.7333, 76.7794
  // Rampur (Village B): 30.7650, 76.8120
  const d1 = calculateHaversineDistance(30.7333, 76.7794, 30.7650, 76.8120);
  assert(d1 >= 4.0 && d1 <= 5.0, `Distance between Village A and B should be ~4.5 km (Calculated: ${d1} km)`);

  // Same coordinates distance should be 0
  const d2 = calculateHaversineDistance(30.7333, 76.7794, 30.7333, 76.7794);
  assert(d2 === 0.0, `Distance between identical coordinates must be 0.0 km (Calculated: ${d2} km)`);

  // Transit time estimation for 20 km at 20 km/h (+ 0.25h buffer)
  const transitTime = estimateTransitTimeHours(20, 20);
  assert(transitTime === 1.25, `Transit time for 20 km at 20 km/h should be 1.25 hours (Calculated: ${transitTime} hrs)`);

  console.log(`\n📊 Geolocation Test Results: ${passed}/${total} assertions passed.`);
}

runTests();
