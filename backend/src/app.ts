import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/errorhandler';
import { authRouter } from './modules/auth/auth.routes';
import { orgRouter } from './modules/organization/org.routes';
import { menuRouter } from './modules/menu/menu.routes';
import { ordersRouter } from './modules/orders/orders.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { tablesRouter } from './modules/tables/tables.routes';
import { kotRouter } from './modules/kitchen/kot.routes';
import { billingRouter } from './modules/billing/billing.routes';
import { customersRouter } from './modules/customers/customers.routes';
import { reservationsRouter } from './modules/reservations/reservations.routes';
import { superAdminRouter } from './modules/super-admin/super-admin.routes';
import { inventoryRouter } from './modules/inventory/inventory.routes';
import { suppliersRouter } from './modules/suppliers/suppliers.routes';
import { purchasesRouter } from './modules/purchases/purchases.routes';
import { recipesRouter } from './modules/recipes/recipes.routes';
import { expensesRouter } from './modules/expenses/expenses.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { integrationsRouter } from './modules/integrations/integrations.routes';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { shiftsRouter } from './modules/shifts/shifts.routes';
import { couponsRouter } from './modules/coupons/coupons.routes';
import { csrfProtection } from './middleware/csrf';
import { requireActiveRestaurant } from './middleware/auth';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(csrfProtection);

// Safe static file serving for uploads
app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  express.static(path.join(process.cwd(), 'uploads'), {
    maxAge: '1y',
    immutable: true,
  }),
);

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/org', orgRouter);
app.use('/api/uploads', requireActiveRestaurant, uploadsRouter);
app.use('/api/menu', requireActiveRestaurant, menuRouter);
app.use('/api/orders', requireActiveRestaurant, ordersRouter);
app.use('/api/billing', requireActiveRestaurant, billingRouter);
app.use('/api/dashboard', requireActiveRestaurant, dashboardRouter);
app.use('/api/tables', requireActiveRestaurant, tablesRouter);
app.use('/api/kots', requireActiveRestaurant, kotRouter);
app.use('/api/customers', requireActiveRestaurant, customersRouter);
app.use('/api/reservations', requireActiveRestaurant, reservationsRouter);
app.use('/api/super-admin', superAdminRouter);
app.use('/api/inventory', requireActiveRestaurant, inventoryRouter);
app.use('/api/suppliers', requireActiveRestaurant, suppliersRouter);
app.use('/api/purchases', requireActiveRestaurant, purchasesRouter);
app.use('/api/recipes', requireActiveRestaurant, recipesRouter);
app.use('/api/expenses', requireActiveRestaurant, expensesRouter);
app.use('/api/staff', requireActiveRestaurant, staffRouter);
app.use('/api/reports', requireActiveRestaurant, reportsRouter);
app.use('/api/audit-logs', requireActiveRestaurant, auditRouter);
app.use('/api/notifications', requireActiveRestaurant, notificationsRouter);
app.use('/api/settings', requireActiveRestaurant, settingsRouter);
app.use('/api/integrations', requireActiveRestaurant, integrationsRouter);
app.use('/api/shifts', requireActiveRestaurant, shiftsRouter);
app.use('/api/coupons', requireActiveRestaurant, couponsRouter);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);
