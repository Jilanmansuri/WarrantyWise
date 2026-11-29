import { Types } from 'mongoose';
import { AMC, IAMC } from '../models/AMC';
import { IMaintenance, Maintenance } from '../models/Maintenance';
import { IProduct, ProductCategory } from '../models/Product';
import { ProductEvent, ProductEventType } from '../models/ProductEvent';
import { IRepair, Repair } from '../models/Repair';
import { IWarrantyClaim, WarrantyClaim } from '../models/WarrantyClaim';
import { diffCalendarDays } from '../utils';
import { WarrantyMetrics } from './warrantyService';

export const CLAIM_READINESS_DISCLAIMER =
  'This readiness score evaluates completeness of your stored warranty records and does not guarantee manufacturer or seller claim approval.';

export const HEALTH_SCORE_DISCLAIMER =
  'This Product Health Score is an informational estimate derived from your recorded age, repair, and maintenance history—it is not a professional technical inspection.';

export function evaluateClaimReadiness(
  product: Pick<
    IProduct,
    | 'productName'
    | 'brand'
    | 'modelNumber'
    | 'serialNumber'
    | 'purchaseDate'
    | 'purchasePrice'
    | 'sellerName'
    | 'invoiceDocumentId'
  >,
  metrics: WarrantyMetrics,
  hasLinkedPurchaseInvoiceDoc: boolean
) {
  const hasInvoice = Boolean(product.invoiceDocumentId) || hasLinkedPurchaseInvoiceDoc;
  const hasSerial = Boolean(product.serialNumber?.trim());
  const hasPurchaseDate = Boolean(product.purchaseDate);
  const isActive = metrics.warrantyStatus === 'Active';
  const isExpiringSoon = metrics.warrantyStatus === 'Expiring Soon';

  const hasModel = Boolean(product.modelNumber?.trim());
  const hasSeller = Boolean(product.sellerName?.trim());
  const hasPrice = typeof product.purchasePrice === 'number' && product.purchasePrice > 0;
  const detailsCount =
    (product.productName?.trim() ? 1 : 0) +
    (product.brand?.trim() ? 1 : 0) +
    (hasModel ? 1 : 0) +
    (hasSeller ? 1 : 0) +
    (hasPrice ? 1 : 0);

  const checklist = [
    {
      key: 'purchase_invoice',
      label: 'Purchase invoice uploaded',
      passed: hasInvoice,
      weight: 25,
      earned: hasInvoice ? 25 : 0,
      recommendation: hasInvoice
        ? undefined
        : 'Upload your original purchase invoice to the Document Vault and link it to this product.',
    },
    {
      key: 'serial_number',
      label: 'Serial number recorded',
      passed: hasSerial,
      weight: 20,
      earned: hasSerial ? 20 : 0,
      recommendation: hasSerial ? undefined : 'Add the device serial number from the box or label.',
    },
    {
      key: 'purchase_date',
      label: 'Purchase date verified',
      passed: hasPurchaseDate,
      weight: 15,
      earned: hasPurchaseDate ? 15 : 0,
      recommendation: hasPurchaseDate ? undefined : 'Record the purchase date shown on your receipt.',
    },
    {
      key: 'warranty_active',
      label: 'Warranty currently active',
      passed: isActive || isExpiringSoon,
      weight: 25,
      earned: isActive ? 25 : isExpiringSoon ? 18 : 0,
      recommendation:
        metrics.warrantyStatus === 'Expired'
          ? 'This warranty has expired. Check if you have an extended protection plan.'
          : isExpiringSoon
            ? `Warranty expires in ${metrics.remainingDays} day(s). Initiate any pending claim promptly.`
            : undefined,
    },
    {
      key: 'product_details',
      label: 'Product details complete (model, seller, price)',
      passed: detailsCount === 5,
      weight: 15,
      earned: Math.round((detailsCount / 5) * 15),
      recommendation:
        detailsCount === 5
          ? undefined
          : `Complete missing details: ${[
              !hasModel && 'model number',
              !hasSeller && 'seller name',
              !hasPrice && 'purchase price',
            ]
              .filter(Boolean)
              .join(', ')}.`,
    },
  ];

  const score = Math.min(100, checklist.reduce((s, i) => s + i.earned, 0));
  return {
    score,
    level: (score >= 80 ? 'Ready' : score >= 50 ? 'Needs Attention' : 'Incomplete') as
      | 'Ready'
      | 'Needs Attention'
      | 'Incomplete',
    checklist,
    missingItems: checklist.filter((i) => !i.passed).map((i) => i.label),
    recommendations: checklist.map((i) => i.recommendation).filter((r): r is string => Boolean(r)),
    disclaimer: CLAIM_READINESS_DISCLAIMER,
  };
}

const LIFESPAN_YEARS: Record<ProductCategory, number> = {
  Smartphones: 4,
  'Laptops & Computers': 5,
  'Tablets & Wearables': 4,
  'TVs & Audio': 7,
  'Home Appliances': 8,
  'Kitchen Appliances': 7,
  'Gaming & Cameras': 6,
  Other: 5,
};

export function computeProductHealthScore(params: {
  product: Pick<IProduct, 'purchaseDate' | 'category'>;
  repairs: Pick<IRepair, 'repairStatus' | 'repairDate'>[];
  maintenances: Pick<IMaintenance, 'status' | 'nextServiceDate' | 'history' | 'frequencyMonths'>[];
  claims: Pick<IWarrantyClaim, 'status'>[];
  referenceDate?: Date;
}) {
  const now = params.referenceDate || new Date();
  const ageYears = Math.max(0, diffCalendarDays(params.product.purchaseDate, now)) / 365.25;
  const expectedYears = (params.product.category && LIFESPAN_YEARS[params.product.category]) || 5;
  const ageScore = Math.max(5, Math.round(25 * (1 - Math.min(1.2, ageYears / expectedYears) * 0.65)));

  const totalRepairs = params.repairs.length;
  const openRepairs = params.repairs.filter(
    (r) => r.repairStatus === 'Pending' || r.repairStatus === 'In Progress'
  ).length;
  const repairScore = Math.max(0, 30 - (totalRepairs * 6 + openRepairs * 7));

  const completedVisits = params.maintenances.reduce((s, m) => s + (m.history?.length || 0), 0);
  const overdue = params.maintenances.filter(
    (m) => m.status === 'Scheduled' && diffCalendarDays(now, m.nextServiceDate) < 0
  ).length;
  const maintenanceScore = params.maintenances.length
    ? Math.max(0, Math.min(30, 18 + completedVisits * 4 - overdue * 9))
    : 20;

  const openClaims = params.claims.filter(
    (c) => !['Resolved', 'Approved', 'Not Started'].includes(c.status)
  ).length;
  const issueScore = Math.max(0, 15 - openClaims * 5);
  const score = Math.min(100, Math.max(0, ageScore + repairScore + maintenanceScore + issueScore));

  const suggestions: string[] = [];
  if (overdue > 0) suggestions.push(`Complete ${overdue} overdue maintenance task(s).`);
  if (!params.maintenances.length) suggestions.push('Schedule periodic preventive maintenance reminders.');
  if (openRepairs > 0) suggestions.push('Follow up on open repair records.');
  if (totalRepairs >= 3) suggestions.push('Review the Cost Analyzer before further out-of-warranty repairs.');
  if (!suggestions.length) suggestions.push('Keep logging routine servicing and invoices.');

  return {
    score,
    grade: (score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Needs Attention') as
      | 'Excellent'
      | 'Good'
      | 'Fair'
      | 'Needs Attention',
    breakdown: [
      { key: 'age', label: 'Product Age', score: ageScore, maxScore: 25, summary: `${ageYears.toFixed(1)} yrs old (${expectedYears} yr benchmark)` },
      { key: 'repairs', label: 'Repair Frequency', score: repairScore, maxScore: 30, summary: `${totalRepairs} repair(s), ${openRepairs} open` },
      { key: 'maintenance', label: 'Maintenance Regularity', score: maintenanceScore, maxScore: 30, summary: `${completedVisits} completed, ${overdue} overdue` },
      { key: 'issues', label: 'Recorded Issues & Claims', score: issueScore, maxScore: 15, summary: `${openClaims} active claim(s)` },
    ],
    suggestions,
    disclaimer: HEALTH_SCORE_DISCLAIMER,
  };
}

export const RESALE_ESTIMATE_DISCLAIMER =
  'Estimated resale range is calculated solely from category age and logged repair history and is not a guaranteed market valuation.';

export function analyzeProductOwnershipCost(params: {
  product: Pick<
    IProduct,
    'purchaseDate' | 'purchasePrice' | 'currency' | 'extendedWarrantyCost' | 'resalePrice'
  > &
    Partial<Pick<IProduct, 'category' | 'lifecycleStatus'>>;
  repairs: Pick<IRepair, 'repairCost'>[];
  maintenances: Pick<IMaintenance, 'history'>[];
  amcs: Pick<IAMC, 'cost'>[];
  referenceDate?: Date;
}) {
  const now = params.referenceDate || new Date();
  const originalPurchasePrice = Number(params.product.purchasePrice || 0);
  const extendedWarrantyCost = Number(params.product.extendedWarrantyCost || 0);
  const totalAmcCost = params.amcs.reduce((s, a) => s + Number(a.cost || 0), 0);
  const totalMaintenanceExpenses = params.maintenances.reduce(
    (s, m) => s + (m.history || []).reduce((hs, e) => hs + Number(e.cost || 0), 0),
    0
  );
  const totalRepairExpenses = params.repairs.reduce((s, r) => s + Number(r.repairCost || 0), 0);
  const totalOwnershipCost = Number(
    (originalPurchasePrice + extendedWarrantyCost + totalAmcCost + totalMaintenanceExpenses + totalRepairExpenses).toFixed(2)
  );
  const productAgeDays = Math.max(1, diffCalendarDays(params.product.purchaseDate, now));
  const productAgeYears = Number((productAgeDays / 365.25).toFixed(2));
  const averageYearlyOwnershipCost = Number((totalOwnershipCost / Math.max(1, productAgeYears)).toFixed(2));
  const resaleRecoveryAmount = Number(params.product.resalePrice || 0);

  const expectedYears = (params.product.category && LIFESPAN_YEARS[params.product.category]) || 5;
  const ageFactor = Math.max(0.15, 1 - (productAgeYears / expectedYears) * 0.72);
  const repairPenalty = Math.max(0.7, 1 - params.repairs.length * 0.05);
  const estimatedResaleValue =
    params.product.lifecycleStatus === 'Disposed' || originalPurchasePrice <= 0
      ? 0
      : Number((originalPurchasePrice * ageFactor * repairPenalty).toFixed(2));

  const denom = totalOwnershipCost > 0 ? totalOwnershipCost : 1;

  const raw = [
    { key: 'purchase', label: 'Original Purchase', amount: originalPurchasePrice, color: '#0F295C' },
    { key: 'extended_warranty', label: 'Extended Warranty', amount: extendedWarrantyCost, color: '#1E40AF' },
    { key: 'amc', label: 'AMC Contracts', amount: totalAmcCost, color: '#0D9488' },
    { key: 'maintenance', label: 'Maintenance', amount: totalMaintenanceExpenses, color: '#D97706' },
    { key: 'repairs', label: 'Repairs', amount: totalRepairExpenses, color: '#DC2626' },
  ];

  return {
    currency: params.product.currency || 'USD',
    originalPurchasePrice,
    extendedWarrantyCost,
    totalAmcCost,
    totalMaintenanceExpenses,
    totalRepairExpenses,
    totalOwnershipCost,
    productAgeDays,
    productAgeYears,
    averageYearlyOwnershipCost,
    resaleRecoveryAmount,
    estimatedResaleValue,
    resaleEstimateDisclaimer: RESALE_ESTIMATE_DISCLAIMER,
    netOwnershipCost: Math.max(0, Number((totalOwnershipCost - resaleRecoveryAmount).toFixed(2))),
    breakdown: raw.map((item) => ({ ...item, percent: Math.round((item.amount / denom) * 100) })),
  };
}

export async function recordProductEvent(params: {
  userId: string | Types.ObjectId;
  productId: string | Types.ObjectId;
  eventType: ProductEventType;
  title: string;
  description?: string;
  amount?: number;
  eventDate?: Date;
}) {
  return ProductEvent.create({ ...params, eventDate: params.eventDate || new Date() });
}

export async function buildProductLifecycleTimeline(
  product: IProduct,
  preloaded?: {
    repairs?: IRepair[];
    maintenances?: IMaintenance[];
    amcs?: IAMC[];
    claims?: IWarrantyClaim[];
  }
) {
  const [events, repairs, maintenances, amcs, claims] = await Promise.all([
    ProductEvent.find({ productId: product._id }).sort({ eventDate: -1 }),
    preloaded?.repairs ? Promise.resolve(preloaded.repairs) : Repair.find({ productId: product._id }).sort({ repairDate: -1 }),
    preloaded?.maintenances ? Promise.resolve(preloaded.maintenances) : Maintenance.find({ productId: product._id }),
    preloaded?.amcs ? Promise.resolve(preloaded.amcs) : AMC.find({ productId: product._id }).sort({ startDate: -1 }),
    preloaded?.claims ? Promise.resolve(preloaded.claims) : WarrantyClaim.find({ productId: product._id }).sort({ updatedAt: -1 }),
  ]);

  const items = [
    {
      id: `purchase-${product._id}`,
      eventType: 'PURCHASED',
      title: 'Product Purchased',
      description: product.sellerName
        ? `Purchased from ${product.sellerName}${product.invoiceNumber ? ` (Inv #${product.invoiceNumber})` : ''}`
        : 'Initial purchase recorded',
      date: product.purchaseDate,
      amount: product.purchasePrice,
      badge: 'Purchase',
    },
    {
      id: `warranty-${product._id}`,
      eventType: 'WARRANTY_STARTED',
      title: 'Standard Warranty Started',
      description: `${product.warrantyDurationMonths} month(s) coverage`,
      date: product.warrantyStartDate,
      badge: 'Warranty',
    },
  ];

  if (product.extendedWarrantyEndDate) {
    items.push({
      id: `ext-${product._id}`,
      eventType: 'EXTENDED_WARRANTY_ADDED',
      title: 'Extended Warranty Coverage',
      description: `${product.extendedWarrantyProvider || 'Extended Plan'} (${product.extendedWarrantyMonths || 0} mo)`,
      date: product.extendedWarrantyStartDate || product.warrantyEndDate,
      amount: product.extendedWarrantyCost,
      badge: 'Extended',
    });
  }
  for (const r of repairs) {
    items.push({
      id: `repair-${r._id}`,
      eventType: 'REPAIR_LOGGED',
      title: `Repair: ${r.problemDescription}`,
      description: `${r.repairCenter} • ${r.repairStatus}`,
      date: r.repairDate,
      amount: r.repairCost,
      badge: 'Repair',
    });
  }
  for (const m of maintenances) {
    for (const h of m.history || []) {
      items.push({
        id: `maint-${m._id}-${h._id || h.completedAt.getTime()}`,
        eventType: 'MAINTENANCE_LOGGED',
        title: `Maintenance: ${m.title}`,
        description: h.notes || h.serviceProvider || 'Routine maintenance completed',
        date: h.completedAt,
        amount: h.cost,
        badge: 'Maintenance',
      });
    }
  }
  for (const a of amcs) {
    items.push({
      id: `amc-${a._id}`,
      eventType: 'AMC_ADDED',
      title: `AMC: ${a.providerName}`,
      description: `${a.completedVisitsCount}/${a.scheduledVisitsCount} visits`,
      date: a.startDate,
      amount: a.cost,
      badge: 'AMC',
    });
  }
  for (const c of claims) {
    items.push({
      id: `claim-${c._id}`,
      eventType: 'CLAIM_UPDATED',
      title: `Claim (${c.status})`,
      description: `${c.manufacturerOrCenter}${c.claimReferenceNumber ? ` • #${c.claimReferenceNumber}` : ''}`,
      date: c.submittedAt || c.createdAt,
      amount: undefined,
      badge: 'Claim',
    });
  }
  if (product.transferredAt) {
    items.push({
      id: `xfer-${product._id}`,
      eventType: 'WARRANTY_TRANSFERRED',
      title: 'Warranty Transferred',
      description: `To ${product.transferredToName || product.transferredToEmail || 'new owner'}`,
      date: product.transferredAt,
      amount: undefined,
      badge: 'Transfer',
    });
  }
  if (product.lifecycleStatus === 'Resold' && product.resaleDate) {
    items.push({
      id: `resold-${product._id}`,
      eventType: 'RESOLD',
      title: 'Product Resold',
      description: product.resaleBuyerName ? `Sold to ${product.resaleBuyerName}` : 'Marked as resold',
      date: product.resaleDate,
      amount: product.resalePrice,
      badge: 'Resale',
    });
  }
  if (product.lifecycleStatus === 'Disposed' && product.disposalDate) {
    items.push({
      id: `disposed-${product._id}`,
      eventType: 'DISPOSED',
      title: 'Product Disposed',
      description: product.disposalMethod || 'Lifecycle ended',
      date: product.disposalDate,
      amount: undefined,
      badge: 'Disposed',
    });
  }

  for (const ev of events) {
    if (!['PURCHASED', 'REPAIR_LOGGED', 'MAINTENANCE_LOGGED', 'AMC_ADDED', 'CLAIM_UPDATED', 'WARRANTY_TRANSFERRED', 'RESOLD', 'DISPOSED'].includes(ev.eventType)) {
      items.push({
        id: `ev-${ev._id}`,
        eventType: ev.eventType,
        title: ev.title,
        description: ev.description || '',
        date: ev.eventDate,
        amount: ev.amount,
        badge: 'Event',
      });
    }
  }

  return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
