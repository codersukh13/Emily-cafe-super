import path from 'path';
import fs from 'fs';
import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../middleware/errorhandler';
import { runSubscriptionExpiryCheck } from '../../jobs/subscriptionExpiryJob';
import { runDatabaseBackup, listBackups } from '../../jobs/backupJob';
import { getSuperAdminIntegrationsHealth } from '../integrations/integrations.service';
import {
  createRestaurantSchema,
  updateRestaurantSchema,
  toggleStatusSchema,
  createPlanSchema,
  updatePlanSchema,
  assignSubscriptionSchema,
} from './super-admin.schemas';
import * as superAdminSvc from './super-admin.service';

export const superAdminRouter = Router();

// Apply super admin authentication & authorization to all routes
superAdminRouter.use(requireAuth);
superAdminRouter.use(requireRole('SUPER_ADMIN'));

// 1. Dashboard metrics
superAdminRouter.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const data = await superAdminSvc.getSuperAdminDashboard();
    res.json(data);
  }),
);

// 2. Restaurants
superAdminRouter.get(
  '/restaurants',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const data = await superAdminSvc.listRestaurants({ search, status });
    res.json(data);
  }),
);

superAdminRouter.post(
  '/restaurants',
  validate(createRestaurantSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.createRestaurant(req.body);
    res.status(201).json(result);
  }),
);

superAdminRouter.get(
  '/restaurants/:id',
  asyncHandler(async (req, res) => {
    const data = await superAdminSvc.getRestaurantDetails(req.params.id);
    res.json(data);
  }),
);

superAdminRouter.patch(
  '/restaurants/:id',
  validate(updateRestaurantSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.updateRestaurant(req.params.id, req.body);
    res.json(result);
  }),
);

superAdminRouter.patch(
  '/restaurants/:id/status',
  validate(toggleStatusSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.toggleRestaurantStatus(req.params.id, req.body.status);
    res.json(result);
  }),
);

superAdminRouter.post(
  '/restaurants/:id/activate',
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.activateRestaurant(req.params.id, req.user!.id);
    res.json(result);
  }),
);

// 3. Subscription assignment / renewal
superAdminRouter.post(
  '/restaurants/:id/subscription',
  validate(assignSubscriptionSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.assignSubscription(req.params.id, req.body);
    res.json(result);
  }),
);

// 4. Subscription Plans
superAdminRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const data = await superAdminSvc.listPlans();
    res.json(data);
  }),
);

superAdminRouter.post(
  '/plans',
  validate(createPlanSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.createPlan(req.body);
    res.status(201).json(result);
  }),
);

superAdminRouter.patch(
  '/plans/:id',
  validate(updatePlanSchema),
  asyncHandler(async (req, res) => {
    const result = await superAdminSvc.updatePlan(req.params.id, req.body);
    res.json(result);
  }),
);

// 5. Automation Jobs
superAdminRouter.post(
  '/jobs/run-expiry-check',
  asyncHandler(async (_req, res) => {
    const result = await runSubscriptionExpiryCheck();
    res.json(result);
  }),
);

// 6. Automated & Manual Backups
superAdminRouter.get(
  '/backups',
  asyncHandler(async (_req, res) => {
    const data = await listBackups();
    res.json({ backups: data });
  }),
);

superAdminRouter.post(
  '/backups/run',
  asyncHandler(async (req, res) => {
    const result = await runDatabaseBackup(req.user?.id);
    res.status(result.status === 'COMPLETED' ? 201 : 500).json(result);
  }),
);

// 7. Cross-Tenant Integrations Health Monitor
superAdminRouter.get(
  '/integrations/health',
  asyncHandler(async (_req, res) => {
    const branches = await getSuperAdminIntegrationsHealth();
    res.json({ branches });
  }),
);

superAdminRouter.get(
  '/backups/:filename/download',
  asyncHandler(async (req, res) => {
    const filename = path.basename(req.params.filename);
    const backupsDir = path.resolve(__dirname, '../../../backups');
    const filePath = path.join(backupsDir, filename);

    if (!fs.existsSync(filePath)) {
      throw new AppError(404, 'Backup file not found');
    }

    res.download(filePath, filename);
  }),
);

