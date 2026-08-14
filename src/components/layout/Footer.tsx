// Footer is the small strip at the bottom of non-track pages.
// It shows branding on the left, and (on Archive) an unofficial disclaimer on the right.
import type { View } from "../../types/f1";

export function Footer({ view }: { view: View }) {
  return (
    <footer className="site-footer">
      {/* Left side: product name plus a short tagline */}
      <div>
        <strong>TRACKROOM</strong>
        <span>Built for the curious side of the grid.</span>
      </div>

      {/* Right side: Archive-only disclaimer */}
      <div className="footer-disclaimer">
        {view === "seasons" ? (
          <>
            <strong>DISCLAIMER</strong>
            <span>
              Trackroom is an unofficial fan project and is not affiliated with Formula 1, the FIA, or any constructors or drivers.
              Championship figures are sourced from F1DB and may be incomplete.
            </span>
          </>
        ) : null}
      </div>
    </footer>
  );
}
