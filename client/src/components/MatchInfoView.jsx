export function MatchInfoView({ match, squads }) {
  if (!match) return null;

  const history = [...(match.inningsSummary || [])].reverse();

  return (
    <section className="card" aria-label="Match information and squads">
      <div className="card-header">
        <div>
          <h2 className="card-title">Match Info & Squads</h2>
          <p className="card-subtitle">{match.title}</p>
        </div>
      </div>

      <div className="info-grid">
        <div className="stat-row">
          <span>Venue</span>
          <strong>{match.venue}</strong>
        </div>
        <div className="stat-row">
          <span>Format</span>
          <strong>
            {match.format} ({match.oversLimit} overs)
          </strong>
        </div>
        <div className="stat-row">
          <span>Status</span>
          <strong style={{ textTransform: 'capitalize' }}>{match.status.replace('_', ' ')}</strong>
        </div>
        <div className="stat-row">
          <span>Data Feed</span>
          <strong>{match.isSimulated ? 'Simulated Demo (Synthetic)' : 'Standard'}</strong>
        </div>
        <div className="stat-row">
          <span>Latest Sequence</span>
          <strong className="tabular">#{match.lastSeq || 0}</strong>
        </div>
      </div>

      {history.length > 0 && (
        <div style={{ marginTop: '1rem' }}>
          <h3 className="sub-section-title">Recent Innings History</h3>
          <div className="innings-history-list">
            {history.map((inn) => (
              <div key={inn.innings} className="stat-row">
                <span>
                  Inn {inn.displayInnings} • <strong>{inn.battingTeam?.name}</strong>
                </span>
                <span className="tabular">
                  <strong>
                    {inn.runs}/{inn.wickets}
                  </strong>{' '}
                  ({inn.overs} ov, RR {Number(inn.runRate || 0).toFixed(2)})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {squads && (
        <div className="squads-grid" style={{ marginTop: '1rem' }}>
          {[squads.batting, squads.bowling].filter(Boolean).map((team) => (
            <div key={team.abbr} className="squad-box">
              <h3 className="sub-section-title">
                {team.name} ({team.abbr})
              </h3>
              <ul className="squad-list">
                {(team.batters || []).map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

