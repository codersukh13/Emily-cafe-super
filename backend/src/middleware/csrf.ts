import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from './errorhandler';

/**
 * Validates Origin / Referer header for state-changing requests using cookie authentication.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  // Only apply to state-changing methods
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  // Only enforce when credentials / cookies are present
  if (!req.cookies?.refreshToken && !req.headers.cookie) {
    return next();
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const source = origin || (referer ? new URL(referer).origin : undefined);

  // If no origin/referer supplied (e.g. same-process test, CLI curl, or mobile app), allow
  if (!source) {
    return next();
  }

  try {
    const sourceUrl = new URL(source);
    const clientUrl = new URL(env.CLIENT_URL);

    const isMatch =
      sourceUrl.origin === clientUrl.origin ||
      sourceUrl.hostname === 'localhost' ||
      sourceUrl.hostname === '127.0.0.1' ||
      sourceUrl.host === req.headers.host;

    if (!isMatch) {
      console.warn(`[CSRF Blocked] Untrusted origin: ${source} (expected: ${env.CLIENT_URL})`);
      return next(new AppError(403, 'CSRF verification failed: untrusted origin'));
    }

    next();
  } catch (err) {
    return next(new AppError(403, 'CSRF verification failed: malformed origin'));
  }
}

