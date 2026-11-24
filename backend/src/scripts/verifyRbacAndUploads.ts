import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { requireBranchPermission } from '../modules/organization/branch-access';
import { signAccessToken } from '../utils/tokens';

async function main() {
  console.log('=== Step 1: Verify System Permissions & Seeded Roles ===');
  const [permissions] = await pool.query<RowDataPacket[]>('SELECT id, code, module FROM permissions');
  console.log(`Found ${permissions.length} system permissions in DB (expected: 30)`);
  if (permissions.length !== 30) {
    throw new Error(`Expected 30 permissions, found ${permissions.length}`);
  }

  const [roles] = await pool.query<RowDataPacket[]>('SELECT id, restaurant_id, name, code, is_system FROM roles');
  console.log(`Found ${roles.length} roles total across restaurants in DB`);

  const [sampleRolePerms] = await pool.query<RowDataPacket[]>(
    `SELECT r.name AS roleName, COUNT(rp.permission_id) AS permCount
       FROM roles r
       JOIN role_permissions rp ON rp.role_id = r.id
      GROUP BY r.id, r.name
      LIMIT 6`
  );
  console.log('Sample role permission counts:', sampleRolePerms);

  console.log('\n=== Step 2: Dynamic RBAC 403 Enforcement Test ===');
  // Find an active restaurant and branch
  const [branches] = await pool.query<RowDataPacket[]>(
    "SELECT b.id, b.restaurant_id, r.owner_user_id FROM branches b JOIN restaurants r ON r.id = b.restaurant_id WHERE b.status = 'active' LIMIT 1"
  );
  if (branches.length === 0) throw new Error('No active branch found');
  const testBranch = branches[0];
  console.log(`Using test branch: ${testBranch.id}, restaurant: ${testBranch.restaurant_id}`);

  // Clean up any stale test role
  await pool.query("DELETE FROM roles WHERE code LIKE 'ORDER_VIEWER%'");

  // Create a test user (staff)
  const testUserId = crypto.randomUUID();
  const customRoleId = crypto.randomUUID();
  const branchUserId = crypto.randomUUID();
  const roleCode = `ORDER_VIEWER_${Date.now()}`;

  try {
    await pool.query(
      'INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [testUserId, 'RBAC Test Staff', `rbac-staff-${Date.now()}@test.com`, 'dummyhash', 'USER', true]
    );

    // Create a custom role with only "orders.view"
    await pool.query(
      'INSERT INTO roles (id, restaurant_id, name, code, description, is_system) VALUES (?, ?, ?, ?, ?, ?)',
      [customRoleId, testBranch.restaurant_id, 'Order Viewer Only', roleCode, 'Test role', false]
    );

    const orderViewPerm = permissions.find((p) => p.code === 'orders.view');
    if (!orderViewPerm) throw new Error('orders.view permission not found');

    await pool.query(
      'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
      [customRoleId, orderViewPerm.id]
    );

    // Assign user to branch with this custom role
    await pool.query(
      'INSERT INTO branch_users (id, branch_id, user_id, role, custom_role_id, assigned_by_id) VALUES (?, ?, ?, ?, ?, ?)',
      [branchUserId, testBranch.id, testUserId, 'WAITER', customRoleId, testBranch.owner_user_id]
    );

    console.log('Test staff assigned custom role "ORDER_VIEWER" with ONLY "orders.view" permission');

    // 2a. Test authorized permission: orders.view
    try {
      const access = await requireBranchPermission(testUserId, testBranch.id, 'orders.view');
      console.log(`PASS: requireBranchPermission for "orders.view" succeeded. Custom role: ${access.customRoleName}`);
    } catch (err: any) {
      throw new Error(`FAIL: orders.view should have succeeded, but threw: ${err.message}`);
    }

    // 2b. Test unauthorized permission: inventory.manage
    let rejectedInventory = false;
    try {
      await requireBranchPermission(testUserId, testBranch.id, 'inventory.manage');
    } catch (err: any) {
      const status = err.status ?? err.statusCode;
      if (status === 403 && err.message.includes('lacks permission "inventory.manage"')) {
        rejectedInventory = true;
        console.log(`PASS: requireBranchPermission for "inventory.manage" correctly rejected with 403: "${err.message}"`);
      } else {
        throw new Error(`FAIL: Expected 403 with lacks permission message, got: ${err.message}`);
      }
    }
    if (!rejectedInventory) throw new Error('FAIL: inventory.manage was NOT rejected');

    // 2c. Test another unauthorized permission: tables.manage
    let rejectedTables = false;
    try {
      await requireBranchPermission(testUserId, testBranch.id, 'tables.manage');
    } catch (err: any) {
      const status = err.status ?? err.statusCode;
      if (status === 403) {
        rejectedTables = true;
        console.log(`PASS: requireBranchPermission for "tables.manage" correctly rejected with 403: "${err.message}"`);
      }
    }
    if (!rejectedTables) throw new Error('FAIL: tables.manage was NOT rejected');
  } finally {
    // Cleanup test branch user & custom role & test user
    await pool.query('DELETE FROM branch_users WHERE id = ?', [branchUserId]);
    await pool.query('DELETE FROM role_permissions WHERE role_id = ?', [customRoleId]);
    await pool.query('DELETE FROM roles WHERE id = ?', [customRoleId]);
    await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
    console.log('Cleanup of test RBAC user and custom role complete.');
  }

  console.log('\n=== Step 3: File Upload Validation & Security HTTP Tests ===');
  // Generate an auth token for owner/admin
  const token = signAccessToken({ sub: testBranch.owner_user_id, email: 'owner@test.com', role: 'OWNER' });

  // 3a. Valid PNG upload to /api/uploads/menu-item
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
  const boundary = '----WebKitFormBoundary' + crypto.randomBytes(16).toString('hex');

  const makeMultipartBody = (fieldName: string, filename: string, mime: string, content: Buffer) => {
    const pre = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
    );
    const post = Buffer.from(`\r\n--${boundary}--\r\n`);
    return Buffer.concat([pre, content, post]);
  };

  const uploadRes = await fetch('http://localhost:4000/api/uploads/menu-item', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: makeMultipartBody('file', 'test-dish.png', 'image/png', pngHeader),
  });

  const uploadJson: any = await uploadRes.json();
  console.log(`Upload menu-item PNG response status: ${uploadRes.status}`);
  if (uploadRes.status !== 201 || !uploadJson.url || !uploadJson.url.startsWith('/uploads/menu-item/')) {
    throw new Error(`Upload failed or returned unexpected body: ${JSON.stringify(uploadJson)}`);
  }
  console.log(`PASS: Valid image uploaded successfully to: ${uploadJson.url}`);

  // 3b. Verify static serving & nosniff header
  const staticRes = await fetch(`http://localhost:4000${uploadJson.url}`);
  console.log(`Static file fetch status: ${staticRes.status}`);
  const nosniffHeader = staticRes.headers.get('x-content-type-options');
  console.log(`X-Content-Type-Options: ${nosniffHeader}`);
  if (staticRes.status !== 200 || nosniffHeader !== 'nosniff') {
    throw new Error(`Static file serving failed or nosniff header missing (status: ${staticRes.status}, nosniff: ${nosniffHeader})`);
  }
  console.log('PASS: Static file served correctly with nosniff security header.');

  // 3c. Invalid file type (e.g. .exe / octet-stream to /api/uploads/menu-item)
  const badRes = await fetch('http://localhost:4000/api/uploads/menu-item', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: makeMultipartBody('file', 'script.exe', 'application/x-msdownload', Buffer.from('malicious')),
  });
  console.log(`Invalid extension upload status: ${badRes.status}`);
  if (badRes.status !== 400) {
    throw new Error(`Expected 400 for .exe file upload, got ${badRes.status}`);
  }
  console.log('PASS: Disallowed file extension (.exe) rejected with 400.');

  // 3d. PDF to menu-item (PDF is only allowed for expense-receipt)
  const pdfToMenuRes = await fetch('http://localhost:4000/api/uploads/menu-item', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: makeMultipartBody('file', 'document.pdf', 'application/pdf', Buffer.from('%PDF-1.4')),
  });
  console.log(`PDF to menu-item upload status: ${pdfToMenuRes.status}`);
  if (pdfToMenuRes.status !== 400) {
    throw new Error(`Expected 400 for PDF upload to menu-item, got ${pdfToMenuRes.status}`);
  }
  console.log('PASS: PDF to menu-item category rejected with 400.');

  // 3e. PDF to expense-receipt (should succeed)
  const pdfToExpenseRes = await fetch('http://localhost:4000/api/uploads/expense-receipt', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: makeMultipartBody('file', 'october-bill.pdf', 'application/pdf', Buffer.from('%PDF-1.4 test receipt')),
  });
  const pdfExpenseJson: any = await pdfToExpenseRes.json();
  console.log(`PDF to expense-receipt upload status: ${pdfToExpenseRes.status}`);
  if (pdfToExpenseRes.status !== 201 || !pdfExpenseJson.url || !pdfExpenseJson.url.startsWith('/uploads/expense-receipt/')) {
    throw new Error(`Expected 201 for PDF upload to expense-receipt, got ${pdfToExpenseRes.status}: ${JSON.stringify(pdfExpenseJson)}`);
  }
  console.log(`PASS: PDF successfully uploaded to expense-receipt category: ${pdfExpenseJson.url}`);

  console.log('\n=== ALL DYNAMIC RBAC & FILE UPLOAD VERIFICATIONS PASSED! ===');
  await pool.end();
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
