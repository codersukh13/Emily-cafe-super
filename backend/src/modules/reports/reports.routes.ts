import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { reportQuerySchema, reportExportQuerySchema } from './reports.schemas';
import * as svc from './reports.service';

export const reportsRouter = Router();

reportsRouter.use(requireAuth);

reportsRouter.get(
  '/sales',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getSalesReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/products',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getProductsReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/categories',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getCategoriesReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/payments',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getPaymentsReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/taxes',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getTaxesReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/expenses',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getExpensesReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/profit-loss',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getProfitLossReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/inventory',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getInventoryReport(scope);
    res.json(data);
  }),
);

reportsRouter.get(
  '/purchases',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getPurchasesReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/customers',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getCustomersReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/branches-comparison',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      req.query.branchId as string | undefined,
      req.query.restaurantId as string | undefined,
    );
    const data = await svc.getBranchesComparisonReport(scope, req.query as any);
    res.json(data);
  }),
);

reportsRouter.get(
  '/export',
  validateQuery(reportExportQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as any;
    const scope = await svc.resolveReportScope(
      req.user!.id,
      req.user!.role,
      query.branchId,
      query.restaurantId,
    );
    const exportResult = await svc.generateExport(scope, query.type, query);

    if (query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="emily_cafe_${query.type}_${Date.now()}.csv"`,
      );
      res.status(200).send(exportResult.csv);
    } else {
      res.json({
        ok: true,
        type: query.type,
        generatedAt: new Date().toISOString(),
        ...exportResult,
      });
    }
  }),
);

