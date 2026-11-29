import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  signupSchema,
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verify2faLoginSchema,
  verifyEnable2faSchema,
  disable2faSchema,
  verifyOtpSchema,
  resendOtpSchema,
} from './auth.schemas';
import * as svc from './auth.service';

export const authRouter = Router();

const COOKIE = 'refreshToken';
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api/auth',
};

const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: env.REFRESH_DAYS * 24 * 60 * 60 * 1000 });

const clearRefreshCookie = (res: Response) => res.clearCookie(COOKIE, cookieOptions);

const limiter = (minutes: number, max: number) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  });

authRouter.post('/signup', limiter(60, 20), validate(signupSchema), asyncHandler(async (req, res) => {
  const r = await svc.signup(req.body);
  setRefreshCookie(res, r.refreshToken);
  res.status(201).json({ accessToken: r.accessToken, user: r.user });
}));

authRouter.post('/login', limiter(15, 30), validate(loginSchema), asyncHandler(async (req, res) => {
  const r = await svc.login(req.body.email, req.body.password, req.body.totpCode);
  if ('require2fa' in r && r.require2fa) {
    return res.json({ require2fa: true, tempToken: r.tempToken, user: r.user });
  }
  res.json(r);
}));

authRouter.post('/2fa/verify-login', limiter(15, 20), validate(verify2faLoginSchema), asyncHandler(async (req, res) => {
  const r = await svc.verify2faLogin(req.body.tempToken, req.body.totpCode);
  res.json(r);
}));

authRouter.post('/verify-otp', limiter(15, 30), validate(verifyOtpSchema), asyncHandler(async (req, res) => {
  const r = await svc.verifyEmailOtp(req.body.otpToken, req.body.otp);
  setRefreshCookie(res, r.refreshToken);
  res.json({ accessToken: r.accessToken, user: r.user });
}));

authRouter.post('/resend-otp', limiter(15, 20), validate(resendOtpSchema), asyncHandler(async (req, res) => {
  const r = await svc.resendEmailOtp(req.body.otpToken);
  res.json(r);
}));

authRouter.get('/2fa/status', requireAuth, asyncHandler(async (req, res) => {
  res.json(await svc.get2faStatus(req.user!.id));
}));

authRouter.post('/2fa/setup', requireAuth, asyncHandler(async (req, res) => {
  const result = await svc.setup2fa(req.user!.id);
  res.json(result);
}));

authRouter.post('/2fa/verify-enable', requireAuth, validate(verifyEnable2faSchema), asyncHandler(async (req, res) => {
  const result = await svc.verifyEnable2fa(req.user!.id, req.body.code);
  res.json(result);
}));

authRouter.post('/2fa/disable', requireAuth, validate(disable2faSchema), asyncHandler(async (req, res) => {
  const result = await svc.disable2fa(req.user!.id, req.body.passwordOrCode);
  res.json(result);
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  try {
    const r = await svc.refresh(req.cookies?.[COOKIE]);
    setRefreshCookie(res, r.refreshToken);
    res.json({ accessToken: r.accessToken, user: r.user });
  } catch (e) {
    clearRefreshCookie(res);
    throw e;
  }
}));

authRouter.post('/logout', asyncHandler(async (req, res) => {
  await svc.logout(req.cookies?.[COOKIE]);
  clearRefreshCookie(res);
  res.json({ ok: true });
}));

authRouter.post('/logout-all', requireAuth, asyncHandler(async (req, res) => {
  await svc.logoutAll(req.user!.id);
  clearRefreshCookie(res);
  res.json({ ok: true });
}));

authRouter.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json(await svc.me(req.user!.id));
}));

authRouter.post('/change-password', requireAuth, validate(changePasswordSchema), asyncHandler(async (req, res) => {
  const r = await svc.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
  setRefreshCookie(res, r.refreshToken);
  res.json({ accessToken: r.accessToken, user: r.user });
}));

authRouter.post('/forgot-password', limiter(60, 10), validate(forgotPasswordSchema), asyncHandler(async (req, res) => {
  await svc.forgotPassword(req.body.email);
  res.json({ message: 'If that email is registered, a reset link has been sent.' });
}));

authRouter.post('/reset-password', limiter(60, 20), validate(resetPasswordSchema), asyncHandler(async (req, res) => {
  await svc.resetPassword(req.body.token, req.body.newPassword);
  res.json({ message: 'Password updated. Please log in with your new password.' });
}));