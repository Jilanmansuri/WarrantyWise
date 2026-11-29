import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware';
import { parseInvoiceText, runInvoiceOcr, runInvoicePdfOcr } from '../services/ocrService';
import { AppError, verifyMagicBytes } from '../utils';

export async function parseInvoiceImage(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (req.file) {
      const mime = req.file.mimetype.toLowerCase();
      if (!verifyMagicBytes(req.file.buffer, mime)) {
        throw new AppError(
          'Unsupported or corrupted file content. Upload a valid JPEG, PNG, WEBP, HEIC, or PDF invoice.',
          400,
          'UNSUPPORTED_FILE_TYPE'
        );
      }

      const parsed =
        mime === 'application/pdf'
          ? await runInvoicePdfOcr(req.file.buffer)
          : await runInvoiceOcr(req.file.buffer);
      res.json({
        success: true,
        data: parsed,
      });
      return;
    }

    // Also support client-side ML Kit raw text parsing when device ran on-device OCR
    if (typeof req.body?.rawText === 'string' && req.body.rawText.trim().length > 0) {
      const parsed = parseInvoiceText(req.body.rawText, 90, 'tesseract');
      res.json({
        success: true,
        data: parsed,
      });
      return;
    }

    throw new AppError(
      'Please upload an invoice image or supply OCR text to parse.',
      400,
      'OCR_INPUT_REQUIRED'
    );
  } catch (err) {
    next(err);
  }
}
