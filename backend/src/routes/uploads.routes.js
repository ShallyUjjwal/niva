import { Router } from 'express';
import { ah, requireAuth } from '../middleware/auth.js';
import { uploadImage, newImageKey, verifyImageContent } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { getStorage } from '../storage/index.js';
import { storageRef } from '../storage/keys.js';

const router = Router();

// POST /api/uploads/plant — multipart field "image". Any authenticated user
// (in practice vendors) can upload a plant image. Catalog imagery is public,
// so the reference is served publicly by the /uploads route.
router.post('/plant', requireAuth, uploadLimiter, uploadImage, verifyImageContent, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });
  const key = newImageKey(req.file.mimetype);
  try {
    await getStorage().put(key, req.file.buffer, { contentType: req.file.mimetype });
  } catch {
    return res.status(503).json({ error: 'Image storage is unavailable.' });
  }
  res.status(201).json({ ok: true, url: storageRef(key) });
}));

export default router;
