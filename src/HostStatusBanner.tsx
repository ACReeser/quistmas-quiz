import React from 'react';
import './App.css';
import type { HostStatus } from './remote/displayHost';

// Shown over the TV's game screen while a phone is (or should be) hosting.
// It sits above the question modal so it is never hidden.
function HostStatusBanner(props: { code: string; status: HostStatus }) {
  if (props.status === 'disconnected') {
    return (
      <div className="host-banner host-banner-disconnected" role="alert">
        Host disconnected — rejoin with {props.code}
      </div>
    );
  }
  return (
    <div className="host-banner host-banner-chip" role="status">
      {props.status === 'connected' ? '📱 Host connected' : `📱 Host: ${props.code} (waiting)`}
    </div>
  );
}

export default HostStatusBanner;
