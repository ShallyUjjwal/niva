import multer from 'multer';
import { randomBytes } from 'node:crypto';

// The stored extension comes from the (allow-listed) MIME type, never from
// the client-supplied filename. Previously an attacker could upload HTML/JS
// as `evil.html` while claiming image/jpeg; static serving then returned it as
// text/html from the API origin (stored XSS). A fixed extension plus nosniff
// makes the content type deterministic.
export const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

/**
 * A server-generated, non-guessable object key. `prefix` selects the private
 * namespaces (`garden-` results, `gardenref-` reference photos); vendor/catalog
 * uploads stay in the public namespace.
 */
export function newImageKey(mimetype, prefix = '') {
  return `${prefix}${Date.now()}-${randomBytes(6).toString('hex')}${IMAGE_TYPES[mimetype] || '.bin'}`;
}

/**
 * Inspect the file's magic bytes. A declared Content-Type is attacker input;
 * without this check an HTML/JS payload labelled image/png could be stored and
 * then served from the API origin. AVIF is an ISO-BMFF `ftyp` box.
 */
export function isValidImageBuffer(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const type = String(mimetype || '');
  const ascii = (start, end) => buffer.subarray(start, end).toString('ascii');
  if (type === 'image/png') return buffer[0] === 0x89 && ascii(1, 4) === 'PNG' && buffer[4] === 0x0d && buffer[5] === 0x0a;
  if (type === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (type === 'image/gif') return ascii(0, 4) === 'GIF8';
  if (type === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (type === 'image/avif') return ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12));
  return false;
}

export function verifyImageContent(req, res, next) {
  if (!req.file) return next();
  if (!isValidImageBuffer(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ error: 'The uploaded file is not a valid image of the declared type.' });
  }
  next();
}

// Memory storage: no temporary files on disk, so a failed request cannot leave
// partial uploads behind and the storage adapter is the only writer.
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) return cb(null, true);
    // Marked so the central error handler answers 400, not a generic 500.
    const err = new Error('Only image files (jpeg, png, webp, gif, avif) are allowed.');
    err.status = 400;
    err.expose = true;
    cb(err);
  },
}).single('image');
