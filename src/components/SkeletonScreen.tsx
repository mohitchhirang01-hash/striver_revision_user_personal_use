export function SkeletonScreen() {
  const rows = Array.from({ length: 7 }, (_, index) => index);

  return (
    <div className="skeleton-screen" role="status" aria-live="polite">
      <span className="skeleton-sr">Loading roadmap…</span>
      <div className="skeleton-header" aria-hidden="true">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-button" />
      </div>
      <div className="skeleton-rows" aria-hidden="true">
        {rows.map((row) => (
          <div className="skeleton-row" key={row}>
            <div className="skeleton skeleton-label" />
            <div className="skeleton-row-meta">
              <div className="skeleton skeleton-pill" />
              <div className="skeleton skeleton-plus" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
