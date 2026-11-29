import { Router } from 'express';
import ExcelJS from 'exceljs';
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
    } else if (query.format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Emily Cafe POS';
      workbook.created = new Date();
      const sheet = workbook.addWorksheet(query.type.toUpperCase().slice(0, 31));

      const headers = exportResult.headers || [];
      const rows = exportResult.rows || [];

      const headerRow = sheet.addRow(headers);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F1A17' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      });
      headerRow.height = 24;

      const currencyCols = new Set<number>();
      headers.forEach((h: string, idx: number) => {
        if (/(INR|Revenue|Spend|Sales|Amount|Cost|Profit|Tax|Expenses|Valuation|Purchased|Value)/i.test(h)) {
          currencyCols.add(idx + 1);
        }
      });

      for (const r of rows) {
        const added = sheet.addRow(r);
        added.eachCell((cell, colNumber) => {
          if (currencyCols.has(colNumber) && typeof cell.value === 'number') {
            cell.numFmt = '₹#,##0.00';
          }
        });
      }

      if (rows.length > 0) {
        const totals = headers.map((_: string, idx: number) => {
          if (idx === 0) return 'TOTAL';
          if (currencyCols.has(idx + 1) || /(Count|Orders|Quantity)/i.test(headers[idx])) {
            return rows.reduce((sum: number, row: any[]) => sum + (typeof row[idx] === 'number' ? row[idx] : 0), 0);
          }
          return '';
        });
        const totalRow = sheet.addRow(totals);
        totalRow.eachCell((cell, colNumber) => {
          cell.font = { bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF7F2' } };
          if (currencyCols.has(colNumber) && typeof cell.value === 'number') {
            cell.numFmt = '₹#,##0.00';
          }
        });
      }

      sheet.columns.forEach((col) => {
        let maxLen = 14;
        col.eachCell?.({ includeEmpty: true }, (cell) => {
          const len = String(cell.value ?? '').length;
          if (len + 4 > maxLen) maxLen = Math.min(40, len + 4);
        });
        col.width = maxLen;
      });

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="emily_cafe_${query.type}_${Date.now()}.xlsx"`,
      );
      await workbook.xlsx.write(res);
      res.end();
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

