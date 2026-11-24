import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { requireAuth } from '../../middleware/auth';
import { AppError } from '../../middleware/errorhandler';
import { asyncHandler } from '../../utils/asyncHandler';

export const uploadsRouter = Router();

export const ALLOWED_CATEGORIES = ['restaurant-logo', 'menu-item', 'expense-receipt'] as const;
export type UploadCategory = typeof ALLOWED_CATEGORIES[number];

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

const RECEIPT_MIMES = [...IMAGE_MIMES, 'application/pdf'];
const RECEIPT_EXTS = [...IMAGE_EXTS, '.pdf'];

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const category = req.params.category as UploadCategory;
    const dest = path.join(process.cwd(), 'uploads', category);
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${crypto.randomUUID()}${ext}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const category = req.params.category as UploadCategory;
  if (!ALLOWED_CATEGORIES.includes(category)) {
    return cb(new AppError(400, `Invalid category. Allowed: ${ALLOWED_CATEGORIES.join(', ')}`));
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype.toLowerCase();

  if (category === 'expense-receipt') {
    if (!RECEIPT_MIMES.includes(mime) || !RECEIPT_EXTS.includes(ext)) {
      return cb(new AppError(400, 'Invalid file type. Allowed for receipts: JPEG, PNG, WEBP, PDF'));
    }
  } else {
    if (!IMAGE_MIMES.includes(mime) || !IMAGE_EXTS.includes(ext)) {
      return cb(new AppError(400, `Invalid file type. Allowed for ${category}: JPEG, PNG, WEBP`));
    }
  }

  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter,
});

uploadsRouter.post(
  '/:category',
  requireAuth,
  (req: Request, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(new AppError(400, 'File size exceeds maximum allowed limit of 5 MB'));
          }
          return next(new AppError(400, `Upload error: ${err.message}`));
        }
        return next(err);
      }
      next();
    });
  },
  asyncHandler(async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'No file uploaded. Use field name "file"');
    }

    const category = req.params.category as UploadCategory;
    const url = `/uploads/${category}/${file.filename}`;

    res.status(201).json({
      url,
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
      mimetype: file.mimetype,
    });
  }),
);

