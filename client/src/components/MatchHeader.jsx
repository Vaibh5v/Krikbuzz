import { useState } from 'react';
import {
  getNotificationPermission,
  getWicketAlertPreference,
  isNotificationSupported,
  requestWicketAlertPermission,
  setWicketAlertPreference,
} from '../services/notifications.js';

export function MatchHeader({ match, connectionState }) {
  const [alertsOn, setAlertsOn] = useState(
    () => getNotificationPermission() === 'granted' && getWicketAlertPreference()
  );
  const [permState, setPermState] = useState(() => getNotificationPermission());

  const handleToggleAlerts = async () => {
    if (!isNotificationSupported()) return;
    if (alertsOn) {
      setWicketAlertPreference(false);
      setAlertsOn(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setWicketAlertPreference(true);
      setAlertsOn(true);
      return;
    }
    const result = await requestWicketAlertPermission();
    setPermState(result);
    setAlertsOn(result === 'granted');
  };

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

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        {isNotificationSupported() && (
          <button
            type="button"
            className={`alert-toggle-btn${alertsOn ? ' active' : ''}`}
            onClick={handleToggleAlerts}
            aria-pressed={alertsOn}
            disabled={permState === 'denied'}
            title={
              permState === 'denied'
                ? 'Browser notifications blocked in site settings'
                : 'Receive push alerts whenever a wicket falls'
            }
          >
            {permState === 'denied'
              ? 'Alerts blocked'
              : alertsOn
              ? '🔔 Alerts on'
              : '🔕 Wicket alerts'}
          </button>
        )}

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
    </div>
  );
}

