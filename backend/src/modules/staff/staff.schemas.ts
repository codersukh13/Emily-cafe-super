import { z } from 'zod';

export const staffBranchRoleEnum = z.enum([
  'BRANCH_MANAGER',
  'CASHIER',
  'WAITER',
  'KITCHEN_STAFF',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
]);

export const createEmployeeSchema = z.object({
  branchId: z.string().uuid(),
  employeeCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(5).max(20),
  email: z.string().email().max(191).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  designation: z.string().trim().min(2).max(80),
  department: z.string().trim().min(2).max(80),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Joining date must be in YYYY-MM-DD format'),
  salary: z.number().min(0, 'Salary must be non-negative').default(0),
  userId: z.string().uuid().optional().nullable(),
  createLogin: z.boolean().optional().default(false),
  branchRole: staffBranchRoleEnum.optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128).optional(),
});

export const resetEmployeePasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(128).optional(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  status: z.enum(['active', 'inactive', 'terminated']).optional(),
});

export const recordAttendanceSchema = z.object({
  branchId: z.string().uuid(),
  employeeId: z.string().uuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  checkIn: z.string().datetime().optional().nullable(),
  checkOut: z.string().datetime().optional().nullable(),
  status: z.enum(['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE', 'LATE']),
  overtimeMinutes: z.number().int().min(0).default(0),
  notes: z.string().max(255).optional().nullable(),
});

export const createLeaveSchema = z.object({
  branchId: z.string().uuid(),
  employeeId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be in YYYY-MM-DD format'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be in YYYY-MM-DD format'),
  reason: z.string().trim().min(2, 'Reason is required').max(1000),
});

export const updateLeaveStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
});

