import { getBallChipPresentation } from './RecentBalls.jsx';
import { LoadingState } from './LoadingState.jsx';
import { EmptyState } from './EmptyState.jsx';

export function OversSummaryView({ oversData, loading, error, onRetry }) {
  const overs = oversData?.overs || [];

  if (loading && overs.length === 0) {
    return (
      <section className="card">
        <LoadingState label="Loading over-by-over summary…" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="card">
        <div className="alert alert-error">{error}</div>
        {onRetry && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Retry
          </button>
        )}
      </section>
    );
  }

  if (overs.length === 0) {
    return (
      <section className="card">
        <EmptyState
          title="No overs recorded yet"
          description="Each over summary and its delivery pills will appear here as play progresses."
        />
      </section>
    );
  }

  return (
    <section className="card" aria-label="Over-by-over summary">
      <div className="card-header">
        <div>
          <h2 className="card-title">Overs Summary</h2>
          <p className="card-subtitle">Sequential over breakdown, newest first</p>
        </div>
        <span className="card-subtitle tabular">{overs.length} overs</span>
      </div>

      <div className="overs-list">
        {overs.map((ov) => (
          <article key={`${ov.innings}-${ov.over}`} className="over-row-card">
            <div className="over-row-left">
              <div className="over-badge tabular">Ov {ov.over}</div>
              <div className="over-meta-text">
                <strong>{ov.runs} run{ov.runs === 1 ? '' : 's'}</strong>
                {ov.wickets > 0 && (
                  <span className="over-wkt-tag">
                    {ov.wickets} wkt{ov.wickets === 1 ? '' : 's'}
                  </span>
                )}
                <div className="card-subtitle">
                  {ov.bowler} • Inn {((ov.innings - 1) % 2) + 1}
                  {!ov.isCompleted ? ' (in progress)' : ''}
                </div>
              </div>
            </div>

            <div className="over-row-right">
              <div className="over-balls-inline scrollable">
                {ov.deliveries.map((d) => {
                  const chip = getBallChipPresentation(d);
                  return (
                    <span
                      key={d.seq}
                      className={`ball-chip ball-chip-sm ${chip.className}`}
                      title={chip.ariaLabel}
                      aria-label={chip.ariaLabel}
                    >
                      {chip.label}
                    </span>
                  );
                })}
              </div>
              {ov.endScore && (
                <div className="over-end-score tabular">
                  {ov.endScore.battingTeam?.abbr} {ov.endScore.runs}/{ov.endScore.wickets}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

