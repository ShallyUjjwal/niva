import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Proxy API calls to the NIVA backend (backend/ — Express on :4000).
    // VITE_API_PROXY_TARGET lets the isolated browser-test harness point the
    // same proxy at its disposable API instance instead of the developer's.
    proxy: {
      '/api': proxyTarget,
      '/uploads': proxyTarget,
      // Socket.IO realtime (neighbour chat) — ws:true upgrades the same
      // path so dev behaves exactly like the single-origin production setup.
      '/socket.io': { target: proxyTarget, ws: true },
    },
  },
})
