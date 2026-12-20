# Quistmas Quiz

React + TypeScript app built with [Vite](https://vite.dev/).

## Scripts

- `npm start` (or `npm run dev`) — dev server at http://localhost:7104 (also exposed on the LAN, host `0.0.0.0`).
- `npm run dev:https` — the same dev server with a self-signed certificate, for trying host mode from a phone (see [Host mode](#host-mode-phone-as-the-hosts-controller)).
- `npm run build` — type-checks, then builds to `docs/` (served by GitHub Pages). `docs/CNAME` is preserved because it lives in `public/`.
- `npm run preview` — serves the production build locally.
- `npm test` — runs the Vitest suite in watch mode (`npx vitest run` for a single run).

Host, port and output directory are configured in [vite.config.ts](vite.config.ts).

## Host mode (phone as the host's controller)

The page on the TV/projector is the display and keeps the game state. A phone can join as the **host** to see the answers privately and run the game: pick squares, mark answers right or wrong, award points.

1. On the TV, go to **Setup New Game** and reach step 3 (**Game Flow & Host**). It shows a room code and a QR code.
2. On the phone, scan the QR code (or choose **Join as Host** and type the code), then tap **Connect**. Hold the phone sideways.
3. When the TV shows "Host connected", press **Begin Game** on the TV or **Start Game** on the phone. **Play on this screen** skips host mode.

Only one phone can host a room. A phone that refreshes or locks keeps its seat and rejoins by itself. If the host disconnects, the TV shows a banner and its own controls work again. **Resume Game** reopens the same room code.

How it works: the phone and TV talk directly over WebRTC. [Trystero](https://github.com/dmotz/trystero) uses public Nostr relays only to introduce them (end-to-end encrypted with the room code as the password), so there is no server or account to run. The wire protocol is in `src/remote/protocol.ts`.

Things to know:

- **Needs https.** Trystero uses the browser's Web Crypto, which only exists on https pages (and localhost). The deployed site is fine. To try it from a phone against the dev server, run `npm run dev:https`, open the TV page (`https://localhost:7104` is fine), scan the QR code on the phone, and accept the self-signed certificate warning there. In development the QR code points at this machine's LAN address (the `Network:` one Vite prints), so a TV page opened as `localhost` still gives the phone a link it can reach. This is injected by the dev server only (see `vite.config.ts`); on the deployed site the QR code is just the site's own address. If the machine has several network adapters and the wrong one is chosen, open the TV page by the right `Network:` address instead.
- **No TURN server.** Phones and TVs on the same Wi-Fi connect fine. Some strict or carrier-grade NAT networks (roughly 10-15%) can't connect peer to peer without a TURN relay. If that matters, add `turnConfig` to the `joinRoom` call in `src/remote/trysteroTransport.ts`, and don't commit credentials.
- **Public relays have no uptime guarantee.** Trystero connects to several at once to stay reliable.
- **Lazy loading.** Trystero (about 54 kB gzipped) and the phone screens are only downloaded when host mode is used.