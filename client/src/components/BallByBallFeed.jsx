import { useMemo, useState } from 'react';
import { getBallChipPresentation } from './RecentBalls.jsx';
import { EmptyState } from './EmptyState.jsx';

const COMMENTARY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'boundaries', label: '4s & 6s' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'extras', label: 'Extras' },
];

export function BallByBallFeed({ balls, commentaryBySeq }) {
  const [filter, setFilter] = useState('all');

  const overSummaries = useMemo(() => {
    const map = new Map();
    for (const ball of balls) {
      const key = `${ball.innings}-${ball.over}`;
      if (!map.has(key)) {
        map.set(key, {
          innings: ball.innings,
          over: ball.over,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          bowler: ball.bowler?.name,
          endScore: ball.score,
        });
      }
      const entry = map.get(key);
      entry.runs += Number(ball.totalRuns || 0);
      entry.wickets += ball.isWicket ? 1 : 0;
      entry.legalBalls += ball.isLegal ? 1 : 0;
      entry.endScore = ball.score;
    }
    return map;
  }, [balls]);

  const ordered = useMemo(() => {
    const filtered = balls.filter((b) => {
      if (filter === 'boundaries') return b.deliveryType === 'four' || b.deliveryType === 'six';
      if (filter === 'wickets') return b.isWicket;
      if (filter === 'extras') return Boolean(b.extrasType);
      return true;
    });
    return [...filtered].reverse();
  }, [balls, filter]);

  return (
    <section className="card card-flush" aria-label="Ball-by-ball commentary feed">
      <div className="cb-section-toolbar">
        <h2 className="cb-section-title">COMMENTARY</h2>
        <div className="filter-pills" role="tablist" aria-label="Filter commentary">
          {COMMENTARY_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`filter-pill${filter === f.id ? ' active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {ordered.length === 0 ? (
        <EmptyState
          title={filter === 'all' ? 'No deliveries recorded yet' : `No ${filter} recorded yet`}
          description={
            filter === 'all'
              ? 'Live balls from the simulator will stream here automatically.'
              : 'Try switching back to All deliveries.'
          }
        />
      ) : (
        <div className="ball-feed scrollable" role="feed" aria-live="polite">
          {ordered.map((ball) => {
            const chip = getBallChipPresentation(ball);
            const commentary = commentaryBySeq[ball.seq] || ball.commentary;
            const overDisplay = `${Math.max(0, ball.over - 1)}.${ball.ballInOver}`;
            const overSummary = overSummaries.get(`${ball.innings}-${ball.over}`);
            const showEndOfOverBanner =
              filter === 'all' &&
              ball.isLegal &&
              ball.ballInOver === 6 &&
              overSummary &&
              overSummary.legalBalls >= 6;

            return (
              <div key={ball.seq}>
                {showEndOfOverBanner && (
                  <div className="over-summary-banner" role="separator">
                    <div className="over-summary-left">
                      <span className="over-summary-num tabular">Over {ball.over}</span>
                      <span className="over-summary-runs">
                        Runs scored: <strong>{overSummary.runs}</strong>
                        {overSummary.wickets > 0 ? ` • ${overSummary.wickets} wkt` : ''}
                      </span>
                    </div>
                    <div className="over-summary-right tabular">
                      <span className="over-summary-bowler">{overSummary.bowler}</span>
                      <strong className="banner-score">
                        {ball.score?.battingTeam?.abbr} {ball.score?.runs}/{ball.score?.wickets}
                      </strong>
                    </div>
                  </div>
                )}

                <article
                  className={`ball-item${
                    ball.isWicket
                      ? ' is-wicket'
                      : ball.deliveryType === 'four' || ball.deliveryType === 'six'
                      ? ' is-boundary'
                      : ''
                  }`}
                >
                  <div className="ball-left-col">
                    <div className="ball-over-label tabular">{overDisplay}</div>
                    <span className={`ball-chip ball-chip-xs ${chip.className}`} aria-hidden="true">
                      {chip.label}
                    </span>
                  </div>

                  <div className="ball-right-col">
                    <div className="ball-detail-top">
                      <span className="ball-matchup">
                        {ball.bowler?.name} to {ball.batter?.name}
                      </span>
                      <span className="ball-outcome-tag">
                        {ball.isWicket
                          ? 'OUT'
                          : ball.deliveryType === 'four'
                          ? 'FOUR'
                          : ball.deliveryType === 'six'
                          ? 'SIX'
                          : ball.extrasType
                          ? ball.extrasType.replace('_', ' ').toUpperCase()
                          : ball.totalRuns === 0
                          ? 'no run'
                          : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`}
                      </span>
                    </div>

                    {commentary?.text ? (
                      <p className="ball-commentary">
                        {commentary.text}
                        <span
                          className={`commentary-tag ${commentary.generationStatus === 'ai' ? 'ai' : ''}`}
                          title="Generated commentary is separate from verified score data"
                        >
                          {commentary.generationStatus === 'ai' ? 'AI' : 'Auto'}
                        </span>
                      </p>
                    ) : (
                      <p className="ball-commentary cb-pending-comm">
                        Score: {ball.score?.battingTeam?.abbr} {ball.score?.runs}/{ball.score?.wickets} • Generating commentary…
                      </p>
                    )}
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
