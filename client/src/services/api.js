const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'krikbuzz_token';

let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage failures (e.g., private browsing quota)
  }
}

export class ApiError extends Error {
  constructor(status, message, code = 'error', details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  const authToken = token !== undefined ? token : getStoredToken();
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const url = `${API_BASE}${path}`;
  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Network error — please check your connection and server status.', 'network_error');
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    if (response.status === 401 && onUnauthorizedHandler && authToken) {
      onUnauthorizedHandler();
    }
    throw new ApiError(
      response.status,
      data?.error || `Request failed with status ${response.status}`,
      data?.code || 'http_error',
      data?.details
    );
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),

  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload, token: null }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload, token: null }),
  me: () => request('/api/auth/me'),

  listMatches: () => request('/api/matches'),
  getMatch: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}`),
  getBalls: (matchId, since = 0) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(since)}`),
  getCommentary: (matchId, since = 0) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/commentary?since=${encodeURIComponent(since)}`),
  getScorecard: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/scorecard`),
  getOvers: (matchId, innings) =>
    request(
      `/api/matches/${encodeURIComponent(matchId)}/overs${
        innings !== undefined && innings !== null ? `?innings=${encodeURIComponent(innings)}` : ''
      }`
    ),
  getSummaries: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/summaries`),

  submitPrediction: (matchId, payload) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: payload,
    }),
  getMyPredictions: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`),
  getLeaderboard: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),

  getChat: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}/chat`),
  sendChat: (matchId, payload) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: payload,
    }),

  askMatch: (matchId, question) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),

  getSimulationStatus: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/simulate`),
  controlSimulation: (matchId, action, intervalMs) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: intervalMs ? { action, intervalMs } : { action },
    }),
};

