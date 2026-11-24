const http = require('http');

const API_BASE = 'http://localhost:4000/api';
const FRONTEND_BASE = 'http://localhost:3000';

async function req(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  let data;
  if (contentType.includes('text/csv')) {
    data = await response.text();
  } else if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const err = new Error(`HTTP ${response.status} on ${endpoint}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return { status: response.status, headers: response.headers, data };
}

async function verifyPart7Complete() {
  console.log('====================================================');
  console.log('  STARTING PART 7 COMPLETE END-TO-END VERIFICATION  ');
  console.log('====================================================');

  const rand = Math.floor(10000 + Math.random() * 90000);
  const restaurantName = `Trattoria Milano ${rand}`;
  const ownerEmail = `patron_milano_${rand}@emilycafe.com`;
  const ownerPassword = 'Password#123';

  // [Step 0] Probing System Health & Frontend Routes
  console.log('\n[Step 0] Probing System Health & Frontend Routes...');
  const health = await req('http://localhost:4000/health');
  console.log('✓ Backend Health:', health.data);

  const feReports = await req(`${FRONTEND_BASE}/dashboard/reports`);
  console.log(`✓ Frontend Route [/dashboard/reports] Status: ${feReports.status}`);

  const feDashboard = await req(`${FRONTEND_BASE}/dashboard`);
  console.log(`✓ Frontend Route [/dashboard] Status: ${feDashboard.status}`);

  // [Step 1] Tenant & Multi-Branch Provisioning
  console.log(`\n[Step 1] Registering Restaurant Tenant "${restaurantName}"...`);
  const onboard = await req('/org/onboard', {
    method: 'POST',
    body: {
      restaurantName,
      fullName: `Patron Milano ${rand}`,
      email: ownerEmail,
      phone: `+91 97000${rand.toString().slice(0, 5)}`,
      password: ownerPassword,
    },
  });
  const ownerToken = onboard.data.accessToken;
  const restaurantId = onboard.data.restaurant.id;
  console.log(`✓ Restaurant created: ${restaurantName} (${restaurantId})`);

  // Super Admin assigns Pro Plan for multi-branch provisioning
  const adminLogin = await req('/auth/login', {
    method: 'POST',
    body: { email: 'admin@emilycafe.com', password: 'SuperAdmin@123' },
  });
  await req(`/super-admin/restaurants/${restaurantId}/subscription`, {
    method: 'POST',
    token: adminLogin.data.accessToken,
    body: { planId: 'plan-pro-default', durationMonths: 12 },
  });

  // Provision Branch A (Downtown) & Branch B (Express)
  const branchA = (await req('/org/branches', {
    method: 'POST',
    token: ownerToken,
    body: {
      restaurantId,
      code: `MILANO_DT_${rand}`,
      name: `${restaurantName} - Downtown`,
      address: '10 Via Montenapoleone',
    },
  })).data;

  const branchB = (await req('/org/branches', {
    method: 'POST',
    token: ownerToken,
    body: {
      restaurantId,
      code: `MILANO_EXP_${rand}`,
      name: `${restaurantName} - Express`,
      address: '4 Central Station',
    },
  })).data;
  console.log(`✓ Branch A created: ${branchA.name} (${branchA.id})`);
  console.log(`✓ Branch B created: ${branchB.name} (${branchB.id})`);

  // Provision Managers for Branch A & Branch B
  const mgrAEmail = `mgrA_${rand}@milano.com`;
  const mgrAUser = (await req('/auth/signup', {
    method: 'POST',
    body: { email: mgrAEmail, password: 'Password#123', name: `Manager Milano Downtown ${rand}` },
  })).data;
  await req(`/org/branches/${branchA.id}/members`, {
    method: 'POST',
    token: ownerToken,
    body: { email: mgrAEmail, role: 'BRANCH_MANAGER' },
  });
  const mgrALogin = (await req('/auth/login', {
    method: 'POST',
    body: { email: mgrAEmail, password: 'Password#123' },
  })).data;
  const mgrAToken = mgrALogin.accessToken;
  console.log(`✓ Branch A Manager provisioned: ${mgrAEmail}`);

  const mgrBEmail = `mgrB_${rand}@milano.com`;
  const mgrBUser = (await req('/auth/signup', {
    method: 'POST',
    body: { email: mgrBEmail, password: 'Password#123', name: `Manager Milano Express ${rand}` },
  })).data;
  await req(`/org/branches/${branchB.id}/members`, {
    method: 'POST',
    token: ownerToken,
    body: { email: mgrBEmail, role: 'BRANCH_MANAGER' },
  });
  const mgrBLogin = (await req('/auth/login', {
    method: 'POST',
    body: { email: mgrBEmail, password: 'Password#123' },
  })).data;
  const mgrBToken = mgrBLogin.accessToken;
  console.log(`✓ Branch B Manager provisioned: ${mgrBEmail}`);

  // [Step 2] Seed Categories, Menu Items, Customers & Orders for Reconciliation
  console.log('\n[Step 2] Seeding Menu, Inventory, Customer & Orders for Reconciliation...');
  // 1. Create Category
  const cat = (await req(`/menu/${restaurantId}/categories`, {
    method: 'POST',
    token: ownerToken,
    body: { name: 'Main Courses' },
  })).data;

  // 2. Create Items
  const pizza = (await req(`/menu/${restaurantId}/items`, {
    method: 'POST',
    token: ownerToken,
    body: {
      categoryId: cat.id,
      name: 'Pizza Margherita',
      basePrice: 350.0,
      taxRate: 5.0,
      costPrice: 120.0,
    },
  })).data;

  const pasta = (await req(`/menu/${restaurantId}/items`, {
    method: 'POST',
    token: ownerToken,
    body: {
      categoryId: cat.id,
      name: 'Truffle Pasta',
      basePrice: 550.0,
      taxRate: 5.0,
      costPrice: 180.0,
    },
  })).data;

  const espresso = (await req(`/menu/${restaurantId}/items`, {
    method: 'POST',
    token: ownerToken,
    body: {
      categoryId: cat.id,
      name: 'Espresso Romano',
      basePrice: 100.0,
      taxRate: 5.0,
      costPrice: 25.0,
    },
  })).data;
  console.log(`✓ Menu Items created: Pizza (₹350), Pasta (₹550), Espresso (₹100)`);

  // 3. Create Customer
  const customer = (await req('/customers', {
    method: 'POST',
    token: mgrAToken,
    body: {
      restaurantId,
      branchId: branchA.id,
      name: 'Marco Rossi',
      mobile: `+91 98888${rand.toString().slice(0, 5)}`,
      email: `marco_${rand}@client.it`,
    },
  })).data;
  console.log(`✓ Customer created: ${customer.name} (${customer.mobile})`);

  // 4. Branch A - Order 1: 2x Pizza + 1x Espresso with discount
  const order1 = (await req('/orders/pos', {
    method: 'POST',
    token: mgrAToken,
    body: {
      branchId: branchA.id,
      customerId: customer.id,
      orderType: 'TAKEAWAY',
      discount: { type: 'FLAT', value: 50.0, reason: 'Inaugural Special' },
      items: [
        { menuItemId: pizza.id, quantity: 2 },
        { menuItemId: espresso.id, quantity: 1 },
      ],
    },
  })).data;
  await req(`/orders/${order1.id}/status`, {
    method: 'PATCH',
    token: mgrAToken,
    body: { status: 'COMPLETED' },
  });
  await req(`/billing/orders/${order1.id}/payments`, {
    method: 'POST',
    token: mgrAToken,
    body: {
      payments: [{ method: 'UPI', amount: order1.grandTotal }],
    },
  });

  // 5. Branch A - Order 2: 1x Pasta + 2x Espresso
  const order2 = (await req('/orders/pos', {
    method: 'POST',
    token: mgrAToken,
    body: {
      branchId: branchA.id,
      customerId: customer.id,
      orderType: 'DELIVERY',
      deliveryAddress: '22 Via Dante',
      items: [
        { menuItemId: pasta.id, quantity: 1 },
        { menuItemId: espresso.id, quantity: 2 },
      ],
    },
  })).data;
  await req(`/orders/${order2.id}/status`, {
    method: 'PATCH',
    token: mgrAToken,
    body: { status: 'COMPLETED' },
  });
  await req(`/billing/orders/${order2.id}/payments`, {
    method: 'POST',
    token: mgrAToken,
    body: {
      payments: [{ method: 'CARD', amount: order2.grandTotal }],
    },
  });

  // 6. Branch A - Expenses
  const expCats = (await req(`/expenses/categories?restaurantId=${restaurantId}`, { token: ownerToken })).data;
  const rentCat = expCats.find((c) => c.name === 'Rent');
  await req('/expenses', {
    method: 'POST',
    token: mgrAToken,
    body: {
      branchId: branchA.id,
      categoryId: rentCat.id,
      amount: 15000.0,
      expenseDate: '2026-11-20',
      paymentMethod: 'BANK_TRANSFER',
      description: 'Downtown prime location lease',
    },
  });
  console.log(`✓ Branch A: 2 completed orders (₹${order1.grandTotal} + ₹${order2.grandTotal} = ₹${order1.grandTotal + order2.grandTotal}) + ₹15,000 rent recorded`);

  // 7. Branch B - Order 3: 3x Pizza
  const order3 = (await req('/orders/pos', {
    method: 'POST',
    token: mgrBToken,
    body: {
      branchId: branchB.id,
      orderType: 'DELIVERY',
      deliveryAddress: '4 Central Station',
      items: [
        { menuItemId: pizza.id, quantity: 3 },
      ],
    },
  })).data;
  await req(`/orders/${order3.id}/status`, {
    method: 'PATCH',
    token: mgrBToken,
    body: { status: 'COMPLETED' },
  });
  await req(`/billing/orders/${order3.id}/payments`, {
    method: 'POST',
    token: mgrBToken,
    body: {
      payments: [{ method: 'CASH', amount: order3.grandTotal }],
    },
  });

  const electCat = expCats.find((c) => c.name === 'Electricity');
  await req('/expenses', {
    method: 'POST',
    token: mgrBToken,
    body: {
      branchId: branchB.id,
      categoryId: electCat.id,
      amount: 4500.0,
      expenseDate: '2026-11-21',
      paymentMethod: 'UPI',
      description: 'Express branch electricity',
    },
  });
  console.log(`✓ Branch B: 1 completed order (₹${order3.grandTotal}) + ₹4,500 electricity recorded`);

  // [Step 3] Reconcile Branch A Sales Report
  console.log('\n[Step 3] Reconciling Branch A Sales Report...');
  const salesA = (await req(`/reports/sales?branchId=${branchA.id}`, { token: mgrAToken })).data;
  console.log('✓ Branch A Sales Summary:', salesA.summary);

  const expectedNetRevenue = order1.grandTotal + order2.grandTotal;
  const expectedTaxes = order1.taxTotal + order2.taxTotal;
  const expectedDiscounts = order1.discountTotal + order2.discountTotal;
  const expectedAov = Math.round(((expectedNetRevenue / 2) + Number.EPSILON) * 100) / 100;

  if (salesA.summary.completedOrders !== 2) {
    throw new Error(`Expected 2 completed orders for Branch A, got ${salesA.summary.completedOrders}`);
  }
  if (salesA.summary.netRevenue !== expectedNetRevenue) {
    throw new Error(`Expected net revenue ₹${expectedNetRevenue}, got ₹${salesA.summary.netRevenue}`);
  }
  if (salesA.summary.taxesTotal !== expectedTaxes) {
    throw new Error(`Expected taxes total ₹${expectedTaxes}, got ₹${salesA.summary.taxesTotal}`);
  }
  if (salesA.summary.discountsTotal !== expectedDiscounts) {
    throw new Error(`Expected discounts total ₹${expectedDiscounts}, got ₹${salesA.summary.discountsTotal}`);
  }
  if (salesA.summary.averageOrderValue !== expectedAov) {
    throw new Error(`Expected AOV ₹${expectedAov}, got ₹${salesA.summary.averageOrderValue}`);
  }
  console.log('✓ Sales report reconciles precisely down to the cent!');

  // [Step 4] Reconcile Products & Categories Reports
  console.log('\n[Step 4] Reconciling Products & Categories Reports...');
  const productsA = (await req(`/reports/products?branchId=${branchA.id}`, { token: mgrAToken })).data;
  console.log(`✓ Top Products count: ${productsA.products.length}`);
  
  const espressoItem = productsA.products.find((p) => p.itemName === 'Espresso Romano');
  const pizzaItem = productsA.products.find((p) => p.itemName === 'Pizza Margherita');
  const pastaItem = productsA.products.find((p) => p.itemName === 'Truffle Pasta');

  if (!espressoItem || espressoItem.quantitySold !== 3) {
    throw new Error(`Expected 3 Espresso sold, got ${espressoItem?.quantitySold}`);
  }
  if (!pizzaItem || pizzaItem.quantitySold !== 2) {
    throw new Error(`Expected 2 Pizza sold in Branch A, got ${pizzaItem?.quantitySold}`);
  }
  console.log(`✓ Pizza Sold: ${pizzaItem.quantitySold} (Revenue: ₹${pizzaItem.grossRevenue}, Est. Profit: ₹${pizzaItem.estimatedProfit})`);
  console.log(`✓ Espresso Sold: ${espressoItem.quantitySold} (Revenue: ₹${espressoItem.grossRevenue}, Est. Profit: ₹${espressoItem.estimatedProfit})`);
  console.log(`✓ Pasta Sold: ${pastaItem.quantitySold} (Revenue: ₹${pastaItem.grossRevenue}, Est. Profit: ₹${pastaItem.estimatedProfit})`);

  // [Step 5] Reconcile Payments & Taxes Reports
  console.log('\n[Step 5] Reconciling Payments & Taxes Reports...');
  const payA = (await req(`/reports/payments?branchId=${branchA.id}`, { token: mgrAToken })).data;
  console.log('✓ Payments methods:', payA.methods.map((m) => `${m.method}: ₹${m.totalAmount} (${m.count} orders)`).join(', '));
  if (payA.totalCollected !== expectedNetRevenue) {
    throw new Error(`Expected total collected ₹${expectedNetRevenue}, got ₹${payA.totalCollected}`);
  }

  const taxA = (await req(`/reports/taxes?branchId=${branchA.id}`, { token: mgrAToken })).data;
  console.log('✓ Taxes summary:', taxA.taxes.map((t) => `${t.taxName} (${t.rate}%): ₹${t.totalTaxCollected}`).join(', '));
  if (taxA.totalTaxCollected !== expectedTaxes) {
    throw new Error(`Expected ₹${expectedTaxes} tax collected, got ₹${taxA.totalTaxCollected}`);
  }

  // [Step 6] Reconcile Profit & Loss (P&L) Report
  console.log('\n[Step 6] Reconciling Profit & Loss (P&L) Report...');
  const plA = (await req(`/reports/profit-loss?branchId=${branchA.id}`, { token: mgrAToken })).data;
  console.log('✓ Branch A P&L Statement:', {
    revenue: plA.revenue,
    cogs: plA.cogs,
    grossProfit: plA.grossProfit,
    operatingExpenses: plA.operatingExpenses,
    netProfit: plA.netProfit,
    profitMargin: `${plA.profitMargin}%`,
  });

  // Expected COGS = 2*120 + 3*25 + 1*180 = 240 + 75 + 180 = 495
  if (plA.cogs !== 495) {
    throw new Error(`Expected COGS ₹495, got ₹${plA.cogs}`);
  }
  if (plA.operatingExpenses !== 15000) {
    throw new Error(`Expected operating expenses ₹15,000, got ₹${plA.operatingExpenses}`);
  }
  const expectedGrossProfit = Math.round(((expectedNetRevenue - 495) + Number.EPSILON) * 100) / 100;
  const expectedNetProfit = Math.round(((expectedGrossProfit - 15000) + Number.EPSILON) * 100) / 100;
  if (plA.grossProfit !== expectedGrossProfit) {
    throw new Error(`Expected gross profit ₹${expectedGrossProfit}, got ₹${plA.grossProfit}`);
  }
  if (plA.netProfit !== expectedNetProfit) {
    throw new Error(`Expected net profit ₹${expectedNetProfit}, got ₹${plA.netProfit}`);
  }
  console.log('✓ Profit & Loss formulas reconciled perfectly!');

  // [Step 7] Verify Strict Scoping & Multi-Branch Protection
  console.log('\n[Step 7] Verifying Strict Scoping & Multi-Branch Protection...');
  // 1. Branch A Manager trying to view Branch B sales -> Must throw 403 or 404
  console.log('Attempting unauthorized probe: Branch A Manager accessing Branch B reports...');
  let crossBranchBlocked = false;
  try {
    await req(`/reports/sales?branchId=${branchB.id}`, { token: mgrAToken });
  } catch (err) {
    crossBranchBlocked = err.status === 403 || err.status === 404;
    console.log(`✓ Unauthorized branch access denied as expected: Status ${err.status}`);
  }
  if (!crossBranchBlocked) {
    throw new Error('SECURITY VIOLATION: Branch A manager was able to view Branch B reports!');
  }

  // 2. Owner querying Consolidated Report across all branches
  console.log('Owner accessing consolidated sales across all branches...');
  const ownerConsolidated = (await req('/reports/sales', { token: ownerToken })).data;
  console.log('✓ Owner consolidated sales:', ownerConsolidated.summary);
  const expectedConsolidatedRev = order1.grandTotal + order2.grandTotal + order3.grandTotal;
  if (ownerConsolidated.summary.completedOrders !== 3) {
    throw new Error(`Expected 3 total completed orders across restaurant, got ${ownerConsolidated.summary.completedOrders}`);
  }
  if (ownerConsolidated.summary.netRevenue !== expectedConsolidatedRev) {
    throw new Error(`Expected ₹${expectedConsolidatedRev} consolidated net revenue, got ₹${ownerConsolidated.summary.netRevenue}`);
  }
  console.log('✓ Owner multi-branch consolidated analytics verified!');

  // 3. Branches Comparison Report
  console.log('Generating multi-branch comparison report...');
  const comparison = (await req('/reports/branches-comparison', { token: ownerToken })).data;
  console.log(`✓ Branches compared (${comparison.length}):`);
  comparison.forEach((b) => {
    console.log(`   - ${b.branchName}: Orders=${b.completedOrders}, Rev=₹${b.totalRevenue}, Exp=₹${b.totalExpenses}, NetProfit=₹${b.netProfit}`);
  });
  if (comparison.length !== 2) {
    throw new Error(`Expected 2 branches in comparison, got ${comparison.length}`);
  }

  // [Step 8] Verify CSV Streaming Export
  console.log('\n[Step 8] Verifying CSV Streaming Export...');
  const csvExport = await req(`/reports/export?type=sales&format=csv&branchId=${branchA.id}`, {
    token: mgrAToken,
  });
  console.log(`✓ CSV Export Status: ${csvExport.status}`);
  console.log(`✓ Content-Type: ${csvExport.headers.get('content-type')}`);
  console.log(`✓ Content-Disposition: ${csvExport.headers.get('content-disposition')}`);
  console.log('✓ CSV Sample Content:\n' + csvExport.data.split('\r\n').slice(0, 3).join('\n'));

  if (!csvExport.data.includes('"Date","Orders Count","Completed Orders","Net Sales (INR)","Avg Order Value (INR)"')) {
    throw new Error('Exported CSV is missing expected sales headers!');
  }
  if (!csvExport.data.includes(String(expectedNetRevenue))) {
    throw new Error('Exported CSV does not contain the verified net sales figures!');
  }

  // Also test P&L CSV Export
  const plCsv = await req(`/reports/export?type=profit-loss&format=csv&branchId=${branchA.id}`, {
    token: mgrAToken,
  });
  if (!plCsv.data.includes('"Branch Name","Revenue (INR)","COGS (INR)","Gross Profit (INR)"')) {
    throw new Error('Exported P&L CSV is missing expected headers!');
  }
  console.log('✓ CSV streaming downloads verified with authentic headers and escaped rows!');

  console.log('\n====================================================');
  console.log('   🎉 ALL PART 7 END-TO-END CHECKS PASSED! 🎉        ');
  console.log('====================================================');
}

verifyPart7Complete().catch((err) => {
  console.error('\n❌ Verification Failed:', err.data || err.message);
  process.exit(1);
});
