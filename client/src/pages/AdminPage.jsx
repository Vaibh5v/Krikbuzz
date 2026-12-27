import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';
import { LoadingState } from '../components/LoadingState.jsx';

export function AdminPage() {
  const { isAuthenticated, isAdmin, loading: authLoading } = useAuth();
  const [matchId, setMatchId] = useState('demo');
  const [matches, setMatches] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const loadStatus = useCallback(async (id) => {
    try {
      const res = await api.getSimulationStatus(id);
      setStatusData(res);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    api
      .listMatches()
      .then((res) => setMatches(res.matches || []))
      .catch(() => {});
    loadStatus(matchId);
  }, [isAdmin, matchId, loadStatus]);

  const handleAction = async (action) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.controlSimulation(matchId, action);
      setStatusData(res);
      setMessage(
        action === 'start'
          ? `Simulation loop started for "${matchId}".`
          : action === 'stop'
          ? `Simulation loop stopped for "${matchId}".`
          : `Refreshed status for "${matchId}".`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) return <LoadingState label="Verifying credentials…" />;

  if (!isAuthenticated || !isAdmin) {
    return (
      <div className="auth-wrapper">
        <section className="card">
          <h1 className="card-title">Admin Access Required</h1>
          <p className="card-subtitle" style={{ margin: '0.5rem 0 1rem' }}>
            Match simulation controls are protected server-side and require an authenticated admin
            account.
          </p>
          <Link to="/login" className="btn btn-primary btn-sm">
            Log in as Admin
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header">
          <div>
            <h1 className="card-title" style={{ fontSize: '1.3rem' }}>
              Admin Simulation Controls
            </h1>
            <p className="card-subtitle">
              All actions execute against authorized server-side admin endpoints.
            </p>
          </div>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 180 }}
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            aria-label="Select match"
          >
            {matches.length === 0 && <option value="demo">demo</option>}
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id} — {m.battingTeam.abbr} vs {m.bowlingTeam.abbr}
              </option>
            ))}
          </select>
        </div>

        {message && <div className="alert alert-success">{message}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleAction('start')}
            disabled={busy}
          >
            Start Simulator
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => handleAction('stop')}
            disabled={busy}
          >
            Stop Simulator
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleAction('status')}
            disabled={busy}
          >
            Refresh Status
          </button>
        </div>
      </div>

      {statusData && (
        <div className="admin-grid">
          <section className="card">
            <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>
              Match State
            </h2>
            <div className="stat-row">
              <span>Match ID</span>
              <strong className="tabular">{statusData.match.id}</strong>
            </div>
            <div className="stat-row">
              <span>Status</span>
              <strong>{statusData.match.status}</strong>
            </div>
            <div className="stat-row">
              <span>Score</span>
              <strong className="tabular">
                {statusData.match.battingTeam.abbr} {statusData.match.runs}/{statusData.match.wickets} ({statusData.match.overs})
              </strong>
            </div>
            <div className="stat-row">
              <span>Latest Sequence</span>
              <strong className="tabular">{statusData.match.lastSeq}</strong>
            </div>
          </section>

          <section className="card">
            <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>
              Simulator & Infrastructure
            </h2>
            <div className="stat-row">
              <span>Loop Running</span>
              <strong style={{ color: statusData.simulation.running ? 'var(--accent-bright)' : 'var(--warning)' }}>
                {statusData.simulation.running ? 'Active' : 'Stopped'}
              </strong>
            </div>
            <div className="stat-row">
              <span>Ticks This Instance</span>
              <strong className="tabular">{statusData.simulation.ticks}</strong>
            </div>
            <div className="stat-row">
              <span>Redis Adapter</span>
              <strong>{statusData.infrastructure.redisEnabled ? 'Connected' : 'Single-node fallback'}</strong>
            </div>
            <div className="stat-row">
              <span>AI Provider</span>
              <strong>{statusData.infrastructure.aiProvider}</strong>
            </div>
            <div className="stat-row">
              <span>Commentary Queue</span>
              <strong className="tabular">
                {statusData.infrastructure.commentaryQueue.queued} queued / {statusData.infrastructure.commentaryQueue.active} active
              </strong>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

