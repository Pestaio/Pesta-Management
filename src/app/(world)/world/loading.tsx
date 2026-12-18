// Shown at once while a World page reads its data, so a slow voice console never leaves a white screen.
export default function WorldLoading() {
  return (
    <div className="wm wm-wait" role="status" aria-live="polite">
      <span className="wm-dot" aria-hidden="true" />
      <p>Loading…</p>
    </div>
  );
}
