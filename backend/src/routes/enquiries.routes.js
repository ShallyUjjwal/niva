import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';

const router = Router();

// POST /api/enquiries — customer contacts a vendor (optionally about a specific plant)
router.post('/', requireAuth, ah(async (req, res) => {
  const { vendorSlug, plantId, message, contactMethod } = req.body;
  if (!vendorSlug || !message) {
    return res.status(400).json({ error: 'vendorSlug and message are required.' });
  }

  const { rows: vRows } = await pool.query('select id from vendors where slug = $1', [vendorSlug]);
  if (!vRows[0]) return res.status(404).json({ error: 'Vendor not found.' });

  const { rows } = await pool.query(
    `insert into enquiries (customer_id, vendor_id, plant_id, message, contact_method)
     values ($1, $2, $3, $4, $5) returning *`,
    [req.user.sub, vRows[0].id, plantId || null, message, contactMethod || 'app_message']
  );
  res.status(201).json(rows[0]);
}));

// PATCH /api/enquiries/:id — vendor responds (ownership enforced)
router.patch('/:id', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select e.*, v.user_id from enquiries e join vendors v on v.id = e.vendor_id where e.id = $1`,
    [req.params.id]
  );
  const enquiry = rows[0];
  if (!enquiry) return res.status(404).json({ error: 'Enquiry not found.' });
  if (enquiry.user_id !== req.user.sub) return res.status(403).json({ error: 'Not your enquiry to respond to.' });

  const { vendor_response, status } = req.body;
  const { rows: updated } = await pool.query(
    `update enquiries set
       vendor_response = coalesce($1, vendor_response),
       status = coalesce($2, status),
       responded_at = case when $1 is not null then now() else responded_at end
     where id = $3 returning *`,
    [vendor_response || null, status || null, enquiry.id]
  );
  res.json(updated[0]);
}));

export default router;
