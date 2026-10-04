"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="container narrow">
      <section className="paper account-panel">
        <h1>Slotbook couldn’t load this page</h1>
        <p>Try again. If the problem persists, return to the room finder.</p>
        <button className="button primary" onClick={reset}>Try again</button>
      </section>
    </main>
  );
}
