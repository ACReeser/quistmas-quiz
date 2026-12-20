import React, { useEffect, useState } from 'react';
import './App.css';
import HostView from './HostView';
import { useHostRemote } from './remote/useHostRemote';
import { useWakeLock } from './remote/useWakeLock';
import type { TransportFactory } from './remote/transportFactory';

// How long to wait for the TV before suggesting the likely causes.
export const CONNECT_TIMEOUT_MS = 15_000;

// One visit to a room as the host: connects, shows how that's going, and once the TV has
// sent its first snapshot hands over to HostView. Mount it with key={code}.
function HostSession(props: {
  code: string;
  createTransport: TransportFactory;
  onLeave: () => void; // back to the code entry screen
}) {
  const { code, onLeave } = props;
  const { connection, error, snapshot, sendAction, startGame, reconnect } = useHostRemote(code, props.createTransport);
  useWakeLock(true);

  const waiting = connection === 'connecting' || (connection === 'connected' && snapshot === null);
  const [slow, setSlow] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), CONNECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waiting, tries]);
  const retry = () => {
    setTries(t => t + 1);
    reconnect();
  };

  const showView = snapshot !== null && connection !== 'rejected' && connection !== 'error';
  if (showView) {
    const online = connection === 'connected';
    return (
      <>
        <HostView
          snapshot={snapshot}
          code={code}
          online={online}
          onAction={sendAction}
          onStartGame={startGame}
          onLeave={onLeave}
        />
        {!online && (
          <div className="host-offline" role="alert">
            <div className="host-big">Reconnecting to the TV…</div>
            {slow && <div className="host-hint">Is the TV still open on room {code}?</div>}
            <div className="host-confirm-buttons">
              {slow && <button type="button" className="host-action" onClick={retry}>Try again</button>}
              <button type="button" className="host-action" onClick={onLeave}>Leave</button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="App-flex-v host-join" role="status">
      <img className="logo-tiny" src="/qqlogo.png" alt="" />
      {connection === 'rejected' ? (
        <>
          <h2 className="host-join-title">Someone else is hosting</h2>
          <div className="host-join-hint">Room {code} already has a host. Only one phone can host at a time.</div>
        </>
      ) : connection === 'error' ? (
        <>
          <h2 className="host-join-title">Couldn't connect</h2>
          <div className="host-join-hint">{error}</div>
          <button type="button" className="wizard-primary" onClick={retry}>Try again</button>
        </>
      ) : (
        <>
          <h2 className="host-join-title">
            {connection === 'connected' ? 'Connected. Waiting for the TV…' : `Connecting to ${code}…`}
          </h2>
          {slow && (
            <>
              <div className="host-join-hint">
                Still nothing. Check the code, that the TV is on the host step or in a game, and that both devices are online
                (the same Wi-Fi works best).
              </div>
              <button type="button" className="wizard-primary" onClick={retry}>Try again</button>
            </>
          )}
        </>
      )}
      <button type="button" className="host-link-button" onClick={onLeave}>Use a different code</button>
    </div>
  );
}

export default HostSession;
