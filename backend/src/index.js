import 'dotenv/config';
import { app } from './app.js';

// PORT may be unset, or inherited from the shell as something unusable
// (e.g. "0") — only accept a sane numeric port, otherwise default to 4000.
const parsedPort = parseInt(process.env.PORT, 10);
const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 4000;

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL in your .env file. See .env.example.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('Missing JWT_SECRET in your .env file. See .env.example.');
  process.exit(1);
}

app.listen(port, () => {
  console.log(`🌱 NIVA API listening on http://localhost:${port}`);
});
