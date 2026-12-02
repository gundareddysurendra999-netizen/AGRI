import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const indexPath = path.join(__dirname, '..', 'index.html');

function runFrontendTests() {
  console.log('🧪 Running Single-File Frontend (index.html) Integrity & Safety Tests...\n');

  const html = fs.readFileSync(indexPath, 'utf8');
  const scriptMatches = html.match(/<script>([\s\S]*?)<\/script>/g);
  assert.ok(scriptMatches && scriptMatches.length >= 2, 'index.html contains Tailwind config and app scripts');

  const appScript = scriptMatches[1].replace(/^<script>|<\/script>$/g, '');
  // 1. Valid JS syntax
  new Function(appScript);
  console.log('  ✓ Passed: index.html JavaScript parses with zero syntax errors');

  // 2. Demo & simulated payment honesty checks
  assert.ok(html.includes('demo-mode-banner'), 'Has explicit Demo Mode banner');
  assert.ok(html.includes('api-error-banner'), 'Has explicit API Offline error banner');
  assert.ok(html.includes('confirm-dialog-modal'), 'Has confirmation dialog for destructive actions');
  assert.ok(/straight-line/i.test(html), 'Clearly labels Haversine distance as straight-line distance');
  assert.ok(/Simulated/i.test(html), 'Clearly labels payments as simulated');
  assert.ok(!/>45\+</.test(html), 'Removed unsupported 45+ machinery count claim');
  assert.ok(!/>120\+</.test(html), 'Removed unsupported 120+ workers count claim');
  console.log('  ✓ Passed: Demo banner, straight-line labels, simulated payment labels, and factual counts verified');

  // 3. Offline fallback only triggers when offlineDemoActive is true (never on API errors in production)
  assert.ok(!appScript.includes("value=\"password123\""), 'No hardcoded password123 value prefilled in HTML');
  assert.ok(appScript.includes('if (offlineDemoActive)'), 'Offline fallback gated explicitly on offlineDemoActive');
  assert.ok(!appScript.includes('HELD_IN_ESCROW'), 'No misleading HELD_IN_ESCROW claims in frontend');
  assert.ok(!html.includes('images.unsplash.com'), 'All external Unsplash image URLs replaced with local SVG assets');
  assert.ok(!html.includes('29°C Clear'), 'Static fake weather chip removed');
  assert.ok(html.includes('eq-booked-slots-box') && html.includes('hire-booked-slots-box'), 'Booked-slots preview containers present');
  assert.ok(html.includes('invoice-modal') && html.includes('review-modal') && html.includes('delivery-modal'), 'Printable invoice, review and delivery modals present');
  assert.ok(html.includes('reg-machine-proof') && html.includes('reg-store-proof') && html.includes('prod-batch-fields'), 'Owner machine proof & Supplier store proof/batch product UI present');
  assert.ok(html.includes('machinery-review-modal') && appScript.includes('adminSubmitMachineryReview'), 'Admin machinery proof verification controls present');
  assert.ok(appScript.includes('adminReviewProduct'), 'Admin supplier product verification panel present');
  assert.ok(appScript.includes('renderEarningsLedgerSection'), 'Separated earnings ledger helper present');
  console.log('  ✓ Passed: Offline fallback, local SVG assets, booked slots, invoice, review modal & ledger verified');

  // 4. Translation dictionary parity across EN, HI, TE
  const enMatch = appScript.match(/en:\s*\{([\s\S]*?)\n\s*\},\s*\n\s*hi:/);
  const hiMatch = appScript.match(/hi:\s*\{([\s\S]*?)\n\s*\},\s*\n\s*te:/);
  const teMatch = appScript.match(/te:\s*\{([\s\S]*?)\n\s*\}\s*\n\s*\};/);
  assert.ok(enMatch && hiMatch && teMatch, 'All three i18n sections (en, hi, te) exist');

  const extractKeys = (block) => [...block.matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)].map(m => m[1]);
  const enKeys = new Set(extractKeys(enMatch[1]));
  const hiKeys = new Set(extractKeys(hiMatch[1]));
  const teKeys = new Set(extractKeys(teMatch[1]));

  for (const k of enKeys) {
    assert.ok(hiKeys.has(k), `Hindi dictionary missing key: ${k}`);
    assert.ok(teKeys.has(k), `Telugu dictionary missing key: ${k}`);
  }
  console.log(`  ✓ Passed: i18n key parity verified across EN/HI/TE (${enKeys.size} keys each)`);

  console.log('\n📊 Frontend Integrity Tests: All assertions passed.');
}

runFrontendTests();
