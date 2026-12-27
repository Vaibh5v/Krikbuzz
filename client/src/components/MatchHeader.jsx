export function MatchHeader({ match, connectionState }) {
  const connLabel =
    connectionState === 'connected'
      ? 'Live stream'
      : connectionState === 'reconnecting'
      ? 'Reconnecting…'
      : connectionState === 'connecting'
      ? 'Connecting…'
      : 'Offline';

  return (
    <div className="match-meta-row">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        {match.status === 'live' && (
          <span className="live-indicator" aria-label="Match is live">
            <span className="live-dot" aria-hidden="true" />
            Live
          </span>
        )}
        {match.status !== 'live' && (
          <span className="status-pill open">{match.status.replace('_', ' ')}</span>
        )}
        {match.isSimulated && (
          <span className="demo-badge" title="Synthetic server-side cricket feed">
            Simulated Demo
          </span>
        )}
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          {match.format} • {match.venue}
        </span>
      </div>

      <span
        className={`conn-pill ${connectionState}`}
        role="status"
        aria-live="polite"
        aria-label={`WebSocket status: ${connLabel}`}
      >
        <span className="conn-dot" aria-hidden="true" />
        {connLabel}
      </span>
    </div>
  );
}

