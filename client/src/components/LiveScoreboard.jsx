import { MatchHeader } from './MatchHeader.jsx';

export function LiveScoreboard({ match, connectionState, lastBall, currentInningsCard }) {
  if (!match) return null;

  const previousInnings = (match.inningsSummary || [])
    .filter((inn) => Number(inn.innings) === Number(match.currentInnings) - 1)
    .slice(-1)[0];

  const needRuns =
    match.target !== null && match.target !== undefined
      ? Math.max(0, match.target - match.runs)
      : null;

  const ballsRemaining =
    match.target !== null && match.target !== undefined
      ? Math.max(0, match.oversLimit * 6 - (match.legalBalls || 0))
      : null;

  const requiredRunRate =
    needRuns !== null && ballsRemaining !== null && ballsRemaining > 0
      ? Number(((needRuns / ballsRemaining) * 6).toFixed(2))
      : null;

  const activeBatters = (currentInningsCard?.batting || []).filter((b) => !b.isOut).slice(-2);
  const currentBowler = lastBall?.bowler?.name
    ? (currentInningsCard?.bowling || []).find((bo) => bo.name === lastBall.bowler.name)
    : null;

  return (
    <section className="card hero-card" aria-label="Live scoreboard">
      <div className="cb-match-title-block">
        <h1 className="cb-match-heading">{match.title}</h1>
        <MatchHeader match={match} connectionState={connectionState} />
      </div>

      <div className="cb-score-summary">
        {previousInnings && (
          <div className="cb-prev-inn-line tabular">
            <span className="cb-prev-abbr">{previousInnings.battingTeam?.abbr}</span>{' '}
            <span>
              {previousInnings.runs}/{previousInnings.wickets} ({previousInnings.overs})
            </span>
          </div>
        )}

        <div className="cb-main-score-row">
          <div className="cb-active-score">
            <span className="cb-active-abbr">{match.battingTeam.abbr}</span>
            <span className="score-display tabular" data-testid="scoreboard-score">
              {match.runs}/{match.wickets}
            </span>
            <span className="score-overs tabular" data-testid="scoreboard-overs">
              ({match.overs} ov)
            </span>
          </div>

          <div className="cb-rates-inline tabular">
            <span>
              CRR: <strong data-testid="scoreboard-rr">{Number(match.runRate || 0).toFixed(2)}</strong>
            </span>
            {requiredRunRate !== null && (
              <span>
                REQ: <strong data-testid="scoreboard-rrr">{requiredRunRate.toFixed(2)}</strong>
              </span>
            )}
            {match.target !== null && match.target !== undefined && (
              <span>
                TGT: <strong>{match.target}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="cb-status-line">
          {needRuns !== null ? (
            needRuns > 0 ? (
              <>
                {match.battingTeam.name} need {needRuns} run{needRuns === 1 ? '' : 's'} in{' '}
                {ballsRemaining} ball{ballsRemaining === 1 ? '' : 's'}
              </>
            ) : (
              <span style={{ color: 'var(--cb-green)' }}>
                {match.battingTeam.name} reached the target
              </span>
            )
          ) : match.status === 'live' ? (
            <>{match.battingTeam.name} batting • Innings {match.displayInnings || match.currentInnings}</>
          ) : (
            <span style={{ color: 'var(--text-link)' }}>
              {match.format} • {match.oversLimit} overs fixture
            </span>
          )}
        </div>
      </div>

      {/* Classic Cricbuzz mini live Batter & Bowler table directly inside the summary */}
      {(activeBatters.length > 0 || currentBowler) && (
        <div className="cb-mini-table-wrap">
          {activeBatters.length > 0 && (
            <table className="cb-mini-table" aria-label="Batters at the crease">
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
                {activeBatters.map((b) => (
                  <tr key={b.name}>
                    <td className="cb-player-link">
                      {b.name}
                      {lastBall?.batter?.name === b.name ? '*' : ''}
                    </td>
                    <td className="num tabular bold">{b.runs}</td>
                    <td className="num tabular">{b.balls}</td>
                    <td className="num tabular">{b.fours}</td>
                    <td className="num tabular">{b.sixes}</td>
                    <td className="num tabular">{Number(b.strikeRate || 0).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {currentBowler && (
            <table className="cb-mini-table" aria-label="Current bowler">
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
                <tr>
                  <td className="cb-player-link">{currentBowler.name}*</td>
                  <td className="num tabular">{currentBowler.overs}</td>
                  <td className="num tabular">{currentBowler.maidens}</td>
                  <td className="num tabular">{currentBowler.runs}</td>
                  <td className="num tabular bold">{currentBowler.wickets}</td>
                  <td className="num tabular">{Number(currentBowler.economy || 0).toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
