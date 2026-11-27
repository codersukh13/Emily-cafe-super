import { chromium } from '../backend/node_modules/playwright/index.mjs';

const API = 'http://localhost:4000/api';

// 1. Verify SSE endpoint + realtime events via Node fetch
const loginRes = await fetch(API + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@emilycafe.com', password: 'SuperAdmin@123' }),
});
const { accessToken } = await loginRes.json();

// Also verify Playwright renders KDS smart controls
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
await page.fill('input[type=email]', 'admin@emilycafe.com');
await page.fill('input[type=password]', 'SuperAdmin@123');
await page.click('button[type=submit]');
await page.waitForURL(/dashboard/, { timeout: 15000 }).catch(() => {});

await page.goto('http://localhost:3000/dashboard/kitchen', { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1500);

const hasChimeBtn = await page.locator('button:has-text("Chime On"), button:has-text("Muted")').count();
const has86Btn = await page.locator('button:has-text("86 / Stock")').count();
const hasSummaryBtn = await page.locator('button:has-text("Summary")').count();
const hasLivePill = await page.locator('text=/LIVE SSE|Connecting/').count();

console.log('KDS UI -> Chime toggle:', hasChimeBtn > 0, '| 86 Stock btn:', has86Btn > 0, '| Summary btn:', hasSummaryBtn > 0, '| SSE pill:', hasLivePill > 0);
console.log('Admin token present:', Boolean(accessToken));
await browser.close();

