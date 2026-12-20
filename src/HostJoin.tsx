import React, { useState } from 'react';
import './App.css';
import { isValidRoomCode, normalizeRoomCode, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './remote/roomCode';

// The phone's "enter the code from the TV" screen. Portrait is fine here: only the game
// view (HostView) needs landscape.
function HostJoin(props: {
  initialCode?: string;
  onConnect: (code: string) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState(() => normalizeRoomCode(props.initialCode ?? '').slice(0, ROOM_CODE_LENGTH));
  const valid = isValidRoomCode(code);
  const looksWrong = code.length === ROOM_CODE_LENGTH && !valid;

  return (
    <form
      className="App-flex-v host-join"
      onSubmit={e => {
        e.preventDefault();
        if (valid) props.onConnect(code);
      }}
    >
      <img className="logo-tiny" src="/qqlogo.png" alt="" />
      <h2 className="host-join-title">Join as host</h2>
      <label htmlFor="host-code" className="host-join-label">Room code shown on the TV</label>
      <input
        id="host-code"
        className="host-join-input"
        type="text"
        inputMode="text"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        placeholder="ABCD"
        value={code}
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={code.length < ROOM_CODE_LENGTH}
        onChange={e => setCode(normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_LENGTH))}
      />
      <div className="host-join-hint" role="status">
        {looksWrong
          ? `Codes only use these letters: ${ROOM_CODE_ALPHABET}`
          : 'Both devices need to be online. The same Wi-Fi works best.'}
      </div>
      <button type="submit" className="wizard-primary" disabled={!valid}>Connect</button>
      <button type="button" className="host-link-button" onClick={props.onBack}>Back</button>
    </form>
  );
}

export default HostJoin;
