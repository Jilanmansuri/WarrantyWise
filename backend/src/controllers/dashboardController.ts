import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware';
import { AMC } from '../models/AMC';
import { DocumentModel } from '../models/Document';
import { Maintenance } from '../models/Maintenance';
import { Product } from '../models/Product';
import { ProductEvent } from '../models/ProductEvent';
import { Repair } from '../models/Repair';
import { WarrantyClaim } from '../models/WarrantyClaim';
import { diffCalendarDays, extractPopulatedRef } from '../utils';
import { computeAmcStatus } from './amcController';
import { serializeProduct } from './productController';

export async function getDashboardStats(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.userId!;

    const [products, allRepairs, totalDocuments, amcs, maintenances, claims, recentEvents] =
      await Promise.all([
        Product.find({ userId }).sort({ createdAt: -1 }),
        Repair.find({ userId })
          .populate('productId', 'productName brand modelNumber category')
          .sort({ repairDate: -1, updatedAt: -1 }),
        DocumentModel.countDocuments({ userId }),
        AMC.find({ userId }).populate('productId', 'productName brand'),
        Maintenance.find({ userId }).populate('productId', 'productName brand'),
        WarrantyClaim.find({ userId }),
        ProductEvent.find({ userId })
          .populate('productId', 'productName brand')
          .sort({ createdAt: -1 })
          .limit(8),
      ]);
    const recentRepairs = allRepairs.slice(0, 5);

    const invoiceDocs = await DocumentModel.find({
      userId,
      type: 'Purchase Invoice',
    }).select('productId');
    const invoiceProductSet = new Set(invoiceDocs.map((d) => d.productId?.toString()));

    const serialized = products.map((product) =>
      serializeProduct(product, {
        hasLinkedPurchaseInvoiceDoc: invoiceProductSet.has(product._id.toString()),
      })
    );

    let activeWarranties = 0;
    let expiringSoon = 0;
    let expiredWarranties = 0;

    for (const p of serialized) {
      if (p.warrantyMetrics.warrantyStatus === 'Active') activeWarranties += 1;
      else if (p.warrantyMetrics.warrantyStatus === 'Expiring Soon') expiringSoon += 1;
      else expiredWarranties += 1;
    }

    const activeAmcContracts = amcs.filter((a) => {
      const s = computeAmcStatus(a).status;
      return s === 'Active' || s === 'Expiring Soon';
    }).length;

    const pendingClaims = claims.filter(
      (c) => c.status !== 'Resolved' && c.status !== 'Approved' && c.status !== 'Rejected'
    ).length;

    const now = new Date();
    const upcomingMaintenanceList = maintenances
      .filter((m) => m.status === 'Scheduled')
      .map((m) => {
        const ref = extractPopulatedRef(m.productId);
        return {
          id: m._id.toString(),
          title: m.title,
          productId: ref.id,
          productName: ref.brand && ref.productName ? `${ref.brand} ${ref.productName}` : 'Product',
          nextServiceDate: m.nextServiceDate,
          daysUntilDue: diffCalendarDays(now, m.nextServiceDate),
        };
      })
      .filter((m) => m.daysUntilDue <= 30)
      .sort((a, b) => a.daysUntilDue - b.daysUntilDue);

    const totalRepairExpenses = Number(
      allRepairs.reduce((s, r) => s + Number(r.repairCost || 0), 0).toFixed(2)
    );
    const totalMaintenanceExpenses = Number(
      maintenances
        .reduce((s, m) => s + (m.history || []).reduce((hs, h) => hs + Number(h.cost || 0), 0), 0)
        .toFixed(2)
    );
    const totalAmcExpenses = Number(
      amcs.reduce((s, a) => s + Number(a.cost || 0), 0).toFixed(2)
    );
    const categoryTotals = new Map<string, { category: string; count: number; totalValue: number }>();
    for (const p of serialized) {
      const entry = categoryTotals.get(p.category) || { category: p.category, count: 0, totalValue: 0 };
      entry.count += 1;
      entry.totalValue = Number((entry.totalValue + Number(p.purchasePrice || 0)).toFixed(2));
      categoryTotals.set(p.category, entry);
    }
    const categoryDistribution = Array.from(categoryTotals.values()).sort((a, b) => b.count - a.count);

    const recentlyAddedProducts = serialized.slice(0, 5);
    const upcomingExpiries = serialized
      .filter((p) => p.warrantyMetrics.warrantyStatus !== 'Expired')
      .sort((a, b) => a.warrantyMetrics.daysUntilExpiry - b.warrantyMetrics.daysUntilExpiry)
      .slice(0, 5);

    const warrantyAlerts = serialized
      .filter((p) => p.warrantyMetrics.warrantyStatus === 'Expiring Soon')
      .map((p) => ({
        id: `wa-${p.id}`,
        productId: p.id,
        title: `${p.brand} ${p.productName}`,
        message: `Warranty expires in ${p.warrantyMetrics.remainingDays} day(s)`,
        severity: p.warrantyMetrics.remainingDays <= 7 ? 'high' : 'medium',
      }));

    const maintenanceAlerts = upcomingMaintenanceList
      .filter((m) => m.daysUntilDue <= 14)
      .map((m) => ({
        id: `ma-${m.id}`,
        productId: m.productId,
        title: `${m.title} (${m.productName})`,
        message:
          m.daysUntilDue < 0
            ? `Overdue by ${Math.abs(m.daysUntilDue)} day(s)`
            : m.daysUntilDue === 0
              ? 'Service due today'
              : `Service due in ${m.daysUntilDue} day(s)`,
        severity: m.daysUntilDue <= 0 ? 'high' : 'medium',
      }));

    const upcomingEvents = [
      ...upcomingExpiries.map((p) => ({
        id: `ev-w-${p.id}`,
        date: p.extendedWarrantyEndDate || p.warrantyEndDate,
        type: 'warranty_expiry',
        title: `${p.brand} ${p.productName} Warranty Expires`,
        productId: p.id,
      })),
      ...upcomingMaintenanceList.slice(0, 5).map((m) => ({
        id: `ev-m-${m.id}`,
        date: m.nextServiceDate,
        type: 'maintenance',
        title: `${m.title} (${m.productName})`,
        productId: m.productId,
      })),
      ...amcs
        .filter((a) => computeAmcStatus(a).status !== 'Cancelled' && diffCalendarDays(now, a.endDate) >= 0)
        .slice(0, 4)
        .map((a) => ({
          id: `ev-a-${a._id}`,
          date: a.endDate,
          type: 'amc_expiry',
          title: `AMC Renewal: ${a.providerName}`,
          productId: extractPopulatedRef(a.productId).id,
        })),
    ]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 6);

    res.json({
      success: true,
      data: {
        stats: {
          totalProducts: serialized.length,
          activeWarranties,
          expiringSoon,
          expiredWarranties,
          totalDocuments,
          totalRepairs: allRepairs.length,
          activeAmcContracts,
          pendingClaims,
          upcomingMaintenance: upcomingMaintenanceList.length,
          totalRepairExpenses,
          totalMaintenanceExpenses,
          totalAmcExpenses,
        },
        categoryDistribution,
        recentlyAddedProducts,
        upcomingExpiries,
        recentlyRepairedProducts: recentRepairs,
        upcomingEvents,
        recentProductActivity: recentEvents,
        warrantyAlerts,
        maintenanceAlerts,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getUpcomingExpiries(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.userId!;
    const daysParam = Number(req.query.days || 30);
    const windowDays = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : 30;

    const products = await Product.find({ userId }).sort({ warrantyEndDate: 1 });
    const serialized = products
      .map((p) => serializeProduct(p))
      .filter(
        (p) =>
          p.warrantyMetrics.daysUntilExpiry >= 0 &&
          p.warrantyMetrics.daysUntilExpiry <= windowDays
      )
      .sort((a, b) => a.warrantyMetrics.daysUntilExpiry - b.warrantyMetrics.daysUntilExpiry);

    res.json({
      success: true,
      data: serialized,
    });
  } catch (err) {
    next(err);
  }
}
