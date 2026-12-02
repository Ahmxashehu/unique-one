import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const ledger = readFileSync(new URL('../src/server/storeInventoryLedger.ts', import.meta.url), 'utf8');
const expiry = readFileSync(new URL('./expire-store-reservations.mjs', import.meta.url), 'utf8');

const checkoutStart = server.indexOf('app.post("/api/store/checkout"');
const payStart = server.indexOf('app.post("/api/store/pay"');
const cancelStart = server.indexOf('app.post("/api/store/orders/:orderId/cancel"');
assert.ok(checkoutStart >= 0 && payStart > checkoutStart && cancelStart > payStart, 'Store checkout, payment and cancellation routes must exist');

const checkout = server.slice(checkoutStart, payStart);
assert.match(checkout, /inventoryAccountingMode:\s*'deduct_on_payment'/, 'new unpaid orders must declare the post-payment inventory mode');
assert.doesNotMatch(checkout, /recordStoreInventoryMovement|transaction\.update\(snapshot\.ref,\s*\{\s*quantity:/, 'order creation must not deduct stock or append a sale movement');

const pay = server.slice(payStart, cancelStart);
const earlyOrderValidation = pay.slice(0, pay.indexOf('const idempotencyRef = adminDb.collection(\'storePaymentIdempotency\')'));
assert.doesNotMatch(earlyOrderValidation, /order\.status !== 'pending'/, 'completed orders must reach the idempotency replay check before status rejection');
assert.match(pay, /const existing = await transaction\.get\(idempotencyRef\)[\s\S]*?return data\.result[\s\S]*?order\.status !== 'pending'/, 'payment retries must replay the original result before validating pending order state');
assert.match(pay, /order\.inventoryAccountingMode !== 'deduct_on_payment'/, 'payment must preserve legacy order accounting');
assert.match(pay, /transaction\.get\(adminDb\.collection\('products'\)\.doc\(productId\)\)/, 'payment must re-read current stock inside its transaction');
assert.match(pay, /product\.quantity/, 'payment must validate the authoritative stock quantity');
assert.match(pay, /movementType:\s*'wallet_paid_sale'/, 'successful wallet payment must append a paid-sale movement');
assert.match(pay, /transaction\.update\(product\.ref,\s*\{\s*quantity:/, 'successful wallet payment must decrement stock in its transaction');
assert.match(pay, /transaction\.update\(customerWalletRef,\s*\{\s*availableBalanceMinor:/, 'wallet debit must remain in the payment transaction');

const cancel = server.slice(cancelStart, server.indexOf('app.post("/api/store/orders/:orderId/dispute"', cancelStart));
assert.match(cancel, /if \(order\.inventoryAccountingMode !== 'deduct_on_payment'\)/, 'only legacy pending orders may restore stock on cancellation');

assert.match(expiry, /if \(order\.inventoryAccountingMode !== 'deduct_on_payment'\)/, 'only legacy pending orders may restore stock on expiry');
assert.match(ledger, /'wallet_paid_sale'/, 'inventory ledger must support paid sale movements');

console.log('Store paid-inventory structural checks passed.');
