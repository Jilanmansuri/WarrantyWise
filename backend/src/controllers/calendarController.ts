import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware';
import { AMC } from '../models/AMC';
import { FamilyMember } from '../models/FamilyMember';
import { Maintenance } from '../models/Maintenance';
import { Product } from '../models/Product';
import { extractPopulatedRef } from '../utils';
import { computeAmcStatus } from './amcController';

export type CalendarEventType = 'warranty_expiry' | 'extended_expiry' | 'maintenance' | 'amc_expiry' | 'amc_visit';

export interface CalendarEventItem {
  id: string;
  date: string; // YYYY-MM-DD
  type: CalendarEventType;
  title: string;
  subtitle: string;
  productId: string;
  referenceId: string;
  status?: string;
}

export async function getCalendarEvents(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.userId!;
    const { from, to } = req.query as { from?: string; to?: string };

    const [products, maintenances, amcs, sharedLinks] = await Promise.all([
      Product.find({ userId }),
      Maintenance.find({ userId }).populate('productId', 'productName brand'),
      AMC.find({ userId }).populate('productId', 'productName brand'),
      FamilyMember.find({ linkedUserId: userId, 'permissions.canViewWarranties': true }).select('_id userId'),
    ]);

    if (sharedLinks.length > 0) {
      const sharedProducts = await Product.find({
        sharedWithFamily: true,
        $or: sharedLinks.map((l) => ({ userId: l.userId, familyMemberId: l._id })),
      });
      products.push(...sharedProducts);
    }

    const events: CalendarEventItem[] = [];

    for (const p of products) {
      events.push({
        id: `std-exp-${p._id}`,
        date: p.warrantyEndDate.toISOString().slice(0, 10),
        type: 'warranty_expiry',
        title: `${p.brand} ${p.productName} Warranty Expires`,
        subtitle: 'Standard manufacturer warranty end date',
        productId: p._id.toString(),
        referenceId: p._id.toString(),
      });

      if (p.extendedWarrantyEndDate) {
        events.push({
          id: `ext-exp-${p._id}`,
          date: p.extendedWarrantyEndDate.toISOString().slice(0, 10),
          type: 'extended_expiry',
          title: `${p.brand} ${p.productName} Extended Warranty Expires`,
          subtitle: p.extendedWarrantyProvider || 'Extended protection plan',
          productId: p._id.toString(),
          referenceId: p._id.toString(),
        });
      }
    }

    for (const m of maintenances) {
      if (m.status === 'Skipped') continue;
      const ref = extractPopulatedRef(m.productId);
      const label = ref.brand && ref.productName ? `${ref.brand} ${ref.productName}` : 'Product';
      events.push({
        id: `maint-${m._id}`,
        date: m.nextServiceDate.toISOString().slice(0, 10),
        type: 'maintenance',
        title: `${m.title} (${label})`,
        subtitle: `${m.serviceType} • ${m.status}`,
        productId: ref.id,
        referenceId: m._id.toString(),
        status: m.status,
      });
    }

    for (const a of amcs) {
      const amcStatus = computeAmcStatus(a).status;
      if (amcStatus === 'Cancelled') continue;
      const ref = extractPopulatedRef(a.productId);
      const label = ref.brand && ref.productName ? `${ref.brand} ${ref.productName}` : 'Product';

      events.push({
        id: `amc-exp-${a._id}`,
        date: a.endDate.toISOString().slice(0, 10),
        type: 'amc_expiry',
        title: `AMC Renewal Due: ${label}`,
        subtitle: `${a.providerName} • ${amcStatus}`,
        productId: ref.id,
        referenceId: a._id.toString(),
        status: amcStatus,
      });

      if (a.nextVisitDate) {
        events.push({
          id: `amc-visit-${a._id}`,
          date: a.nextVisitDate.toISOString().slice(0, 10),
          type: 'amc_visit',
          title: `AMC Scheduled Visit: ${label}`,
          subtitle: a.providerName,
          productId: ref.id,
          referenceId: a._id.toString(),
        });
      }
    }

    const filtered = events
      .filter((e) => {
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      success: true,
      data: filtered,
    });
  } catch (err) {
    next(err);
  }
}
