import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  resetEmployeePasswordSchema,
  recordAttendanceSchema,
  createLeaveSchema,
  updateLeaveStatusSchema,
} from './staff.schemas';
import * as staffSvc from './staff.service';

export const staffRouter = Router();
staffRouter.use(requireAuth);

// -------------------------------------------------------------
// Employees
// -------------------------------------------------------------

staffRouter.get(
  '/employees',
  asyncHandler(async (req, res) => {
    const branchId = req.query.branchId as string;
    if (!branchId) return res.status(400).json({ error: 'branchId is required' });

    const department = typeof req.query.department === 'string' ? req.query.department : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const employees = await staffSvc.listEmployees(req.user!.id, branchId, {
      department,
      status,
      search,
    });
    res.json(employees);
  }),
);

staffRouter.post(
  '/employees',
  validate(createEmployeeSchema),
  asyncHandler(async (req, res) => {
    const result = await staffSvc.createEmployee(req.user!.id, req.body);
    res.status(201).json(result);
  }),
);

staffRouter.patch(
  '/employees/:id',
  validate(updateEmployeeSchema),
  asyncHandler(async (req, res) => {
    const result = await staffSvc.updateEmployee(req.user!.id, req.params.id, req.body);
    res.json(result);
  }),
);

staffRouter.delete(
  '/employees/:id',
  asyncHandler(async (req, res) => {
    const result = await staffSvc.deleteEmployee(req.user!.id, req.params.id);
    res.json(result);
  }),
);

staffRouter.post(
  '/employees/:employeeId/reset-password',
  validate(resetEmployeePasswordSchema),
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.employeeId);
    if (!parsedId.success) return res.status(400).json({ error: 'Invalid employee ID' });
    const result = await staffSvc.resetEmployeePassword(req.user!.id, parsedId.data, req.body.password);
    res.json(result);
  }),
);

// -------------------------------------------------------------
// Daily Attendance
// -------------------------------------------------------------

staffRouter.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const branchId = req.query.branchId as string;
    if (!branchId) return res.status(400).json({ error: 'branchId is required' });

    const date = (req.query.date as string) || new Date().toISOString().split('T')[0];

    const attendance = await staffSvc.getDailyAttendance(req.user!.id, branchId, date);
    res.json(attendance);
  }),
);

staffRouter.post(
  '/attendance',
  validate(recordAttendanceSchema),
  asyncHandler(async (req, res) => {
    const result = await staffSvc.recordAttendance(req.user!.id, req.body);
    res.json(result);
  }),
);

// -------------------------------------------------------------
// Leave Management
// -------------------------------------------------------------

staffRouter.get(
  '/leaves',
  asyncHandler(async (req, res) => {
    const branchId = req.query.branchId as string;
    if (!branchId) return res.status(400).json({ error: 'branchId is required' });

    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const leaves = await staffSvc.listLeaves(req.user!.id, branchId, { status });
    res.json(leaves);
  }),
);

staffRouter.post(
  '/leaves',
  validate(createLeaveSchema),
  asyncHandler(async (req, res) => {
    const result = await staffSvc.createLeave(req.user!.id, req.body);
    res.status(201).json(result);
  }),
);

staffRouter.patch(
  '/leaves/:id/status',
  validate(updateLeaveStatusSchema),
  asyncHandler(async (req, res) => {
    const result = await staffSvc.updateLeaveStatus(req.user!.id, req.params.id, req.body.status);
    res.json(result);
  }),
);

