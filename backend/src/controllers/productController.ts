import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware';
import { AMC } from '../models/AMC';
import { DocumentModel } from '../models/Document';
import { FamilyMember } from '../models/FamilyMember';
import { Maintenance } from '../models/Maintenance';
import { IProduct, LIFECYCLE_STATUSES, PRODUCT_CATEGORIES, Product } from '../models/Product';
import { ProductEvent } from '../models/ProductEvent';
import { Repair } from '../models/Repair';
import { WarrantyClaim } from '../models/WarrantyClaim';
import { resolveProductAccess } from '../services/familyAccessService';
import {
  analyzeProductOwnershipCost,
  buildProductLifecycleTimeline,
  computeProductHealthScore,
  evaluateClaimReadiness,
  recordProductEvent,
} from '../services/productAnalyticsService';
import { deleteFileFromStorage } from '../services/storageService';
import {
  calculateExtendedWarrantyDates,
  calculateWarrantyDates,
  computeWarrantyMetrics,
} from '../services/warrantyService';
import { AppError, diffCalendarDays, toUtcDateOnly } from '../utils';

export const createProductSchema = z.object({
  productName: z.string().trim().min(1, 'Product name is required').max(140),
  brand: z.string().trim().min(1, 'Brand is required').max(80),
  modelNumber: z.string().trim().max(80).optional(),
  serialNumber: z.string().trim().max(100).optional(),
  category: z.enum(PRODUCT_CATEGORIES).default('Other'),
  purchaseDate: z.string().min(1, 'Purchase date is required'),
  purchasePrice: z.coerce.number().min(0).optional(),
  currency: z.string().trim().max(10).default('USD'),
  sellerName: z.string().trim().max(120).optional(),
  invoiceNumber: z.string().trim().max(80).optional(),
  warrantyDurationMonths: z.coerce.number().int().min(0).max(600),
  warrantyStartDate: z.string().optional(),
  warrantyEndDate: z.string().optional(),
  extendedWarrantyProvider: z.string().trim().max(120).optional(),
  extendedWarrantyMonths: z.coerce.number().int().min(0).max(600).optional(),
  extendedWarrantyCost: z.coerce.number().min(0).optional(),
  extendedWarrantyStartDate: z.string().optional(),
  extendedWarrantyEndDate: z.string().optional(),
  extendedWarrantyNotes: z.string().trim().max(1000).optional(),
  warrantyTransferable: z.boolean().optional(),
  transferredToName: z.string().trim().max(100).optional(),
  transferredToEmail: z.string().trim().email().or(z.literal('')).optional(),
  transferredAt: z.string().optional(),
  lifecycleStatus: z.enum(LIFECYCLE_STATUSES).optional(),
  resalePrice: z.coerce.number().min(0).optional(),
  resaleDate: z.string().optional(),
  resaleBuyerName: z.string().trim().max(100).optional(),
  disposalDate: z.string().optional(),
  disposalMethod: z.string().trim().max(120).optional(),
  disposalNotes: z.string().trim().max(1000).optional(),
  familyMemberId: z.string().trim().optional().nullable(),
  sharedWithFamily: z.boolean().optional(),
  clientMutationId: z.string().trim().max(100).optional(),
  allowDuplicate: z.boolean().optional(),
  version: z.coerce.number().int().optional(),
  productImageUrl: z.string().trim().optional(),
  productImageDocumentId: z.string().trim().optional(),
  invoiceDocumentId: z.string().trim().optional(),
  additionalNotes: z.string().trim().max(2000).optional(),
});

export const updateProductSchema = createProductSchema.partial();

const DIRECT_UPDATE_FIELDS = [
  'productName',
  'brand',
  'modelNumber',
  'serialNumber',
  'category',
  'purchasePrice',
  'currency',
  'sellerName',
  'invoiceNumber',
  'additionalNotes',
  'productImageUrl',
  'extendedWarrantyProvider',
  'extendedWarrantyCost',
  'extendedWarrantyNotes',
  'warrantyTransferable',
  'transferredToName',
  'lifecycleStatus',
  'resalePrice',
  'resaleBuyerName',
  'disposalMethod',
  'disposalNotes',
] as const;

export function maskSerialNumber(serial?: string): string {
  const trimmed = serial?.trim();
  if (!trimmed) return '';
  return trimmed.length <= 4 ? '••••' : `${'•'.repeat(trimmed.length - 4)}${trimmed.slice(-4)}`;
}

export function serializeProduct(
  product: IProduct,
  options?: { hasLinkedPurchaseInvoiceDoc?: boolean }
) {
  const warrantyMetrics = computeWarrantyMetrics(
    product.warrantyStartDate,
    product.warrantyEndDate,
    new Date(),
    product.extendedWarrantyStartDate,
    product.extendedWarrantyEndDate
  );

  return {
    id: product._id.toString(),
    userId: product.userId.toString(),
    productName: product.productName,
    brand: product.brand,
    modelNumber: product.modelNumber || '',
    serialNumber: product.serialNumber || '',
    category: product.category,
    purchaseDate: product.purchaseDate,
    purchasePrice: product.purchasePrice,
    currency: product.currency,
    sellerName: product.sellerName || '',
    invoiceNumber: product.invoiceNumber || '',
    warrantyDurationMonths: product.warrantyDurationMonths,
    warrantyStartDate: product.warrantyStartDate,
    warrantyEndDate: product.warrantyEndDate,
    extendedWarrantyProvider: product.extendedWarrantyProvider || '',
    extendedWarrantyMonths: product.extendedWarrantyMonths,
    extendedWarrantyCost: product.extendedWarrantyCost,
    extendedWarrantyStartDate: product.extendedWarrantyStartDate,
    extendedWarrantyEndDate: product.extendedWarrantyEndDate,
    extendedWarrantyNotes: product.extendedWarrantyNotes || '',
    warrantyTransferable: Boolean(product.warrantyTransferable),
    transferredToName: product.transferredToName || '',
    transferredToEmail: product.transferredToEmail || '',
    transferredAt: product.transferredAt,
    lifecycleStatus: product.lifecycleStatus || 'Active',
    resalePrice: product.resalePrice,
    resaleDate: product.resaleDate,
    resaleBuyerName: product.resaleBuyerName || '',
    disposalDate: product.disposalDate,
    disposalMethod: product.disposalMethod || '',
    disposalNotes: product.disposalNotes || '',
    familyMemberId: product.familyMemberId?.toString(),
    sharedWithFamily: Boolean(product.sharedWithFamily),
    qrToken: product.qrToken || '',
    qrGeneratedAt: product.qrGeneratedAt,
    version: product.version || 1,
    productImageUrl: product.productImageUrl || '',
    productImageDocumentId: product.productImageDocumentId?.toString(),
    invoiceDocumentId: product.invoiceDocumentId?.toString(),
    additionalNotes: product.additionalNotes || '',
    warrantyMetrics,
    claimReadiness: evaluateClaimReadiness(
      product,
      warrantyMetrics,
      Boolean(options?.hasLinkedPurchaseInvoiceDoc)
    ),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

async function verifyOwnedDocument(docId: string | undefined, userId: string) {
  if (!docId) return null;
  const doc = await DocumentModel.findOne({ _id: docId, userId });
  if (!doc) {
    throw new AppError('Referenced document does not exist or access is denied.', 404, 'DOCUMENT_NOT_FOUND');
  }
  return doc;
}

export async function createProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const body = req.body as z.infer<typeof createProductSchema>;
    const userId = req.userId!;

    if (body.clientMutationId) {
      const duplicate = await Product.findOne({ userId, clientMutationId: body.clientMutationId });
      if (duplicate) {
        res.status(200).json({
          success: true,
          data: serializeProduct(duplicate, { hasLinkedPurchaseInvoiceDoc: Boolean(duplicate.invoiceDocumentId) }),
          deduplicated: true,
        });
        return;
      }
    }

    if (!body.allowDuplicate) {
      const escapedSerial = body.serialNumber?.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupConditions: Record<string, unknown>[] = [];
      if (escapedSerial) {
        dupConditions.push({ serialNumber: new RegExp(`^${escapedSerial}$`, 'i') });
      }
      if (body.invoiceNumber?.trim()) {
        dupConditions.push({
          invoiceNumber: body.invoiceNumber.trim(),
          brand: body.brand.trim(),
          productName: body.productName.trim(),
        });
      }
      if (dupConditions.length > 0) {
        const existingDup = await Product.findOne({ userId, $or: dupConditions }).select('_id productName serialNumber invoiceNumber');
        if (existingDup) {
          throw new AppError(
            `Possible duplicate product "${existingDup.productName}" already exists with matching serial or invoice number.`,
            409,
            'DUPLICATE_PRODUCT',
            { existingProductId: existingDup._id.toString() }
          );
        }
      }
    }

    const dates = calculateWarrantyDates({
      purchaseDate: body.purchaseDate,
      warrantyDurationMonths: body.warrantyDurationMonths,
      warrantyStartDate: body.warrantyStartDate,
      warrantyEndDate: body.warrantyEndDate,
    });
    const ext = calculateExtendedWarrantyDates({
      standardEndDate: dates.warrantyEndDate,
      extendedWarrantyMonths: body.extendedWarrantyMonths,
      extendedWarrantyStartDate: body.extendedWarrantyStartDate,
      extendedWarrantyEndDate: body.extendedWarrantyEndDate,
    });

    if (body.familyMemberId && !(await FamilyMember.exists({ _id: body.familyMemberId, userId }))) {
      throw new AppError('Referenced family member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    const [invoiceDoc, imageDoc] = await Promise.all([
      verifyOwnedDocument(body.invoiceDocumentId, userId),
      verifyOwnedDocument(body.productImageDocumentId, userId),
    ]);

    const product = await Product.create({
      ...body,
      userId,
      purchaseDate: dates.purchaseDate,
      warrantyStartDate: dates.warrantyStartDate,
      warrantyEndDate: dates.warrantyEndDate,
      extendedWarrantyMonths: ext.extendedWarrantyMonths,
      extendedWarrantyStartDate: ext.extendedWarrantyStartDate,
      extendedWarrantyEndDate: ext.extendedWarrantyEndDate,
      familyMemberId: body.familyMemberId || undefined,
      sharedWithFamily: Boolean(body.sharedWithFamily && body.familyMemberId),
      productImageUrl: body.productImageUrl || imageDoc?.url,
      productImageDocumentId: imageDoc?._id,
      invoiceDocumentId: invoiceDoc?._id,
    });

    const docIds = [invoiceDoc?._id, imageDoc?._id].filter(Boolean);
    if (docIds.length) {
      await DocumentModel.updateMany({ _id: { $in: docIds }, userId }, { $set: { productId: product._id } });
    }

    await recordProductEvent({
      userId,
      productId: product._id,
      eventType: 'PURCHASED',
      title: `${product.brand} ${product.productName} Registered`,
      description: product.sellerName ? `Purchased from ${product.sellerName}` : 'Added to WarrantyWise',
      amount: product.purchasePrice,
      eventDate: product.purchaseDate,
    });

    res.status(201).json({
      success: true,
      data: serializeProduct(product, { hasLinkedPurchaseInvoiceDoc: Boolean(invoiceDoc) }),
    });
  } catch (err) {
    next(err);
  }
}

export async function getProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const { search, category, status, familyMemberId, includeShared, sort = 'purchaseDate_desc' } =
      req.query as Record<string, string>;

    const ownershipClauses: Record<string, unknown>[] = [{ userId }];
    if (includeShared === 'true') {
      const sharedLinks = await FamilyMember.find({
        linkedUserId: userId,
        'permissions.canViewWarranties': true,
      }).select('_id userId');
      for (const link of sharedLinks) {
        ownershipClauses.push({ userId: link.userId, familyMemberId: link._id, sharedWithFamily: true });
      }
    }

    const filter: Record<string, unknown> =
      ownershipClauses.length > 1 ? { $or: ownershipClauses } : { userId };
    if (category && category !== 'All') filter.category = category;
    if (familyMemberId && familyMemberId !== 'All') filter.familyMemberId = familyMemberId;
    if (search?.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { productName: regex },
        { brand: regex },
        { modelNumber: regex },
        { serialNumber: regex },
        { sellerName: regex },
        { invoiceNumber: regex },
      ];
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      purchaseDate_desc: { purchaseDate: -1, createdAt: -1 },
      purchaseDate_asc: { purchaseDate: 1, createdAt: 1 },
      expiry_asc: { warrantyEndDate: 1 },
      recent: { createdAt: -1 },
    };

    const products = await Product.find(filter).sort(sortMap[sort] || sortMap.purchaseDate_desc);
    const invoiceDocs = await DocumentModel.find({
      userId,
      productId: { $in: products.map((p) => p._id) },
      type: 'Purchase Invoice',
    }).select('productId');
    const invoiceSet = new Set(invoiceDocs.map((d) => d.productId?.toString()));

    let data = products.map((p) =>
      serializeProduct(p, { hasLinkedPurchaseInvoiceDoc: invoiceSet.has(p._id.toString()) })
    );
    if (status && status !== 'All') {
      data = data.filter((p) => p.warrantyMetrics.warrantyStatus === status);
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getProductById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const access = await resolveProductAccess(req.params.id, req.userId!);
    const product = access.product;

    if (!product.qrToken) {
      product.qrToken = `WW-${crypto.randomBytes(12).toString('hex')}`;
      product.qrGeneratedAt = new Date();
      await product.save();
    }

    const [repairs, documents, amcs, maintenances, claims] = await Promise.all([
      Repair.find({ productId: product._id }).sort({ repairDate: -1, createdAt: -1 }),
      access.canViewDocuments
        ? DocumentModel.find({ productId: product._id }).sort({ createdAt: -1 })
        : Promise.resolve([]),
      AMC.find({ productId: product._id }).sort({ endDate: 1 }),
      Maintenance.find({ productId: product._id }).sort({ nextServiceDate: 1 }),
      WarrantyClaim.find({ productId: product._id }).sort({ updatedAt: -1 }),
    ]);
    const lifecycle = await buildProductLifecycleTimeline(product, {
      repairs,
      maintenances,
      amcs,
      claims,
    });

    const hasPurchaseInvoice =
      Boolean(product.invoiceDocumentId) || documents.some((d) => d.type === 'Purchase Invoice');

    res.json({
      success: true,
      data: {
        ...serializeProduct(product, { hasLinkedPurchaseInvoiceDoc: hasPurchaseInvoice }),
        isOwner: access.isOwner,
        canViewDocuments: access.canViewDocuments,
        repairs,
        documents,
        amcs,
        maintenances,
        claims,
        lifecycle,
        healthScore: computeProductHealthScore({ product, repairs, maintenances, claims }),
        costAnalysis: analyzeProductOwnershipCost({ product, repairs, maintenances, amcs }),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const body = req.body as z.infer<typeof updateProductSchema>;
    const existing = await Product.findOne({ _id: req.params.id, userId });
    if (!existing) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

    if (body.version !== undefined && body.version < existing.version) {
      throw new AppError('Sync conflict: product updated more recently on server.', 409, 'SYNC_CONFLICT', {
        serverProduct: serializeProduct(existing),
      });
    }

    const [invoiceDoc, imageDoc] = await Promise.all([
      verifyOwnedDocument(body.invoiceDocumentId, userId),
      verifyOwnedDocument(body.productImageDocumentId, userId),
    ]);

    if (
      body.purchaseDate !== undefined ||
      body.warrantyDurationMonths !== undefined ||
      body.warrantyStartDate !== undefined ||
      body.warrantyEndDate !== undefined
    ) {
      const dates = calculateWarrantyDates({
        purchaseDate: body.purchaseDate ?? existing.purchaseDate,
        warrantyDurationMonths: body.warrantyDurationMonths ?? existing.warrantyDurationMonths,
        warrantyStartDate:
          body.warrantyStartDate ?? (body.purchaseDate ? undefined : existing.warrantyStartDate),
        warrantyEndDate: body.warrantyEndDate,
      });
      Object.assign(existing, dates);
    }

    if (
      body.extendedWarrantyMonths !== undefined ||
      body.extendedWarrantyStartDate !== undefined ||
      body.extendedWarrantyEndDate !== undefined
    ) {
      if (body.extendedWarrantyMonths === 0 && !body.extendedWarrantyEndDate) {
        existing.extendedWarrantyMonths = undefined;
        existing.extendedWarrantyStartDate = undefined;
        existing.extendedWarrantyEndDate = undefined;
      } else {
        const ext = calculateExtendedWarrantyDates({
          standardEndDate: existing.warrantyEndDate,
          extendedWarrantyMonths: body.extendedWarrantyMonths ?? existing.extendedWarrantyMonths,
          extendedWarrantyStartDate:
            body.extendedWarrantyStartDate ?? existing.extendedWarrantyStartDate,
          extendedWarrantyEndDate: body.extendedWarrantyEndDate,
        });
        Object.assign(existing, ext);
      }
    }

    for (const key of DIRECT_UPDATE_FIELDS) {
      if (body[key] !== undefined) {
        (existing as unknown as Record<string, unknown>)[key] = body[key];
      }
    }

    const prevLifecycle = existing.lifecycleStatus;
    if (body.transferredToEmail !== undefined) {
      existing.transferredToEmail = body.transferredToEmail || undefined;
    }
    if (body.transferredAt !== undefined) {
      existing.transferredAt = body.transferredAt ? toUtcDateOnly(body.transferredAt) : undefined;
    }
    if (body.resaleDate !== undefined) {
      existing.resaleDate = body.resaleDate ? toUtcDateOnly(body.resaleDate) : undefined;
    }
    if (body.disposalDate !== undefined) {
      existing.disposalDate = body.disposalDate ? toUtcDateOnly(body.disposalDate) : undefined;
    }

    if (body.familyMemberId !== undefined) {
      if (body.familyMemberId) {
        const member = await FamilyMember.findOne({ _id: body.familyMemberId, userId });
        if (!member) throw new AppError('Family member not found.', 404, 'MEMBER_NOT_FOUND');
        existing.familyMemberId = member._id;
      } else {
        existing.familyMemberId = undefined;
        existing.sharedWithFamily = false;
      }
    }
    if (body.sharedWithFamily !== undefined) {
      existing.sharedWithFamily = Boolean(body.sharedWithFamily && existing.familyMemberId);
    }

    if (imageDoc) {
      existing.productImageDocumentId = imageDoc._id;
      existing.productImageUrl = imageDoc.url;
      imageDoc.productId = existing._id;
      await imageDoc.save();
    }
    if (invoiceDoc) {
      existing.invoiceDocumentId = invoiceDoc._id;
      invoiceDoc.productId = existing._id;
      await invoiceDoc.save();
    }

    existing.version = (existing.version || 1) + 1;
    await existing.save();

    if (body.lifecycleStatus && body.lifecycleStatus !== prevLifecycle) {
      if (body.lifecycleStatus === 'Resold') {
        await recordProductEvent({
          userId,
          productId: existing._id,
          eventType: 'RESOLD',
          title: 'Product Marked as Resold',
          description: existing.resaleBuyerName ? `Buyer: ${existing.resaleBuyerName}` : undefined,
          amount: existing.resalePrice,
          eventDate: existing.resaleDate || new Date(),
        });
      } else if (body.lifecycleStatus === 'Disposed') {
        await recordProductEvent({
          userId,
          productId: existing._id,
          eventType: 'DISPOSED',
          title: 'Product Disposed',
          description: existing.disposalMethod,
          eventDate: existing.disposalDate || new Date(),
        });
      }
    }

    const hasPurchaseInvoice = Boolean(
      existing.invoiceDocumentId ||
        (await DocumentModel.exists({ userId, productId: existing._id, type: 'Purchase Invoice' }))
    );

    res.json({
      success: true,
      data: serializeProduct(existing, { hasLinkedPurchaseInvoiceDoc: hasPurchaseInvoice }),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const product = await Product.findOne({ _id: req.params.id, userId });
    if (!product) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

    const linkedDocs = await DocumentModel.find({ userId, productId: product._id });
    await Promise.all(
      linkedDocs.map((doc) => deleteFileFromStorage(doc.storageProvider, doc.publicId, doc.resourceType))
    );

    await Promise.all([
      Repair.deleteMany({ userId, productId: product._id }),
      AMC.deleteMany({ userId, productId: product._id }),
      Maintenance.deleteMany({ userId, productId: product._id }),
      WarrantyClaim.deleteMany({ userId, productId: product._id }),
      ProductEvent.deleteMany({ userId, productId: product._id }),
      DocumentModel.deleteMany({ userId, productId: product._id }),
      Product.deleteOne({ _id: product._id, userId }),
    ]);

    res.json({ success: true, data: { message: 'Product and associated records deleted.' } });
  } catch (err) {
    next(err);
  }
}

export async function getProductLifecycle(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const access = await resolveProductAccess(req.params.id, req.userId!);
    res.json({ success: true, data: await buildProductLifecycleTimeline(access.product) });
  } catch (err) {
    next(err);
  }
}

export async function getProductCostAnalysis(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const access = await resolveProductAccess(req.params.id, req.userId!);
    const product = access.product;
    const [repairs, maintenances, amcs] = await Promise.all([
      Repair.find({ productId: product._id }),
      Maintenance.find({ productId: product._id }),
      AMC.find({ productId: product._id }),
    ]);
    res.json({
      success: true,
      data: analyzeProductOwnershipCost({ product, repairs, maintenances, amcs }),
    });
  } catch (err) {
    next(err);
  }
}

export async function getProductHealthScore(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const access = await resolveProductAccess(req.params.id, req.userId!);
    const product = access.product;
    const [repairs, maintenances, claims] = await Promise.all([
      Repair.find({ productId: product._id }),
      Maintenance.find({ productId: product._id }),
      WarrantyClaim.find({ productId: product._id }),
    ]);
    res.json({
      success: true,
      data: computeProductHealthScore({ product, repairs, maintenances, claims }),
    });
  } catch (err) {
    next(err);
  }
}

export async function getResaleSummary(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const access = await resolveProductAccess(req.params.id, req.userId!);
    const product = access.product;
    const [repairs, maintenances, documents] = await Promise.all([
      Repair.find({ productId: product._id }).sort({ repairDate: -1 }),
      Maintenance.find({ productId: product._id }),
      access.canViewDocuments
        ? DocumentModel.find({ productId: product._id }).select('title type fileName createdAt')
        : Promise.resolve([]),
    ]);

    const warrantyMetrics = computeWarrantyMetrics(
      product.warrantyStartDate,
      product.warrantyEndDate,
      new Date(),
      product.extendedWarrantyStartDate,
      product.extendedWarrantyEndDate
    );
    const productAgeDays = Math.max(0, diffCalendarDays(product.purchaseDate, new Date()));

    res.json({
      success: true,
      data: {
        product: {
          id: product._id.toString(),
          productName: product.productName,
          brand: product.brand,
          modelNumber: product.modelNumber || '',
          serialNumber: maskSerialNumber(product.serialNumber),
          category: product.category,
          purchaseDate: product.purchaseDate,
          purchasePrice: product.purchasePrice,
          currency: product.currency,
          sellerName: product.sellerName || '',
          warrantyTransferable: Boolean(product.warrantyTransferable),
          lifecycleStatus: product.lifecycleStatus,
        },
        productAgeDays,
        productAgeMonths: Math.floor(productAgeDays / 30.44),
        warrantyMetrics,
        repairs,
        maintenances,
        attachedInvoices: documents,
        disclaimer:
          'This resale report summarizes owner-recorded product, warranty, maintenance, and repair history. WarrantyWise does not certify physical or technical condition.',
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function regenerateQrToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const product = await Product.findOne({ _id: req.params.id, userId: req.userId! });
    if (!product) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');

    product.qrToken = `WW-${crypto.randomBytes(12).toString('hex')}`;
    product.qrGeneratedAt = new Date();
    await product.save();

    res.json({ success: true, data: { qrToken: product.qrToken, qrGeneratedAt: product.qrGeneratedAt } });
  } catch (err) {
    next(err);
  }
}

export async function lookupProductByQrToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const product = await Product.findOne({ qrToken: req.params.qrToken });
    if (!product) throw new AppError('QR Product Identity not found.', 404, 'QR_NOT_FOUND');

    await resolveProductAccess(product._id.toString(), req.userId!);
    const repairs = await Repair.find({ productId: product._id })
      .select('repairDate problemDescription repairCenter repairStatus')
      .sort({ repairDate: -1 });
    const metrics = computeWarrantyMetrics(
      product.warrantyStartDate,
      product.warrantyEndDate,
      new Date(),
      product.extendedWarrantyStartDate,
      product.extendedWarrantyEndDate
    );

    res.json({
      success: true,
      data: {
        id: product._id.toString(),
        productName: product.productName,
        brand: product.brand,
        modelNumber: product.modelNumber || '—',
        maskedSerialNumber: maskSerialNumber(product.serialNumber) || 'Not recorded',
        category: product.category,
        purchaseDate: product.purchaseDate,
        warrantyStatus: metrics.warrantyStatus,
        remainingDays: metrics.remainingDays,
        warrantyEndDate: product.extendedWarrantyEndDate || product.warrantyEndDate,
        repairs,
      },
    });
  } catch (err) {
    next(err);
  }
}
