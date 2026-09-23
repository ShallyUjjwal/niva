import { Router } from 'express';
import { ah, requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';

const router = Router();

// POST /api/uploads/plant — multipart field "image". Any authenticated
// user (in practice vendors) can upload a plant image. Returns the
// public URL, which is served statically by the API server.
router.post('/plant', requireAuth, uploadImage, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });
  res.status(201).json({ ok: true, url: `/uploads/${req.file.filename}` });
}));

export default router;
