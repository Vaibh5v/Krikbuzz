export function ErrorState({ message = 'Something went wrong.', onRetry }) {
  return (
    <div className="state-box" role="alert">
      <div className="alert alert-error">{message}</div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

