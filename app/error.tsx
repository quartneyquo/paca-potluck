"use client";
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <main className="wrap panel">
      <h1>Couldn’t load the table</h1>
      <button onClick={reset} className="btn red">
        Try again
      </button>
    </main>
  );
}
