// Link lets us navigate without a full browser refresh
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

// View is the union of page ids used to highlight the active nav item
import type { View } from "../../types/f1";
import { CustomizationPanel } from "../customization/CustomizationPanel";

// TopBar is the site header. It receives the current view so the matching
// nav link can get the is-active class.
export function TopBar({ view }: { view: View }) {
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const customizerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!customizerRef.current?.contains(event.target as Node)) setCustomizerOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCustomizerOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header className="topbar">
      {/* Brand lockup links home and doubles as the logo / wordmark */}
      <Link className="brand-lockup" to="/" aria-label="Trackroom home">
        <span className="brand-symbol">TR</span>
        <span>
          <strong>TRACKROOM</strong>
          <small>F1 FAN INTELLIGENCE</small>
        </span>
      </Link>

      <div className="topbar-right">
        {/* Primary nav: Track Hub, Teams, Archive, SIM. Active link depends on view. */}
        <nav className="main-nav" aria-label="Primary navigation">
          <Link className={view === "track" ? "is-active" : ""} to="/">
            Track Hub <span>01</span>
          </Link>
          <Link className={view === "teams" ? "is-active" : ""} to="/teams">
            Teams & Cars <span>02</span>
          </Link>
          <Link className={view === "seasons" ? "is-active" : ""} to="/seasons">
            Archive <span>03</span>
          </Link>
          <Link className={view === "sim" ? "is-active" : ""} to="/sim">
            SIM <span>04</span>
          </Link>
        </nav>

        <div ref={customizerRef} className="global-customizer">
          <button
            type="button"
            className={`topbar-customize${customizerOpen ? " is-open" : ""}`}
            aria-expanded={customizerOpen}
            aria-controls="global-customizer-panel"
            onClick={() => setCustomizerOpen((open) => !open)}
          >
            Customize <span aria-hidden="true">{customizerOpen ? "−" : "+"}</span>
          </button>
          {customizerOpen ? <div id="global-customizer-panel"><CustomizationPanel /></div> : null}
        </div>
      </div>
    </header>
  );
}
