import { useState } from 'react';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'scheduled', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

function formatMatchStatusLabel(match) {
  if (match.status === 'live') return 'LIVE';
  if (match.status === 'innings_break') return 'INNINGS BREAK';
  if (match.status === 'completed') return 'RESULT';
  return 'UPCOMING';
}

function getCardEquation(match) {
  if (match.status === 'scheduled') {
    return `${match.format} • ${match.oversLimit} overs fixture`;
  }
  if (match.target !== null && match.target !== undefined) {
    const needRuns = Math.max(0, match.target - match.runs);
    const ballsLeft = Math.max(0, match.oversLimit * 6 - (match.legalBalls || 0));
    if (needRuns === 0) return `${match.battingTeam.abbr} reached target`;
    return `${match.battingTeam.abbr} need ${needRuns} in ${ballsLeft}b (Target ${match.target})`;
  }
  return `CRR ${Number(match.runRate || 0).toFixed(2)} • Innings ${match.displayInnings || match.currentInnings}`;
}

export function MatchCardsStrip({ matches, activeMatchId, onSelectMatch }) {
  const [filter, setFilter] = useState('all');

  if (!Array.isArray(matches) || matches.length === 0) return null;

  const filtered =
    filter === 'all'
      ? matches
      : matches.filter((m) =>
          filter === 'live'
            ? m.status === 'live' || m.status === 'innings_break'
            : m.status === filter
        );

  const countBy = (id) =>
    id === 'all'
      ? matches.length
      : matches.filter((m) =>
          id === 'live' ? m.status === 'live' || m.status === 'innings_break' : m.status === id
        ).length;

  return (
    <section className="match-strip-section" aria-label="Featured matches">
      <div className="match-strip-header">
        <div className="filter-pills" role="tablist" aria-label="Filter matches by status">
          {STATUS_FILTERS.map((f) => {
            const count = countBy(f.id);
            if (f.id !== 'all' && count === 0) return null;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`filter-pill${filter === f.id ? ' active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                <span className="filter-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="match-cards-scroll scrollable" role="list">
        {filtered.map((m) => {
          const isActive = m.id === activeMatchId;
          const prevInn = (m.inningsSummary || [])
            .filter((s) => Number(s.innings) === Number(m.currentInnings) - 1)
            .slice(-1)[0];

          return (
            <button
              key={m.id}
              type="button"
              role="listitem"
              className={`fixture-card${isActive ? ' active' : ''}${m.status === 'live' ? ' is-live' : ''}`}
              onClick={() => onSelectMatch(m.id)}
              aria-pressed={isActive}
            >
              <div className="fixture-card-top">
                <span className={`fixture-status status-${m.status}`}>
                  {m.status === 'live' && <span className="live-dot" style={{ width: 6, height: 6 }} aria-hidden="true" />}
                  {formatMatchStatusLabel(m)}
                </span>
                <span className="fixture-meta">
                  {m.format} {m.isSimulated ? '• Demo' : ''}
                </span>
              </div>

              <div className="fixture-teams">
                <div className="fixture-team-row">
                  <span className="fixture-team-name">
                    <span className="fixture-abbr">{m.battingTeam.abbr}</span>
                    {m.battingTeam.name}
                  </span>
                  <span className="fixture-team-score tabular">
                    {m.status === 'scheduled' ? '—' : `${m.runs}/${m.wickets}`}
                    {m.status !== 'scheduled' && <small> ({m.overs})</small>}
                  </span>
                </div>

                <div className="fixture-team-row muted">
                  <span className="fixture-team-name">
                    <span className="fixture-abbr secondary">{m.bowlingTeam.abbr}</span>
                    {m.bowlingTeam.name}
                  </span>
                  <span className="fixture-team-score tabular">
                    {prevInn ? `${prevInn.runs}/${prevInn.wickets}` : m.status === 'scheduled' ? '—' : 'Yet to bat'}
                    {prevInn && <small> ({prevInn.overs})</small>}
                  </span>
                </div>
              </div>

              <div className="fixture-card-footer">{getCardEquation(m)}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

