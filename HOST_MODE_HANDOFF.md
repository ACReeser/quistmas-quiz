# Host mode: handoff for the phone (host) side

**Original plan (read this first):**
`C:\Users\alexc\.claude\plans\plan-out-a-really-structured-metcalfe-of-043c51d1-e0c5-4a50-9549-392dbf77adc0.md`

Plan steps 1-3 are built. This file records where the code differs from the plan and the details you need for **step 4 (phone side)**, then step 5 (Trystero, QR, lazy loading) and step 6 (UX iteration). Where this file and the plan disagree, this file describes the code.

State when written: 209 tests pass, `tsc --noEmit` is clean. Steps 1-2 are committed (`231acdb`, `a62cee5`, `26bfd2b`). Step 3 may still be uncommitted, so check `git status`.

## Practical gotchas

- **Don't run `npm run build` casually.** `vite.config.ts` builds into `docs/` with `emptyOutDir`, and `docs/` is the tracked GitHub Pages output. To check a build without touching it, run `npx vite build --outDir $env:TEMP\qq-check --emptyOutDir`. Type-check with `npx tsc --noEmit`, and test with `npx vitest run`.
- **`git` is not on PATH** in this shell. GitHub Desktop's copy works: `C:\Users\alexc\AppData\Local\GitHubDesktop\app-4.0.0\resources\app\git\cmd\git.exe`.
- **Trystero and `qrcode` are NOT installed.** `package.json` is unchanged, so step 5 does the installs.

## What exists

| Area | Files |
|---|---|
| Game logic | `src/game/gameState.ts` has the pure `gameReducer`, state types, `makeScoopOrder`, `beginGameState`, `assignSpecialSquares`, `answeredCells`, `questionRow`, `activeScoopTeam`, `nextScoopTeam` and `questionWinner`. |
| Question UI | `src/Question.tsx`, `src/BuzzerQuestion.tsx`, `src/SpecialCard.tsx`. These are presentational and take `showControls`. |
| Protocol | `src/remote/protocol.ts` has the message types, `HostSnapshot`, encode/decode and validation, `RemoteAction` and `toGameAction`. `src/remote/snapshot.ts` has `buildSnapshot`. |
| Room code | `src/remote/roomCode.ts` has code generation and validation, TV-side storage, and the phone's `getOrCreateHostToken(code)`. |
| Transport | `src/remote/transport.ts` has the `Transport` interface and `acquireTransport`. `src/remote/memoryTransport.ts` is the in-memory room. `src/remote/transportFactory.ts` is the factory registry. |
| TV side (step 3) | `src/remote/displayHost.ts`, `src/remote/useDisplayRemote.ts`, `src/HostLobby.tsx`, `src/HostStatusBanner.tsx`, plus edits to `src/App.tsx`, `src/Game.tsx` and `src/NewGameWizard.tsx`. |
| Test helpers | `src/remote/testHelpers.ts` has `FakePhone` and `createFakeNetwork`. `src/HostMode.test.tsx` is the end-to-end suite. |

## Deviations from the plan

### Step 1: reducer and components
- **Question content is not copied into state.** The plan implied `currentQuestion` content moved over. Here `IGameState.question` is only `QuestionFlowState`. Text, answer, size, image and special are read from `categories[categoryI].rows[rowI]` through `questionRow(state)`.
- **Presentational props are** `{flow, teams, teamScores, row, currentTeamTurn, dispatch, showControls}`. `currentTeamTurn` was added because the flag and the active team are needed.
- **No `resolved` flag in `rr`.** In round robin, the naughty/nice picker appears only when a team actually scored (`scoopedBy !== null`). The old code also showed a useless picker after every team got it wrong.
- **`openQuestion` ignores two cases:** a question is already open, and a played cell (`points === null`). Reopening a played cell used to be allowed, and that was fixed on purpose.
- **Phase and flow guards:**
  - `rrCorrect`, `rrIncorrect` and `revealAnswer` need phase `asking`.
  - `buzzAward` and `buzzToggleWrong` work in `asking` or `answer`, not `special`.
  - `pickSpecialTeam` needs phase `answer`, a special square, a winner, and a team that isn't the winner.
  - Round-robin actions are ignored in buzzer mode, and the reverse.
  - `closeQuestion` works in **any** phase, including `asking` and `special`. Closing early means "no winner", the cell is cleared, and no points are awarded.
- **`SpecialCard.tsx` is new.** With `showControls=false` it dismisses itself after `SPECIAL_CARD_AUTO_DISMISS_MS` (2000 ms). With controls on it dismisses on click.
- **With `showControls=false` the question screens render no buttons and no picker.** Buzzer mode shows non-clickable team chips instead (green winner, red struck-through wrong teams).
- **`SpecialTeamPicker` has no styling prop yet.** The plan lists one, and the phone view will need it (it currently uses `vh` sizes for the TV).
- **`Game` props:** `remote?: DisplayRemote | null` and `controlsEnabled?: boolean`. `controlsEnabled` defaults to `remote?.hostStatus !== 'connected'`.
- **Persistence** is an effect in `Game` that writes `points` and `done` (derived from cells with `points === null`) to the same localStorage keys as before.

### Step 2: protocol and transport
- **Everything on the wire is JSON text.** Use `encodeMessage` and `decodeMessage`. A `Transport` only ever delivers messages that passed validation (the memory transport does this, and the Trystero adapter must too).
- **`Transport` subscriptions return unsubscribe functions.** `onMessage`, `onPeerJoin` and `onPeerLeave` each return one. The plan's interface returned `void`.
- **`RemoteAction`** is `GameAction` with `openQuestion` reduced to `{type, catI, rowI}`. The phone never sends a scoop order. `parseRemoteAction` rebuilds each action from known fields only, so extras are stripped. The TV turns it into a `GameAction` with `toGameAction(action, makeScoopOrder)`.
- **Validation limits:** indices must be integers from 0 to 9999, and `hostToken` is 1-128 chars.
- **`welcome` carries no payload.**
- **`HostSnapshot` shape** (see `protocol.ts`):
  - `status` is `'lobby' | 'playing'`.
  - `board[].cells[]` is `{points: number|null, special?}`. The special marker is host-only.
  - `question` has `{text, answer, imgSrc?, size, special?, specialPoints?, flow}`, where `flow` is the full `QuestionFlowState`.
  - In the lobby the board is `[]` and the scores are zeros.
- **`createTrysteroTransport` is not written.** Step 5 should write it. The memory transport is the reference for the behaviour to match.
- **`acquireTransport(code, factory)` is async and ref-counted.**
  - It releases after a 0 ms grace timer (`RELEASE_GRACE_MS`), so a StrictMode unmount and remount reuses the room.
  - It waits for an in-flight leave before rejoining.
  - It returns `{transport, release}`, and `release` is idempotent.
  - Use it on the phone as well.
- **`createMemoryTransportPair()`** returns `{room, a, b}`. `createMemoryRoom({maxPeers, onHandlerError})` gives rooms with more than two peers. Delivery is async, so use `await room.flush()`.

### Step 3: TV side
- **The host connection lives in `App`, not `Game`.** `App` calls `useDisplayRemote(state.roomCode, createTransport, state.resumeToken)` and passes the result to `Game` as `remote` and to the wizard as `host`. This keeps the room open from wizard step 3 into the game, so the phone never sees a drop.
- **`createTransport` must keep its identity between renders.** `App` takes an optional `createTransport` prop and otherwise uses `getTransportFactory()`. A function re-created each render would rebuild the `DisplayHost`.
- **Host mode is invisible until a factory is registered.** With no factory, the wizard shows no lobby and the title stays "Game Flow". Step 5 must call `setTransportFactory(...)` (the plan's lazy loading goes here).
- **`DisplayHost`** (`displayHost.ts`) is a plain class that holds the lock and routing.
  - The first hello's token wins. A different token gets `{type:'rejected', reason:'host-taken'}`.
  - The same token is accepted again from a new peer id, and the newer connection replaces the older one. Two tabs on the same phone therefore share the host seat.
  - Only the host peer's `action` and `startGame` messages are forwarded.
  - Snapshots go only to the host peer. The latest is re-sent when a host (re)connects, right after `welcome`.
  - Status is `'waiting'` (never connected this session), `'connected'`, or `'disconnected'` (the host peer left).
- **Token persistence is done by `App`, not the hook.**
  - A new game's `onStart` calls `clearRoom()`.
  - Only if a host was connected does it call `saveRoomCode` and `saveAcceptedHostToken(remote.getToken())`.
  - Resume reads them back, so cancelling a new-game wizard never destroys the room of a game in progress.
- **"Begin Game" semantics:**
  - It passes `remoteCode` to `onStart` only if the host is connected at that moment. Otherwise it plays on this screen with the room closed.
  - "Play on this screen" never uses the host, even if one is connected.
  - `onStart` is called with 4 arguments (not a trailing `undefined`) when there is no remote code. An existing test depends on that.
  - The phone's `startGame` begins the game as if "Begin Game" were pressed.
- **Wizard flow:** the room opens when step 3 shows and closes when leaving it or unmounting. Starting a game deliberately doesn't close it. The code is generated once per wizard session, so going Back and returning reuses it.
- **No QR yet.** `HostLobby` shows the code and the join URL as text. `joinUrl(code)` in `HostLobby.tsx` returns `${origin}/?join=CODE`.
- **The status text** is a chip or banner (`HostStatusBanner`) fixed above everything: "📱 Host connected", "📱 Host: ABCD (waiting)" or "Host disconnected — rejoin with ABCD".
- **`useDisplayRemote` also returns `error`** (a string) if the room couldn't be opened. The lobby displays it.

## What the phone side needs to do (step 4)

**Handshake, from `DisplayHost`'s point of view:**
1. Join the room for the code (via `acquireTransport` and the transport factory).
2. Send `{v:1, type:'hello', hostToken: getOrCreateHostToken(code)}`.
3. The TV replies `welcome` and then immediately a `snapshot`, **or** `rejected` (`host-taken`).
4. After that the phone gets a `snapshot` on every TV state change.
- Treat a missing snapshot after `welcome` as "connected, waiting for the TV". A snapshot is always sent when the TV is in wizard step 3 or the game, so the gap should be brief.
- The phone should resend `hello` after any rejoin. The TV accepts the same token from a new peer id, and the old peer's late leave is ignored.
- Rejoin (leave, then join again, then `hello`) on `visibilitychange` to visible, and when the TV peer leaves, as the plan says.
- A connect timeout of about 15 s is a UI concern. The transport has no timeout.

**Actions the phone sends** (`RemoteAction` in `protocol.ts`) and when the reducer accepts them:

| Action | Accepted when |
|---|---|
| `openQuestion {catI,rowI}` | No question is open and the cell isn't played. |
| `dismissSpecial` | Phase is `special`. |
| `rrCorrect`, `rrIncorrect`, `revealAnswer` | Phase is `asking`, round robin (`revealAnswer` works in buzzer too). |
| `buzzAward {team}`, `buzzToggleWrong {team}` | Buzzer mode, phase `asking` or `answer`. |
| `pickSpecialTeam {team}` | Phase `answer`, special square, a winner exists, and the team is not the winner. |
| `closeQuestion` | Always. Closing before a winner means no points. |

- **"No winner"** can be `revealAnswer` and then `closeQuestion`, or just `closeQuestion`. The TV shows nothing odd either way.
- **The TV dismisses the special card by itself after about 2 s.** The plan's "Reveal special card" button on the phone is therefore mostly a manual early-dismiss (`dismissSpecial`). Decide whether it's worth keeping.
- **`HostView` is driven only by `HostSnapshot`.** Plan §5 describes the rest of the layout and landscape handling. Compute nothing locally. For example, `activeScoopTeam(flow, currentTeamTurn)` and `nextScoopTeam(flow)` are exported from `gameState.ts` for a "Up: Team X" and "Scoop: next" display, and `questionWinner(flow, config)` shows who has won so far.
- **The plan's `?join=CODE` handling, `HostJoin`, `HostView`, `useHostRemote`, the Wake Lock and the portrait overlay are all still to do.**

## Testing the phone side
- Build `HostView` and `HostJoin` tests against `buildSnapshot()` output and `createFakeNetwork()`.
- `src/HostMode.test.tsx` shows how to run the real TV `App` against a fake phone. For phone-side tests, the TV half can be a real `DisplayHost` attached to a memory transport (see `displayHost.test.ts`), so the phone hook can be tested against the real lock.
- Mutation-check your tests. Disabling the token check in `DisplayHost.handleHello` should fail 9 tests, which is a good sign the suite bites.

## Still open from the plan
- Step 4: phone side (above).
- Step 5: `npm i trystero qrcode`, write `createTrysteroTransport` (`joinRoom({appId:'quistmas.alexreeser.dev', password:'qq-'+code, maxUsers:2}, code)`, one `makeAction('qq')` channel carrying `encodeMessage` text and validating with `decodeMessage`), register it with `setTransportFactory`, add the QR to `HostLobby`, lazy-load the remote chunk, and check bundle size (the current main bundle is about 187 kB, 61 kB gzipped).
- Step 6: iterate on a real phone.
- Docs and config: README (host mode and the TURN caveat), and optionally `"orientation": "any"` in `public/manifest.json`.
- Manual verification from the plan's end-to-end list needs a real phone and the Trystero transport.
