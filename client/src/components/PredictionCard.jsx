import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';

const BUCKETS = [
  { id: '0-5', label: '0–5', hint: 'Quiet over' },
  { id: '6-10', label: '6–10', hint: 'Steady over' },
  { id: '11+', label: '11+', hint: 'Big over' },
];

export function PredictionCard({ match, predictionVersion }) {
  const { isAuthenticated } = useAuth();
  const nextOver = Math.min(match.oversLimit, (match.currentOver || 1) + 1);
  const [targetOver, setTargetOver] = useState(nextOver);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [myPredictions, setMyPredictions] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    setTargetOver((prev) => (prev < nextOver ? nextOver : Math.min(match.oversLimit, prev)));
  }, [nextOver, match.oversLimit]);

  useEffect(() => {
    if (!isAuthenticated || !match?.id) {
      setMyPredictions([]);
      return;
    }
    let cancelled = false;
    api
      .getMyPredictions(match.id)
      .then((res) => {
        if (!cancelled) setMyPredictions(res.predictions || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, match?.id, predictionVersion]);

  const overOptions = [];
  for (let ov = nextOver; ov <= Math.min(match.oversLimit, nextOver + 3); ov += 1) {
    overOptions.push(ov);
  }

  const alreadyPredicted = myPredictions.some(
    (p) => p.innings === match.currentInnings && p.over === targetOver
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(match.id, {
        innings: match.currentInnings,
        over: Number(targetOver),
        bucket: selectedBucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        type: 'success',
        text: `Locked in "${selectedBucket}" for Over ${targetOver}. Exact = 10 pts, adjacent = 3 pts.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" aria-label="Over predictions">
      <div className="card-header">
        <div>
          <h2 className="card-title">Predict Next Over</h2>
          <p className="card-subtitle">Exact: 10 pts • Adjacent: 3 pts • Locks when over starts</p>
        </div>
      </div>

      {!isAuthenticated ? (
        <div className="alert alert-warning">
          <Link to="/login">Log in</Link> or <Link to="/signup">sign up</Link> to submit over
          predictions and climb the leaderboard.
        </div>
      ) : match.currentOver >= match.oversLimit ? (
        <div className="alert alert-warning">
          Final over of the innings is underway. Next innings predictions open soon.
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="form-field" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor="pred-over" className="form-label">
              Target Over (Innings {match.displayInnings || match.currentInnings})
            </label>
            <select
              id="pred-over"
              className="select"
              value={targetOver}
              onChange={(e) => setTargetOver(Number(e.target.value))}
            >
              {overOptions.map((ov) => (
                <option key={ov} value={ov}>
                  Over {ov} (opens before ball 1)
                </option>
              ))}
            </select>
          </div>

          <div className="bucket-grid" role="radiogroup" aria-label="Predicted runs bucket">
            {BUCKETS.map((b) => (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={selectedBucket === b.id}
                className={`bucket-btn${selectedBucket === b.id ? ' selected' : ''}`}
                onClick={() => setSelectedBucket(b.id)}
              >
                {b.label}
                <span>{b.hint}</span>
              </button>
            ))}
          </div>

          {feedback && (
            <div className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}>
              {feedback.text}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || alreadyPredicted}
          >
            {alreadyPredicted
              ? `Prediction submitted for Over ${targetOver}`
              : submitting
              ? 'Submitting…'
              : `Predict ${selectedBucket} runs in Over ${targetOver}`}
          </button>
        </form>
      )}

      {myPredictions.length > 0 && (
        <div className="prediction-list">
          <div className="card-subtitle" style={{ fontWeight: 600 }}>
            Your Recent Predictions
          </div>
          {myPredictions.slice(0, 5).map((p) => (
            <div key={p.id} className="prediction-row">
              <span>
                Inn {p.innings} • Ov {p.over} → <strong className="tabular">{p.bucket}</strong>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                {p.status === 'scored' && (
                  <strong className="tabular" style={{ color: 'var(--accent-bright)' }}>
                    +{p.pointsAwarded} pts
                  </strong>
                )}
                <span className={`status-pill ${p.status}`}>{p.status}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

