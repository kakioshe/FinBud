const navItems = ["Summary", "Budget", "Transactions"];

export function Shell() {
  return (
    <div className="app-shell">
      <aside className="app-shell__sidebar">
        <div className="app-shell__brand">Family Finance</div>
        <nav aria-label="Primary">
          <ul className="app-shell__nav-list">
            {navItems.map((item) => (
              <li key={item}>
                <button className="app-shell__nav-button" type="button">
                  {item}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <main className="app-shell__main">
        <header className="page-header">
          <div>
            <p className="page-header__eyebrow">Current month</p>
            <h1>Summary</h1>
          </div>
          <button className="primary-button" type="button">
            Add transaction
          </button>
        </header>

        <section className="content-grid" aria-label="Summary preview">
          <article className="surface-card">
            <h2>Budget health</h2>
            <p className="metric-value">$0.00</p>
            <p className="muted-text">Scaffold placeholder for headline metrics.</p>
          </article>

          <article className="surface-card">
            <h2>Next steps</h2>
            <ul className="surface-card__list">
              <li>Create the first monthly budget.</li>
              <li>Add family members and categories.</li>
              <li>Start recording transactions.</li>
            </ul>
          </article>
        </section>
      </main>
    </div>
  );
}
