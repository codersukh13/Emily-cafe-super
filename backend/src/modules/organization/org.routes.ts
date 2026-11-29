import { Router, Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  registerRestaurantOnboardingSchema,
  createBranchSchema,
  createBranchMemberSchema,
  updateBranchMemberSchema,
  createRoleSchema,
  updateRoleSchema,
} from './org.schemas';
import * as svc from './org.service';

export const orgRouter = Router();

const COOKIE = 'refreshToken';
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api/auth',
};

const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: env.REFRESH_DAYS * 24 * 60 * 60 * 1000 });

// Public Onboarding: /api/org/onboard
orgRouter.post(
  '/onboard',
  validate(registerRestaurantOnboardingSchema),
  asyncHandler(async (req, res) => {
    const result = await svc.registerRestaurantOnboarding(req.body);
    res.status(201).json(result);
  }),
);

// Protected routes
orgRouter.use(requireAuth);

orgRouter.get(
  '/branches/accessible',
  asyncHandler(async (req, res) => {
    res.json(await svc.listAccessibleBranches(req.user!.id));
  }),
);

orgRouter.patch(
  '/branches/:branchId/upi',
  validate(z.object({ upiVpa: z.string().trim().max(120).nullable() })),
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.updateBranchUpi(req.user!.id, branchId.data, req.body.upiVpa));
  }),
);

orgRouter.patch(
  '/branches/:branchId/counter-settings',
  validate(
    z.object({
      upiVpa: z.string().trim().max(120).nullable().optional(),
      maxCashierDiscountPct: z.number().min(0).max(100).optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.updateBranchCounterSettings(req.user!.id, branchId.data, req.body));
  }),
);

orgRouter.put(
  '/branches/:branchId/manager-pin',
  validate(z.object({ pin: z.string().trim().regex(/^\d{4,12}$/, 'Manager PIN must be 4 to 12 digits') })),
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.setBranchManagerPin(req.user!.id, branchId.data, req.body.pin));
  }),
);

orgRouter.get('/branches/:branchId/members', asyncHandler(async (req, res) => {
  const branchId = z.string().uuid().safeParse(req.params.branchId);
  if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
  res.json({ members: await svc.listBranchMembers(req.user!.id, branchId.data) });
}));

orgRouter.post(
  '/branches/:branchId/members',
  validate(createBranchMemberSchema),
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.status(201).json(await svc.addBranchMember(req.user!.id, branchId.data, req.body));
  }),
);

orgRouter.patch(
  '/branches/:branchId/members/:memberId',
  validate(updateBranchMemberSchema),
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    const memberId = z.string().uuid().safeParse(req.params.memberId);
    if (!branchId.success || !memberId.success) return res.status(400).json({ error: 'Invalid branch or user ID' });
    res.json(await svc.updateBranchMemberRole(req.user!.id, branchId.data, memberId.data, req.body.role, req.body.customRoleId));
  }),
);

orgRouter.delete('/branches/:branchId/members/:memberId', asyncHandler(async (req, res) => {
  const branchId = z.string().uuid().safeParse(req.params.branchId);
  const memberId = z.string().uuid().safeParse(req.params.memberId);
  if (!branchId.success || !memberId.success) return res.status(400).json({ error: 'Invalid branch or user ID' });
  await svc.removeBranchMember(req.user!.id, branchId.data, memberId.data);
  res.status(204).send();
}));

// Permissions & Roles Routes
orgRouter.get(
  '/permissions',
  asyncHandler(async (_req, res) => {
    res.json(await svc.listSystemPermissions());
  }),
);

orgRouter.get(
  '/roles',
  asyncHandler(async (req, res) => {
    const restaurantId = z.string().uuid().safeParse(req.query.restaurantId);
    if (!restaurantId.success) return res.status(400).json({ error: 'Valid restaurantId query parameter is required' });
    res.json(await svc.listRestaurantRoles(req.user!.id, restaurantId.data));
  }),
);

orgRouter.post(
  '/roles',
  validate(createRoleSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await svc.createCustomRole(req.user!.id, req.body.restaurantId, req.body));
  }),
);

orgRouter.put(
  '/roles/:roleId',
  validate(updateRoleSchema),
  asyncHandler(async (req, res) => {
    const roleId = z.string().uuid().safeParse(req.params.roleId);
    const restaurantId = z.string().uuid().safeParse(req.query.restaurantId || req.body.restaurantId);
    if (!roleId.success || !restaurantId.success) {
      return res.status(400).json({ error: 'Valid roleId parameter and restaurantId are required' });
    }
    res.json(await svc.updateCustomRole(req.user!.id, restaurantId.data, roleId.data, req.body));
  }),
);

orgRouter.delete(
  '/roles/:roleId',
  asyncHandler(async (req, res) => {
    const roleId = z.string().uuid().safeParse(req.params.roleId);
    const restaurantId = z.string().uuid().safeParse(req.query.restaurantId);
    if (!roleId.success || !restaurantId.success) {
      return res.status(400).json({ error: 'Valid roleId parameter and restaurantId query parameter are required' });
    }
    res.json(await svc.deleteCustomRole(req.user!.id, restaurantId.data, roleId.data));
  }),
);

orgRouter.get(
  '/restaurants',
  asyncHandler(async (req, res) => {
    const list = await svc.getUserRestaurants(req.user!.id);
    res.json(list);
  }),
);

orgRouter.post(
  '/branches',
  validate(createBranchSchema),
  asyncHandler(async (req, res) => {
    const r = await svc.createBranch(req.user!.id, req.body);
    res.status(201).json(r);
  }),
);