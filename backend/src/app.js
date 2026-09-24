import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import authRoutes from './routes/auth.routes.js';
import vendorsRoutes from './routes/vendors.routes.js';
import vendorMeRoutes from './routes/vendor-me.routes.js';
import plantsRoutes from './routes/plants.routes.js';
import plantAdminRoutes from './routes/plant-admin.routes.js';
import enquiriesRoutes from './routes/enquiries.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import categoriesRoutes from './routes/categories.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import accountRoutes from './routes/account.routes.js';
import communityRoutes from './routes/community.routes.js';
import adminRoutes from './routes/admin.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import installersRoutes from './routes/installers.routes.js';
import gardenRoutes from './routes/garden.routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const app = express();

app.use(cors());
// Local uploads (vendor logos, covers, plant images) are served statically.
app.use('/uploads', express.static(path.join(here, '..', 'uploads'), { maxAge: '1d' }));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/vendors', vendorMeRoutes);             // defines /me* — MUST precede vendorsRoutes' '/:slug'
app.use('/api/vendors', vendorsRoutes);
app.use('/api/plants', plantsRoutes);                 // includes /api/plants/mine
app.use('/api/my-plants', plantAdminRoutes);
app.use('/api/enquiries', enquiriesRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/community', communityRoutes);          // public feed + authed writes
app.use('/api/my-installers', installersRoutes);      // vendor-managed installer CRUD
app.use('/api/garden', gardenRoutes);                // AI garden recreation (image-to-image)
app.use('/api/uploads', uploadsRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

// Central error handler — every ah()-wrapped route lands here on throw.
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === '23505') { // Postgres unique_violation
    return res.status(409).json({ error: 'That value is already in use.' });
  }
  if (err.code === '23503') { // foreign_key_violation
    return res.status(400).json({ error: 'Referenced record does not exist.' });
  }
  if (err.code === '22P02') { // invalid uuid / enum input
    return res.status(400).json({ error: 'Invalid identifier format.' });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: `Upload failed: ${err.message}` });
  }
  if (err.status && err.expose) {
    return res.status(err.status).json({ error: err.message });
  }
  res.status(500).json({ error: 'Internal server error.' });
});
