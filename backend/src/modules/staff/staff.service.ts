import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission, roleHasPermission } from '../organization/branch-access';
import type { z } from 'zod';
import type {
  createEmployeeSchema,
  updateEmployeeSchema,
  recordAttendanceSchema,
  createLeaveSchema,
} from './staff.schemas';

function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

// -------------------------------------------------------------
// Employee Directory
// -------------------------------------------------------------

export async function listEmployees(
  userId: string,
  branchId: string,
  options?: { department?: string; status?: string; search?: string },
) {
  const access = await requireBranchPermission(userId, branchId, 'staff.view');
  const canViewSalary = roleHasPermission(access.role, 'staff.salary_view');

  let sql = `
    SELECT
      e.id,
      e.restaurant_id AS restaurantId,
      e.branch_id AS branchId,
      e.user_id AS userId,
      e.employee_code AS employeeCode,
      e.name,
      e.mobile,
      e.email,
      e.address,
      e.designation,
      e.department,
      e.joining_date AS joiningDate,
      e.salary,
      e.status,
      e.created_at AS createdAt,
      b.name AS branchName
    FROM employees e
    JOIN branches b ON b.id = e.branch_id
    WHERE e.branch_id = ?
  `;
  const params: any[] = [branchId];

  if (options?.department) {
    sql += ' AND e.department = ?';
    params.push(options.department);
  }
  if (options?.status) {
    sql += ' AND e.status = ?';
    params.push(options.status);
  }
  if (options?.search) {
    sql += ' AND (e.name LIKE ? OR e.employee_code LIKE ? OR e.designation LIKE ?)';
    const term = `%${options.search}%`;
    params.push(term, term, term);
  }

  sql += ' ORDER BY e.name ASC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);

  return rows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurantId,
    branchId: r.branchId,
    branchName: r.branchName,
    userId: r.userId,
    employeeCode: r.employeeCode,
    name: r.name,
    mobile: r.mobile,
    email: r.email,
    address: r.address,
    designation: r.designation,
    department: r.department,
    joiningDate: r.joiningDate instanceof Date ? r.joiningDate.toISOString().split('T')[0] : r.joiningDate,
    // Mask salary if user does not have staff.salary_view permission
    salary: canViewSalary ? Number(r.salary) : null,
    canViewSalary,
    status: r.status,
    createdAt: r.createdAt,
  }));
}

export async function createEmployee(
  userId: string,
  input: z.infer<typeof createEmployeeSchema>,
) {
  const access = await requireBranchPermission(userId, input.branchId, 'staff.manage');

  // Verify employeeCode uniqueness in restaurant
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM employees WHERE restaurant_id = ? AND employee_code = ?',
    [access.restaurantId, input.employeeCode.trim()],
  );
  if (existing.length > 0) {
    throw new AppError(400, `Employee code "${input.employeeCode}" already exists in this restaurant`);
  }

  const id = crypto.randomUUID();
  const salary = roundCurrency(input.salary || 0);

  await pool.query(
    `INSERT INTO employees (
       id, restaurant_id, branch_id, user_id, employee_code, name, mobile,
       email, address, designation, department, joining_date, salary, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      id,
      access.restaurantId,
      input.branchId,
      input.userId || null,
      input.employeeCode.trim(),
      input.name.trim(),
      input.mobile.trim(),
      input.email?.trim() || null,
      input.address?.trim() || null,
      input.designation.trim(),
      input.department.trim(),
      input.joiningDate,
      salary,
    ],
  );

  return {
    id,
    restaurantId: access.restaurantId,
    branchId: input.branchId,
    employeeCode: input.employeeCode.trim(),
    name: input.name.trim(),
    mobile: input.mobile.trim(),
    email: input.email?.trim() || null,
    designation: input.designation.trim(),
    department: input.department.trim(),
    joiningDate: input.joiningDate,
    salary,
    status: 'active',
  };
}

export async function updateEmployee(
  userId: string,
  employeeId: string,
  input: z.infer<typeof updateEmployeeSchema>,
) {
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id, branch_id, restaurant_id FROM employees WHERE id = ?',
    [employeeId],
  );
  const emp = existing[0];
  if (!emp) throw new AppError(404, 'Employee not found');

  const access = await requireBranchPermission(userId, emp.branch_id, 'staff.manage');

  // If salary is being updated, verify permission
  if (input.salary !== undefined) {
    const canViewSalary = roleHasPermission(access.role, 'staff.salary_view');
    if (!canViewSalary) {
      throw new AppError(403, 'Permission denied: Cannot edit employee salary');
    }
  }

  const fields: string[] = [];
  const params: any[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name.trim());
  }
  if (input.mobile !== undefined) {
    fields.push('mobile = ?');
    params.push(input.mobile.trim());
  }
  if (input.email !== undefined) {
    fields.push('email = ?');
    params.push(input.email?.trim() || null);
  }
  if (input.address !== undefined) {
    fields.push('address = ?');
    params.push(input.address?.trim() || null);
  }
  if (input.designation !== undefined) {
    fields.push('designation = ?');
    params.push(input.designation.trim());
  }
  if (input.department !== undefined) {
    fields.push('department = ?');
    params.push(input.department.trim());
  }
  if (input.joiningDate !== undefined) {
    fields.push('joining_date = ?');
    params.push(input.joiningDate);
  }
  if (input.salary !== undefined) {
    fields.push('salary = ?');
    params.push(roundCurrency(input.salary));
  }
  if (input.status !== undefined) {
    fields.push('status = ?');
    params.push(input.status);
  }

  if (fields.length > 0) {
    params.push(employeeId);
    await pool.query(`UPDATE employees SET ${fields.join(', ')} WHERE id = ?`, params);
  }

  return { id: employeeId, ...input };
}

export async function deleteEmployee(userId: string, employeeId: string) {
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id, branch_id FROM employees WHERE id = ?',
    [employeeId],
  );
  const emp = existing[0];
  if (!emp) throw new AppError(404, 'Employee not found');

  await requireBranchPermission(userId, emp.branch_id, 'staff.manage');

  // Soft deactivate employee
  await pool.query("UPDATE employees SET status = 'inactive' WHERE id = ?", [employeeId]);
  return { success: true, id: employeeId };
}

// -------------------------------------------------------------
// Daily Attendance Management
// -------------------------------------------------------------

export async function getDailyAttendance(
  userId: string,
  branchId: string,
  date: string,
) {
  await requireBranchPermission(userId, branchId, 'staff.view');

  const sql = `
    SELECT
      e.id AS employeeId,
      e.employee_code AS employeeCode,
      e.name AS employeeName,
      e.designation,
      e.department,
      a.id AS attendanceId,
      a.attendance_date AS attendanceDate,
      a.check_in AS checkIn,
      a.check_out AS checkOut,
      a.status,
      a.overtime_minutes AS overtimeMinutes,
      a.notes
    FROM employees e
    LEFT JOIN attendance a ON a.employee_id = e.id AND a.attendance_date = ?
    WHERE e.branch_id = ? AND e.status = 'active'
    ORDER BY e.name ASC
  `;

  const [rows] = await pool.query<RowDataPacket[]>(sql, [date, branchId]);

  let presentCount = 0;
  let absentCount = 0;
  let halfDayCount = 0;
  let leaveCount = 0;
  let lateCount = 0;
  let unmarkedCount = 0;

  const records = rows.map((r) => {
    const status = r.status || 'UNMARKED';
    if (status === 'PRESENT') presentCount++;
    else if (status === 'ABSENT') absentCount++;
    else if (status === 'HALF_DAY') halfDayCount++;
    else if (status === 'LEAVE') leaveCount++;
    else if (status === 'LATE') lateCount++;
    else unmarkedCount++;

    return {
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      designation: r.designation,
      department: r.department,
      attendanceId: r.attendanceId,
      attendanceDate: date,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      status: r.status || null,
      overtimeMinutes: Number(r.overtimeMinutes || 0),
      notes: r.notes || null,
    };
  });

  return {
    branchId,
    date,
    totalEmployees: records.length,
    presentCount,
    absentCount,
    halfDayCount,
    leaveCount,
    lateCount,
    unmarkedCount,
    records,
  };
}

export async function recordAttendance(
  userId: string,
  input: z.infer<typeof recordAttendanceSchema>,
) {
  await requireBranchPermission(userId, input.branchId, 'attendance.manage');

  // Verify employee exists in branch
  const [empRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name FROM employees WHERE id = ? AND branch_id = ? AND status = 'active'",
    [input.employeeId, input.branchId],
  );
  if (!empRows[0]) throw new AppError(404, 'Active employee not found in this branch');

  const id = crypto.randomUUID();
  const checkInDate = input.checkIn ? new Date(input.checkIn) : null;
  const checkOutDate = input.checkOut ? new Date(input.checkOut) : null;

  await pool.query(
    `INSERT INTO attendance (
       id, employee_id, branch_id, attendance_date, check_in, check_out,
       status, overtime_minutes, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       check_in = VALUES(check_in),
       check_out = VALUES(check_out),
       status = VALUES(status),
       overtime_minutes = VALUES(overtime_minutes),
       notes = VALUES(notes),
       updated_at = CURRENT_TIMESTAMP`,
    [
      id,
      input.employeeId,
      input.branchId,
      input.attendanceDate,
      checkInDate,
      checkOutDate,
      input.status,
      input.overtimeMinutes || 0,
      input.notes || null,
    ],
  );

  return {
    employeeId: input.employeeId,
    branchId: input.branchId,
    attendanceDate: input.attendanceDate,
    status: input.status,
    checkIn: input.checkIn || null,
    checkOut: input.checkOut || null,
    overtimeMinutes: input.overtimeMinutes || 0,
    notes: input.notes || null,
  };
}

// -------------------------------------------------------------
// Leave Management
// -------------------------------------------------------------

export async function listLeaves(
  userId: string,
  branchId: string,
  options?: { status?: string },
) {
  await requireBranchPermission(userId, branchId, 'staff.view');

  let sql = `
    SELECT
      l.id,
      l.employee_id AS employeeId,
      l.branch_id AS branchId,
      l.start_date AS startDate,
      l.end_date AS endDate,
      l.reason,
      l.status,
      l.approved_by_id AS approvedById,
      l.created_at AS createdAt,
      e.name AS employeeName,
      e.employee_code AS employeeCode,
      e.designation,
      e.department,
      u.name AS approvedByName
    FROM leaves l
    JOIN employees e ON e.id = l.employee_id
    LEFT JOIN users u ON u.id = l.approved_by_id
    WHERE l.branch_id = ?
  `;
  const params: any[] = [branchId];

  if (options?.status) {
    sql += ' AND l.status = ?';
    params.push(options.status);
  }

  sql += ' ORDER BY l.created_at DESC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);

  return rows.map((r) => ({
    id: r.id,
    employeeId: r.employeeId,
    employeeName: r.employeeName,
    employeeCode: r.employeeCode,
    designation: r.designation,
    department: r.department,
    branchId: r.branchId,
    startDate: r.startDate instanceof Date ? r.startDate.toISOString().split('T')[0] : r.startDate,
    endDate: r.endDate instanceof Date ? r.endDate.toISOString().split('T')[0] : r.endDate,
    reason: r.reason,
    status: r.status,
    approvedById: r.approvedById,
    approvedByName: r.approvedByName || null,
    createdAt: r.createdAt,
  }));
}

export async function createLeave(
  userId: string,
  input: z.infer<typeof createLeaveSchema>,
) {
  await requireBranchPermission(userId, input.branchId, 'staff.view');

  if (input.startDate > input.endDate) {
    throw new AppError(400, 'Start date cannot be after end date');
  }

  const [empRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name FROM employees WHERE id = ? AND branch_id = ? AND status = 'active'",
    [input.employeeId, input.branchId],
  );
  if (!empRows[0]) throw new AppError(404, 'Employee not found');

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO leaves (id, employee_id, branch_id, start_date, end_date, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
    [id, input.employeeId, input.branchId, input.startDate, input.endDate, input.reason.trim()],
  );

  return {
    id,
    employeeId: input.employeeId,
    branchId: input.branchId,
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason.trim(),
    status: 'PENDING',
  };
}

export async function updateLeaveStatus(
  userId: string,
  leaveId: string,
  status: 'APPROVED' | 'REJECTED',
) {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, employee_id, branch_id, start_date, end_date, status FROM leaves WHERE id = ?',
    [leaveId],
  );
  const leave = rows[0];
  if (!leave) throw new AppError(404, 'Leave request not found');

  await requireBranchPermission(userId, leave.branch_id, 'staff.manage');

  await pool.query(
    'UPDATE leaves SET status = ?, approved_by_id = ? WHERE id = ?',
    [status, userId, leaveId],
  );

  // If approved, mark attendance records for those dates as LEAVE
  if (status === 'APPROVED') {
    const start = new Date(leave.start_date);
    const end = new Date(leave.end_date);
    const cur = new Date(start);

    while (cur <= end) {
      const dateStr = cur.toISOString().split('T')[0];
      const attId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO attendance (id, employee_id, branch_id, attendance_date, status, notes)
         VALUES (?, ?, ?, ?, 'LEAVE', 'Approved Leave')
         ON DUPLICATE KEY UPDATE status = 'LEAVE', notes = 'Approved Leave', updated_at = CURRENT_TIMESTAMP`,
        [attId, leave.employee_id, leave.branch_id, dateStr],
      );
      cur.setDate(cur.getDate() + 1);
    }
  }

  return { id: leaveId, status, approvedById: userId };
}
