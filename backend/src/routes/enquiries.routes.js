import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { enquiryLimiter } from '../middleware/rateLimit.js';

const router = Router();

// POST /api/enquiries — customer contacts a vendor (optionally about a specific plant)
router.post('/', requireAuth, enquiryLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const { vendorSlug, plantId } = b;
  const message = typeof b.message === 'string' ? b.message.trim() : '';
  if (typeof vendorSlug !== 'string' || !vendorSlug || !message) {
    return res.status(400).json({ error: 'vendorSlug and message are required.' });
  }
  if (message.length > 2000) {
    return res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
  }
  if (b.contactMethod !== undefined && !['app_message', 'call', 'whatsapp'].includes(b.contactMethod)) {
    return res.status(400).json({ error: 'contactMethod must be app_message, call or whatsapp.' });
  }

  const { rows: vRows } = await pool.query('select id from vendors where slug = $1', [vendorSlug]);
  if (!vRows[0]) return res.status(404).json({ error: 'Vendor not found.' });

  // An optional plant must belong to the vendor being contacted; otherwise a
  // client could attach an unrelated (or nonexistent) listing id.
  if (plantId !== undefined && plantId !== null) {
    const { rows: pRows } = await pool.query(
      'select id from plants where id = $1 and vendor_id = $2',
      [plantId, vRows[0].id],
    );
    if (!pRows[0]) return res.status(404).json({ error: 'Plant not found for this vendor.' });
  }

  const { rows } = await pool.query(
    `insert into enquiries (customer_id, vendor_id, plant_id, message, contact_method)
     values ($1, $2, $3, $4, $5) returning id, status, created_at`,
    [req.user.sub, vRows[0].id, plantId || null, message, b.contactMethod || 'app_message']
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

  const b = req.body || {};
  const vendorResponse = b.vendor_response;
  const status = b.status;
  if (vendorResponse !== undefined && (typeof vendorResponse !== 'string' || vendorResponse.length > 2000)) {
    return res.status(400).json({ error: 'vendor_response must be text (max 2000 characters).' });
  }
  if (status !== undefined && !['new', 'seen', 'responded', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'status must be new, seen, responded or closed.' });
  }
  const responseText = typeof vendorResponse === 'string' ? vendorResponse.trim().slice(0, 2000) : null;
  const { rows: updated } = await pool.query(
    `update enquiries set
       vendor_response = coalesce($1, vendor_response),
       status = coalesce($2, status),
       responded_at = case when $1 is not null then now() else responded_at end
     where id = $3 returning id, status, vendor_response, responded_at`,
    [responseText || null, status || null, enquiry.id]
  );
  res.json(updated[0]);
}));

export default router;
