import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routes = readFileSync("src/server/paystackRoutes.ts", "utf8");
const page = readFileSync("src/pages/PayPage.tsx", "utf8");
const server = readFileSync("server.ts", "utf8");

const checks = [
  ["test secret only", /value\.startsWith\("sk_test_"\)/.test(routes)],
  ["initialization requires authentication", /app\.post\("\/api\/paystack\/initialize"[^\n]*authenticate/.test(routes)],
  ["verification requires authentication", /app\.get\("\/api\/paystack\/verify\/:reference"[^\n]*authenticate/.test(routes)],
  ["amount has lower and upper bounds", /body\.amountMinor < 100/.test(routes) && /body\.amountMinor > MAX_DEPOSIT_MINOR/.test(routes)],
  ["reference is validated", /function safeReference/.test(routes) && /if \(!safeReference\(reference\)\)/.test(routes)],
  ["provider verification checks success/reference/amount/currency", /verified\?\.status !== "success"/.test(routes) && /verified\?\.reference !== reference/.test(routes) && /Number\(verified\?\.amount\) !== amountMinor/.test(routes) && /verified\?\.currency !== "NGN"/.test(routes)],
  ["wallet must be active NGN and owned by uid", /wallet\.uid !== uid/.test(routes) && /wallet\.currency !== "NGN"/.test(routes) && /wallet\.status !== "active"/.test(routes)],
  ["idempotency protects settlement", /currentDeposit\.status === "completed"/.test(routes) && /existingTxSnap\.exists/.test(routes)],
  ["webhook uses HMAC SHA-512 and timing-safe comparison", /createHmac\("sha512"/.test(routes) && /timingSafeEqual\(supplied, expected\)/.test(routes)],
  ["webhook captures raw request body", /rawBody/.test(routes) && /\/api\/paystack\/webhook/.test(server)],
  ["frontend validates Paystack checkout host before redirect", page.includes("checkout\\.paystack\\.com") && /window\.location\.assign\(data\.authorizationUrl\)/.test(page)],
  ["frontend asks server to verify returned reference", /\/api\/paystack\/verify\//.test(page)],

  ["webhook ignores unrelated event types", /event\?\.event !== "charge\.success"/.test(routes)],
  ["webhook validates reference before settlement", /!safeReference\(event\?\.data\?\.reference\)/.test(routes)],
  ["webhook returns retryable failure when settlement fails", /catch \(error\)[\s\S]*?return res\.status\(503\)\.json\(\{ received: false \}\)/.test(routes)],
  ["settlement rechecks deposit state inside Firestore transaction", /db\.runTransaction\(async transaction => \{[\s\S]*?currentDeposit\.status === "completed"/.test(routes)],
  ["wallet credit and deposit completion share the same transaction", /transaction\.update\(walletRef,[\s\S]*?transaction\.update\(depositRef,/.test(routes)],
  ["raw webhook body capture is registered before Paystack routes", server.indexOf('app.use(express.json(') < server.indexOf('registerPaystackRoutes(app, authenticate, adminDb)') && server.includes('rawBody?: Buffer')],
];

for (const [label, passed] of checks) {
  assert.equal(passed, true, `Paystack contract check failed: ${label}`);
  process.stdout.write(`PASS ${label}\n`);
}
process.stdout.write(`Passed ${checks.length} Paystack contract checks. These are source-contract checks, not a live payment test.\n`);
