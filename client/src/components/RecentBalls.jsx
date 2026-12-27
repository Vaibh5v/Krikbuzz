export function getBallChipPresentation(ball) {
  switch (ball.deliveryType) {
    case 'dot':
      return { label: '•', className: 'dot', ariaLabel: 'Dot ball' };
    case 'four':
      return { label: '4', className: 'four', ariaLabel: 'Four runs' };
    case 'six':
      return { label: '6', className: 'six', ariaLabel: 'Six runs' };
    case 'wicket':
      return { label: 'W', className: 'wicket', ariaLabel: 'Wicket' };
    case 'wide':
      return { label: `${ball.extras}Wd`, className: 'extra', ariaLabel: `Wide, ${ball.extras} extra` };
    case 'no_ball':
      return { label: `${ball.totalRuns}Nb`, className: 'extra', ariaLabel: `No ball, ${ball.totalRuns} total runs` };
    case 'bye':
      return { label: `${ball.extras}B`, className: 'extra', ariaLabel: `${ball.extras} bye` };
    case 'leg_bye':
      return { label: `${ball.extras}Lb`, className: 'extra', ariaLabel: `${ball.extras} leg bye` };
    default:
      return {
        label: String(ball.totalRuns ?? 0),
        className: 'run',
        ariaLabel: `${ball.totalRuns} runs`,
      };
  }
}

export function RecentBalls({ balls }) {
  const recent = balls.slice(-14);

  return (
    <section className="card cb-recent-card" aria-label="Recent deliveries">
      <div className="cb-recent-inline">
        <span className="cb-recent-label">Recent:</span>
        {recent.length === 0 ? (
          <span className="card-subtitle">Waiting for deliveries…</span>
        ) : (
          <div className="recent-balls-row scrollable" role="list">
            {recent.map((ball) => {
              const chip = getBallChipPresentation(ball);
              return (
                <div
                  key={ball.seq}
                  role="listitem"
                  className={`ball-chip ball-chip-sm ${chip.className}`}
                  title={`Seq #${ball.seq} • Over ${Math.max(0, ball.over - 1)}.${ball.ballInOver} • ${chip.ariaLabel}`}
                  aria-label={`Ball ${ball.seq}: ${chip.ariaLabel}`}
                >
                  {chip.label}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
