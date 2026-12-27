export function InningsSummaryCard({ summary }) {
  if (!summary || !Array.isArray(summary.highlights) || summary.highlights.length === 0) {
    return null;
  }

  const displayInnings = ((Number(summary.innings) - 1) % 2) + 1;
  const teamLabel = summary.stats?.battingAbbr
    ? `${summary.stats.battingAbbr} Inn ${displayInnings}`
    : `Innings ${displayInnings}`;

  return (
    <section className="card cb-summary-card" aria-label={`Innings ${summary.innings} summary`}>
      <div className="cb-summary-header">
        <div className="cb-summary-title-row">
          <span className="cb-summary-badge">INNINGS SUMMARY</span>
          <span className="cb-summary-team">{teamLabel}</span>
        </div>
        <span
          className={`commentary-tag ${summary.generationStatus === 'ai' ? 'ai' : ''}`}
          title="Generated strictly from verified innings statistics"
        >
          {summary.generationStatus === 'ai' ? 'AI' : 'Auto'}
        </span>
      </div>

      <p className="cb-summary-headline">{summary.headline}</p>

      <ol className="cb-highlights-list">
        {summary.highlights.slice(0, 3).map((item, idx) => (
          <li key={idx} className="cb-highlight-item">
            <span className="cb-highlight-num tabular">{idx + 1}</span>
            <span>{item}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
