import { z } from 'zod';

export const createRestaurantSchema = z.object({
  name: z.string().min(2).max(160),
  ownerName: z.string().min(2).max(100),
  ownerEmail: z.string().email(),
  ownerPassword: z.string().min(6).max(100),
  ownerPhone: z.string().max(20).optional(),
  planId: z.string().max(36).optional().default('plan-basic-default'),
  address: z.string().max(255).optional(),
});

export const updateRestaurantSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  address: z.string().max(255).optional().nullable(),
  status: z.enum(['pending_approval', 'active', 'suspended', 'inactive']).optional(),
  phone: z.string().max(20).optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstNumber: z.string().max(30).optional().nullable(),
});

export const toggleStatusSchema = z.object({
  status: z.enum(['pending_approval', 'active', 'suspended', 'inactive']),
});

export const createPlanSchema = z.object({
  name: z.string().min(2).max(80),
  price: z.number().min(0),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']).default('MONTHLY'),
  branchLimit: z.number().int().min(-1),
  userLimit: z.number().int().min(-1),
  features: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

export const updatePlanSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  price: z.number().min(0).optional(),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']).optional(),
  branchLimit: z.number().int().min(-1).optional(),
  userLimit: z.number().int().min(-1).optional(),
  features: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const assignSubscriptionSchema = z.object({
  planId: z.string().min(1),
  durationMonths: z.number().int().min(1).max(120).default(1),
  amount: z.number().min(0).optional(),
  providerRef: z.string().max(120).optional(),
  paymentStatus: z.enum(['PAID', 'PENDING', 'FAILED']).default('PAID'),
  graceDays: z.number().int().min(0).max(30).default(3),
});

