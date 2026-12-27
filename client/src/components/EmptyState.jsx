export function EmptyState({ title = 'Nothing here yet', description }) {
  return (
    <div className="state-box">
      <strong style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
        {title}
      </strong>
      {description && <span>{description}</span>}
    </div>
  );
}

