// Local mock of the Leonardo REST API for end-to-end verification of
// LeonardoProvider without spending real API credits. Mimics:
//   POST /init-image      → presigned upload details
//   PUT  /upload/:id      → accepts bytes
//   POST /generations     → returns a generationId
//   GET  /generations/:id → PROCESSING once, then COMPLETE + image URL
//   GET  /image.png       → a tiny valid PNG
// Run: node test/leonardo-mock.mjs   (listens on :4010)
import http from 'node:http';

const state = { initId: 0, generationId: 0, polls: 0, uploadedBytes: 0 };

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost:4010');
    if (req.method === 'POST' && url.pathname === '/init-image') {
      const id = `init-${++state.initId}`;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ uploadInitImage: { id, url: `http://localhost:4010/upload/${id}` } }));
      return;
    }
    if (req.method === 'PUT' && url.pathname.startsWith('/upload/')) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        state.uploadedBytes = Buffer.concat(chunks).length;
        res.statusCode = 200;
        res.end();
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/generations') {
      const id = `gen-${++state.generationId}`;
      state.polls = 0;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ sdGenerationJob: { generationId: id } }));
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/generations/')) {
      state.polls += 1;
      res.setHeader('content-type', 'application/json');
      if (state.polls < 2) {
        res.end(JSON.stringify({ generations_by_pk: { id: url.pathname.split('/').pop(), status: 'PENDING' } }));
      } else {
        res.end(
          JSON.stringify({
            generations_by_pk: {
              id: url.pathname.split('/').pop(),
              status: 'COMPLETE',
              generated_images: [{ url: `http://localhost:4010/image.png?uploaded=${state.uploadedBytes}` }],
            },
          }),
        );
      }
      return;
    }
    if (req.method === 'GET' && url.pathname === '/image.png') {
      res.setHeader('content-type', 'image/png');
      res.end(PNG);
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  })
  .listen(4010, () => console.log('leonardo mock on :4010'));
