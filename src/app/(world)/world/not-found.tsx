import Link from "next/link";

// A link that leads nowhere: a plain message and one big button back, never a bare technical screen.
export default function WorldNotFound() {
  return (
    <main className="wm">
      <h1 className="w-play">This page is not here</h1>
      <p>The link may be old or typed wrong. Nothing is lost. Go back to your town and pick a place from the menu.</p>
      <div className="wm-do">
        <Link className="wm-btn" href="/world">
          Go to your town
        </Link>
      </div>
    </main>
  );
}
