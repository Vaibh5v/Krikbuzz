/**
 * Wicket push/browser notification helper for Krikbuzz Live.
 * Uses Service Worker `showNotification` when available (best for installed PWAs & mobile),
 * falling back to the standard Notification constructor when supported.
 */
const PREF_KEY = 'krikbuzz_wicket_alerts';

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getWicketAlertPreference() {
  try {
    return localStorage.getItem(PREF_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setWicketAlertPreference(enabled) {
  try {
    localStorage.setItem(PREF_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestWicketAlertPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    setWicketAlertPreference(result === 'granted');
    return result;
  } catch {
    return 'denied';
  }
}

export async function notifyWicket(ballEvent) {
  if (!ballEvent?.isWicket) return false;
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;
  if (!getWicketAlertPreference()) return false;

  const batter = ballEvent.batter?.name || 'Batter';
  const bowler = ballEvent.bowler?.name || 'Bowler';
  const kind = ballEvent.wicket?.kind ? ballEvent.wicket.kind.replace(/_/g, ' ') : 'out';
  const score = ballEvent.score || {};
  const title = `WICKET! ${batter} (${kind})`;
  const body = `${score.battingTeam?.abbr || ''} ${score.runs ?? 0}/${score.wickets ?? 0} (${score.overs ?? '0.0'} ov) • b ${bowler}`.trim();
  const options = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: `wicket-${ballEvent.matchId}-${ballEvent.seq}`,
    renotify: true,
    vibrate: [160, 80, 160],
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.showNotification) {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
