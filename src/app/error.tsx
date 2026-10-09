"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="container narrow">
      <section className="paper account-panel">
        <h1>Couldn’t load this page</h1>
        <button className="button primary" onClick={reset}>Try again</button>
      </section>
    </main>
  );
}
