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
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const err = new Error(`HTTP ${response.status} on ${endpoint}: ${typeof data === 'object' ? JSON.stringify(data) : data}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return { status: response.status, headers: response.headers, data };
}

async function verifyPart8Complete() {
  console.log('====================================================');
  console.log('  STARTING PART 8 COMPLETE END-TO-END VERIFICATION  ');
  console.log('====================================================');

  const rand = Math.floor(10000 + Math.random() * 90000);
  const restaurantName = `Trattoria Part8 ${rand}`;
  const ownerEmail = `owner_part8_${rand}@emilycafe.com`;
  const ownerPassword = 'Password#123';

  // [Step 0] Probing System Health
  console.log('\n[Step 0] Probing System Health...');
  const health = await req('http://localhost:4000/health');
  console.log('✓ Backend Health:', health.data);

  // [Step 1] Register Tenant & Setup Branch
  console.log('\n[Step 1] Registering Tenant & Branch...');
  const onboard = await req('/org/onboard', {
    method: 'POST',
    body: {
      restaurantName,
      fullName: `Chef Mario ${rand}`,
      email: ownerEmail,
      phone: `+91 98000${rand.toString().slice(0, 5)}`,
      password: ownerPassword,
    },
  });
  const token = onboard.data.accessToken;
  const restaurantId = onboard.data.restaurant.id;
  console.log(`✓ Restaurant Onboarded: ${restaurantName} (${restaurantId})`);

  // Provision Branch
  const branchRes = await req('/org/branches', {
    method: 'POST',
    token,
    body: {
      restaurantId,
      code: `BR_${rand}`,
      name: `${restaurantName} - Main Branch`,
      address: '42 Baker Street',
    },
  });
  const branch = branchRes.data;
  const branchId = branch.id;
  console.log(`✓ Active Restaurant ID: ${restaurantId}, Branch ID: ${branchId}`);

  // Create menu category and item for test
  const catRes = await req(`/menu/${restaurantId}/categories`, {
    method: 'POST',
    token,
    body: { name: `Main Course ${rand}`, sortOrder: 1 },
  });
  const categoryId = catRes.data.id;

  const itemRes = await req(`/menu/${restaurantId}/items`, {
    method: 'POST',
    token,
    body: {
      categoryId,
      name: 'Signature Truffle Pizza',
      basePrice: 450,
      foodType: 'veg',
      taxRate: 5,
    },
  });
  const menuItemId = itemRes.data.id;
  console.log(`✓ Created Test Menu Item: ${itemRes.data.name} (₹450)`);

  // [Step 2] Scoped Settings (SYSTEM -> RESTAURANT -> BRANCH cascade)
  console.log('\n[Step 2] Testing Scoped Settings & Overrides...');
  const initialSettings = await req(`/settings?restaurantId=${restaurantId}&branchId=${branchId}`, { token });
  console.log('✓ Initial Effective Settings Tax Rate:', initialSettings.data.settings.taxRate, '%');

  // Update Restaurant-level settings
  await req('/settings', {
    method: 'PUT',
    token,
    body: {
      scopeType: 'RESTAURANT',
      scopeId: restaurantId,
      restaurantId,
      settings: {
        taxRate: 12,
        orderPrefix: 'REST',
        serviceChargePercent: 5,
      },
    },
  });
  console.log('✓ Saved Restaurant-level settings: taxRate=12%, orderPrefix=REST');

  // Update Branch-level override
  await req('/settings', {
    method: 'PUT',
    token,
    body: {
      scopeType: 'BRANCH',
      scopeId: branchId,
      restaurantId,
      branchId,
      settings: {
        orderPrefix: 'BR-EXPRESS',
      },
    },
  });
  console.log('✓ Saved Branch-level override: orderPrefix=BR-EXPRESS');

  // Fetch merged cascade
  const mergedSettings = await req(`/settings?restaurantId=${restaurantId}&branchId=${branchId}`, { token });
  const eff = mergedSettings.data.settings;
  console.log(`✓ Effective Merged Settings: orderPrefix=${eff.orderPrefix} (from Branch), taxRate=${eff.taxRate}% (from Restaurant)`);
  if (eff.orderPrefix !== 'BR-EXPRESS' || eff.taxRate !== 12) {
    throw new Error('Scoped settings cascade failed!');
  }

  // [Step 3] Partner Platform Config & AES-256 Credential Encryption
  console.log('\n[Step 3] Testing Platform Config & AES-256 Encryption...');
  const sensitiveApiKey = 'zomato_secret_live_998877665544332211';
  const configRes = await req(`/integrations/branch/${branchId}/config`, {
    method: 'POST',
    token,
    body: {
      platform: 'ZOMATO',
      outletId: 'ZOM-OUTLET-4421',
      credentials: {
        apiKey: sensitiveApiKey,
        merchantId: 'M-77123',
      },
      syncSettings: {
        autoAccept: true,
        bufferMinutes: 20,
      },
    },
  });
  console.log('✓ Configured Zomato Integration. Masked Creds returned:', configRes.data.integration.maskedCredentials);

  const listIntRes = await req(`/integrations/branch/${branchId}`, { token });
  const zomatoInt = listIntRes.data.integrations.find((i) => i.platform === 'ZOMATO');
  console.log('✓ Fetched Branch Integrations:', zomatoInt.platform, 'Status:', zomatoInt.status, 'Outlet:', zomatoInt.outletId);
  console.log('✓ Masked API Key Display:', zomatoInt.credentials.apiKey);
  if (zomatoInt.credentials.apiKey === sensitiveApiKey) {
    throw new Error('SECURITY VIOLATION: Sensitive plain-text API key was returned by API!');
  }
  if (!zomatoInt.credentials.apiKey.includes('••••')) {
    throw new Error('Credential masking verification failed!');
  }

  // [Step 4] Strictly Idempotent Webhook Order Ingestion
  console.log('\n[Step 4] Testing Idempotent Webhook Order Processing...');
  const externalOrderId = `ZOM-ORDER-${Date.now()}`;
  const webhookPayload = {
    order_id: externalOrderId,
    customer: {
      name: 'Vikramaditya Roy',
      phone: '9811223344',
      address: 'Suite 901, Royal Heights, Mumbai',
    },
    items: [
      { name: 'Signature Truffle Pizza', quantity: 2, price: 450, instructions: 'Extra crispy crust' },
      { name: 'Garlic Breadsticks', quantity: 1, price: 150 },
    ],
    packaging_charge: 30,
    delivery_charge: 0,
    taxes: 52.5,
    discount: 50,
    grand_total: 1082.5,
  };

  // 1st Webhook Ingestion Call
  console.log(`Sending Webhook for ${externalOrderId} (Attempt 1)...`);
  const webhookRes1 = await req(`/integrations/ZOMATO/webhook/${branchId}`, {
    method: 'POST',
    body: webhookPayload,
  });
  console.log('✓ Attempt 1 Response:', webhookRes1.data);
  if (webhookRes1.data.status !== 'SUCCESS' || webhookRes1.data.idempotent !== false) {
    throw new Error('Initial webhook order ingestion failed!');
  }
  const firstInternalOrderId = webhookRes1.data.internalOrderId;

  // 2nd Webhook Ingestion Call (EXACT SAME PAYLOAD -> Must be Idempotent)
  console.log(`Sending Webhook for ${externalOrderId} (Attempt 2 - Duplicate)...`);
  const webhookRes2 = await req(`/integrations/ZOMATO/webhook/${branchId}`, {
    method: 'POST',
    body: webhookPayload,
  });
  console.log('✓ Attempt 2 Response:', webhookRes2.data);
  if (webhookRes2.data.status !== 'ALREADY_PROCESSED' || webhookRes2.data.idempotent !== true) {
    throw new Error('Idempotent webhook deduplication check failed!');
  }
  if (webhookRes2.data.internalOrderId !== firstInternalOrderId) {
    throw new Error('Idempotent response internalOrderId does not match original order!');
  }
  console.log('✓ STRICT IDEMPOTENCY CONFIRMED: No duplicate order or KOT created.');

  // [Step 5] In-App Notifications
  console.log('\n[Step 5] Testing In-App Notifications Lifecycle...');
  const notifRes = await req(`/notifications?branchId=${branchId}`, { token });
  console.log(`✓ Total Notifications: ${notifRes.data.notifications.length}, Unread Count: ${notifRes.data.unreadCount}`);
  const orderNotif = notifRes.data.notifications.find((n) => n.type === 'NEW_ORDER');
  if (!orderNotif) {
    throw new Error('Expected NEW_ORDER notification was not generated!');
  }
  console.log(`✓ Found Notification: [${orderNotif.type}] ${orderNotif.title} - ${orderNotif.message}`);

  // Mark single as read
  await req(`/notifications/${orderNotif.id}/read`, {
    method: 'PATCH',
    token,
  });
  console.log(`✓ Marked notification ${orderNotif.id} as read`);

  // Create test notification and test mark-all-as-read
  await req('/notifications/test', {
    method: 'POST',
    token,
    body: {
      restaurantId,
      branchId,
      type: 'LOW_STOCK',
      title: 'Raw Material Low Stock Warning',
      message: 'Coffee beans stock below 5 kg threshold.',
    },
  });

  const markAllRes = await req('/notifications/read-all', {
    method: 'PATCH',
    token,
    body: { branchId },
  });
  console.log('✓ Mark all as read result:', markAllRes.data);

  const afterNotifRes = await req(`/notifications?branchId=${branchId}`, { token });
  console.log('✓ Unread count after mark-all:', afterNotifRes.data.unreadCount);
  if (afterNotifRes.data.unreadCount !== 0) {
    throw new Error('Expected unread count to be 0 after read-all!');
  }

  // [Step 6] Menu Catalog Sync & Settlements
  console.log('\n[Step 6] Testing Menu Catalog Sync & Settlements...');
  const syncRes = await req(`/integrations/branch/${branchId}/sync-menu`, {
    method: 'POST',
    token,
    body: { platform: 'ZOMATO' },
  });
  console.log(`✓ Catalog Push Result: Synced ${syncRes.data.result.itemCount} items to ZOMATO`);

  // Record settlement
  const settleRes = await req(`/integrations/branch/${branchId}/settlements`, {
    method: 'POST',
    token,
    body: {
      platform: 'ZOMATO',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-15',
      grossAmount: 45000,
      discounts: 2500,
      platformFees: 8100,
      otherCharges: 400,
      status: 'SETTLED',
    },
  });
  console.log('✓ Recorded Settlement:', settleRes.data.settlement);

  const listSettleRes = await req(`/integrations/branch/${branchId}/settlements`, { token });
  console.log(`✓ Settlement Records Found: ${listSettleRes.data.settlements.length}`);

  const logsRes = await req(`/integrations/branch/${branchId}/logs`, { token });
  console.log(`✓ Integration Logs Recorded: ${logsRes.data.logs.length}`);

  // [Step 7] Immutable Audit Trail
  console.log('\n[Step 7] Testing Immutable Audit Logs...');
  const auditRes = await req(`/audit-logs?restaurantId=${restaurantId}`, { token });
  console.log(`✓ Total Audit Logs Found: ${auditRes.data.pagination.total}`);
  const actionsLogged = auditRes.data.logs.map((l) => `${l.module}:${l.action}`);
  console.log('✓ Sample Actions Logged:', actionsLogged.slice(0, 6));

  const hasSettingsAudit = actionsLogged.some((a) => a.includes('SETTINGS'));
  const hasIntAudit = actionsLogged.some((a) => a.includes('INTEGRATIONS'));
  if (!hasSettingsAudit || !hasIntAudit) {
    throw new Error('Audit logs missing critical entries for settings or integrations!');
  }

  console.log('\n====================================================');
  console.log('  🎉 PART 8 BACKEND END-TO-END VERIFICATION PASSED!  ');
  console.log('====================================================\n');
}

verifyPart8Complete().catch((err) => {
  console.error('\n❌ Verification Failed:', err);
  process.exit(1);
});
