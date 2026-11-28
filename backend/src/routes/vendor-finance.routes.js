import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { vendorEarnings, vendorForUser } from '../services/finance.js';

const router = Router();
const vnd = [requireAuth, requireRole('vendor')];

async function ownVendor(req, res) {
  const vendor = await vendorForUser(pool, req.user.sub);
  if (!vendor) {
    res.status(404).json({ error: 'No vendor store found for this account.' });
    return null;
  }
  return vendor;
}

// GET /api/vendors/me/earnings — strictly scoped to the authenticated vendor.
router.get('/me/earnings', ...vnd, ah(async (req, res) => {
  const vendor = await ownVendor(req, res);
  if (!vendor) return;
  const earnings = await vendorEarnings(pool, vendor.id);
  res.json({
    vendorId: vendor.id,
    businessName: vendor.business_name,
    commissionRate: Number(vendor.commission_rate),
    ...earnings,
  });
}));

// GET /api/vendors/me/payouts — payout history only; no transfer initiation.
router.get('/me/payouts', ...vnd, ah(async (req, res) => {
  const vendor = await ownVendor(req, res);
  if (!vendor) return;
  const earnings = await vendorEarnings(pool, vendor.id);
  res.json(earnings.payouts);
}));

export default router;
