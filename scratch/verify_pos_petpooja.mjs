import { chromium } from '../backend/node_modules/playwright/index.mjs';

const API = 'http://localhost:4000/api';
const loginRes = await fetch(API + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@emilycafe.com', password: 'SuperAdmin@123' }),
});
const { accessToken } = await loginRes.json();
const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken };

const branches = await (await fetch(API + '/org/branches/accessible', { headers })).json();
const branch = branches[0];
console.log('Branch:', branch?.name, branch?.id);

let testedShortCode = null;
if (branch) {
  const floor = await (await fetch(API + '/tables/branches/' + branch.id + '/floor-state', { headers })).json();
  const sampleTable = floor.tables?.[0];
  console.log(
    'Floor tables:',
    floor.tables?.length,
    '| Has floor fields:',
    sampleTable ? ('openOrderId' in sampleTable && 'billPrinted' in sampleTable && 'itemCount' in sampleTable) : 'no tables',
  );

  const menu = await (await fetch(API + '/menu/' + branch.restaurantId + '?branchId=' + branch.id, { headers })).json();
  const firstItem = menu.categories?.flatMap((c) => c.items)?.[0];
  if (firstItem) {
    testedShortCode = firstItem.shortCode || '101';
    const patchRes = await fetch(API + '/menu/' + branch.restaurantId + '/items/' + firstItem.id, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ shortCode: testedShortCode }),
    });
    const patched = await patchRes.json();
    console.log('Menu item shortCode patch status:', patchRes.status, '| shortCode:', patched.shortCode);
  }
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
await page.fill('input[type=email]', 'admin@emilycafe.com');
await page.fill('input[type=password]', 'SuperAdmin@123');
await page.click('button[type=submit]');
await page.waitForURL(/dashboard/, { timeout: 15000 }).catch(() => {});
await page.goto('http://localhost:3000/dashboard/pos', { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1500);

const hasFloorBtn = await page.locator('button:has-text("Floor Map")').count();
const searchInput = page.locator('input[placeholder*="Short Code"]');
const hasSearchInput = await searchInput.count();
console.log('POS UI -> Floor Map button:', hasFloorBtn > 0, '| Short Code input:', hasSearchInput > 0);

if (hasSearchInput > 0 && testedShortCode) {
  await searchInput.fill(testedShortCode);
  await searchInput.press('Enter');
  await page.waitForTimeout(300);
  const itemsSelectedText = await page.locator('text=/1 items? selected/i').count();
  console.log('Short-code Enter +1 cart update:', itemsSelectedText > 0);
}

if (hasFloorBtn > 0) {
  await page.click('button:has-text("Floor Map")');
  await page.waitForTimeout(500);
  const legendCount = await page.locator('text=Running KOT').count();
  console.log('Floor Map rendered with legend:', legendCount > 0);
}
await browser.close();

