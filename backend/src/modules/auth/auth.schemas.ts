import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
  totpCode: z.string().trim().optional(),
});

export const verify2faLoginSchema = z.object({
  tempToken: z.string().min(1, 'Temporary 2FA token is required'),
  totpCode: z.string().trim().min(6, 'Authentication code must be at least 6 digits').max(8),
});

export const verifyOtpSchema = z.object({
  otpToken: z.string().min(1, 'OTP challenge token is required'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const resendOtpSchema = z.object({
  otpToken: z.string().min(1, 'OTP challenge token is required'),
});

export const verifyEnable2faSchema = z.object({
  code: z.string().trim().min(6, 'Authentication code must be at least 6 digits').max(8),
});

export const disable2faSchema = z.object({
  passwordOrCode: z.string().trim().min(1, 'Password or authentication code is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string().min(20, 'Invalid token'),
  newPassword: password,
});