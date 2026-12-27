import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';
import { EmptyState } from './EmptyState.jsx';
import { LoadingState } from './LoadingState.jsx';

export function Leaderboard({ matchId, leaderboardVersion }) {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getLeaderboard(matchId)
      .then((res) => {
        if (!cancelled) {
          setRows(res.leaderboard || []);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, leaderboardVersion]);

  return (
    <section className="card" aria-label="Prediction leaderboard">
      <div className="card-header">
        <div>
          <h2 className="card-title">Leaderboard</h2>
          <p className="card-subtitle">Ranked by total points, exact hits, and timing</p>
        </div>
      </div>

      {loading && <LoadingState label="Loading rankings…" />}
      {!loading && error && <div className="alert alert-error">{error}</div>}
      {!loading && !error && rows.length === 0 && (
        <EmptyState
          title="No predictions scored yet"
          description="Be the first fan on the board by predicting the next over!"
        />
      )}
      {!loading && !error && rows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Fan</th>
                <th>Exact</th>
                <th style={{ textAlign: 'right' }}>Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.userId} className={user?.id === row.userId ? 'me' : ''}>
                  <td className="rank-badge tabular">{row.rank}</td>
                  <td>{row.name}</td>
                  <td className="tabular">{row.exactHits}</td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

