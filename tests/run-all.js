import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const testFiles = [
  'haversine.test.js',
  'commission.test.js',
  'database.test.js',
  'booking.test.js',
  'api.auth.test.js',
  'api.marketplace.test.js',
  'api.e2e.test.js',
  'frontend.test.js'
];

let failed = 0;
for (const file of testFiles) {
  console.log(`\n============================================================`);
  console.log(`▶ Running ${file}`);
  console.log(`============================================================`);
  const res = spawnSync(process.execPath, [path.join(__dirname, file)], {
    stdio: 'inherit',
    env: process.env
  });
  if (res.status !== 0) {
    failed++;
    console.error(`❌ ${file} exited with code ${res.status}`);
  }
}

console.log(`\n============================================================`);
console.log(`🏁 Test Suite Summary: ${testFiles.length - failed}/${testFiles.length} test files passed.`);
console.log(`============================================================`);

if (failed > 0) process.exit(1);
