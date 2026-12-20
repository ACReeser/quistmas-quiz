/// <reference types="vite/client" />
interface Window {
  // Set by the dev server only (see vite.config.ts): this machine's LAN address, e.g. https://192.168.1.20:7104.
  __DEV_LAN_ORIGIN__?: string;
}
