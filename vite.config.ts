import { defineConfig, Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` (mode "https") serves a self-signed certificate. A phone needs it to
// try host mode against the dev server: browsers only offer the crypto that WebRTC signaling
// uses on https pages (or localhost), and a plain http://<LAN-IP> page doesn't count.
//
// Dev only: when the TV page is opened as http(s)://localhost, the QR code would send a phone
// to its own localhost. So the dev server tells the page its LAN address (the same one Vite
// prints as "Network:"), and the lobby uses that for the join link. A production build never
// contains this, and the join link there is simply the site's own address.
function devLanOrigin(): Plugin {
  return {
    name: 'dev-lan-origin',
    apply: 'serve',
    transformIndexHtml(_html, ctx) {
      const url = ctx.server?.resolvedUrls?.network?.[0];
      if (!url) return;
      return [{
        tag: 'script',
        children: `window.__DEV_LAN_ORIGIN__ = ${JSON.stringify(url.replace(/\/$/, ''))};`,
        injectTo: 'head-prepend'
      }];
    }
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), devLanOrigin(), ...(mode === 'https' ? [basicSsl()] : [])],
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
