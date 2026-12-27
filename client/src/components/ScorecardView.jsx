import { useState, useEffect } from 'react';
import { LoadingState } from './LoadingState.jsx';
import { EmptyState } from './EmptyState.jsx';

export function ScorecardView({ scorecard, loading, error, onRetry }) {
  const inningsList = scorecard?.innings || [];
  const [selectedInnings, setSelectedInnings] = useState(inningsList[0]?.innings ?? null);

  useEffect(() => {
    if (inningsList.length > 0 && !inningsList.some((i) => i.innings === selectedInnings)) {
      setSelectedInnings(inningsList[0].innings);
    }
  }, [inningsList, selectedInnings]);

  if (loading && inningsList.length === 0) {
    return (
      <section className="card">
        <LoadingState label="Loading innings scorecard…" />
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

  if (inningsList.length === 0) {
    return (
      <section className="card">
        <EmptyState
          title="No scorecard data recorded yet"
          description="Batting and bowling tables populate automatically once deliveries are bowled."
        />
      </section>
    );
  }

  const active = inningsList.find((i) => i.innings === selectedInnings) || inningsList[0];

  return (
    <section className="card" aria-label="Full match scorecard">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 className="card-title">Scorecard</h2>
          <p className="card-subtitle">Aggregated directly from persisted deliveries</p>
        </div>

        <div className="innings-switcher" role="tablist" aria-label="Select innings">
          {inningsList.map((inn) => (
            <button
              key={inn.innings}
              type="button"
              role="tab"
              aria-selected={inn.innings === active.innings}
              className={`filter-pill${inn.innings === active.innings ? ' active' : ''}`}
              onClick={() => setSelectedInnings(inn.innings)}
            >
              {inn.battingTeam?.abbr || `Inn ${inn.innings}`} {inn.runs}/{inn.wickets}
              <span className="filter-count">Inn {inn.displayInnings}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="scorecard-inn-banner">
        <strong>
          {active.battingTeam?.name || 'Batting Team'} Innings ({active.overs} ov)
        </strong>
        <span className="tabular score-banner-total">
          {active.runs}/{active.wickets} <small>CRR {Number(active.runRate || 0).toFixed(2)}</small>
        </span>
      </div>

      {/* Batting Table */}
      <div className="table-scroll scrollable">
        <table className="stats-table">
          <thead>
            <tr>
              <th>Batter</th>
              <th className="num">R</th>
              <th className="num">B</th>
              <th className="num">4s</th>
              <th className="num">6s</th>
              <th className="num">SR</th>
            </tr>
          </thead>
          <tbody>
            {active.batting.map((b) => (
              <tr key={b.name}>
                <td>
                  <div className="player-name-cell">
                    <span className={b.isOut ? '' : 'batter-not-out'}>
                      {b.name}
                      {!b.isOut ? '*' : ''}
                    </span>
                    <span className="dismissal-text">{b.dismissal}</span>
                  </div>
                </td>
                <td className="num tabular strong-num">{b.runs}</td>
                <td className="num tabular">{b.balls}</td>
                <td className="num tabular">{b.fours}</td>
                <td className="num tabular">{b.sixes}</td>
                <td className="num tabular">{Number(b.strikeRate || 0).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="scorecard-summary-rows">
        <div className="summary-line">
          <span>Extras</span>
          <span className="tabular">
            <strong>{active.extras.total}</strong>{' '}
            <small className="muted-inline">
              (wd {active.extras.wides}, nb {active.extras.noBalls}, b {active.extras.byes}, lb {active.extras.legByes})
            </small>
          </span>
        </div>
        <div className="summary-line total-line">
          <span>Total</span>
          <span className="tabular">
            <strong>
              {active.runs}/{active.wickets}
            </strong>{' '}
            <small className="muted-inline">({active.overs} overs)</small>
          </span>
        </div>
      </div>

      {/* Fall of Wickets */}
      {active.fallOfWickets?.length > 0 && (
        <div className="fow-section">
          <h3 className="sub-section-title">Fall of Wickets</h3>
          <div className="fow-list">
            {active.fallOfWickets.map((w) => (
              <span key={w.seq} className="fow-chip tabular">
                {w.score}-{w.wicketNumber} ({w.batter}, {w.over})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Bowling Table */}
      <h3 className="sub-section-title" style={{ marginTop: '1.1rem' }}>
        Bowling
      </h3>
      <div className="table-scroll scrollable">
        <table className="stats-table">
          <thead>
            <tr>
              <th>Bowler</th>
              <th className="num">O</th>
              <th className="num">M</th>
              <th className="num">R</th>
              <th className="num">W</th>
              <th className="num">ECO</th>
            </tr>
          </thead>
          <tbody>
            {active.bowling.map((bo) => (
              <tr key={bo.name}>
                <td>{bo.name}</td>
                <td className="num tabular">{bo.overs}</td>
                <td className="num tabular">{bo.maidens}</td>
                <td className="num tabular">{bo.runs}</td>
                <td className="num tabular strong-num">{bo.wickets}</td>
                <td className="num tabular">{Number(bo.economy || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

