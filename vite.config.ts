import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` (mode "https") serves a self-signed certificate. A phone needs it to
// try host mode against the dev server: browsers only offer the crypto that WebRTC signaling
// uses on https pages (or localhost), and a plain http://<LAN-IP> page doesn't count.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  server: {
    host: '0.0.0.0',
    port: 7104,
  },
  preview: {
    host: '0.0.0.0',
    port: 7104,
  },
  build: {
    // Served from /docs (GitHub Pages)
    outDir: 'docs',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.ts',
  },
}));
