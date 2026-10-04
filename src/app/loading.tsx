export default function Loading() {
  return (
    <main id="main" className="container content-page" aria-busy="true">
      <div className="loading-title" aria-hidden="true" />
      <div className="loading-body paper" role="status">Loading Slotbook…</div>
    </main>
  );
}
