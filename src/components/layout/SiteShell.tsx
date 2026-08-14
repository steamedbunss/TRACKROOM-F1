// Outlet renders the matched child route. useLocation tells us the current path.
import { Outlet, useLocation } from "react-router-dom";

// pageTitle maps a view id to the short label shown in the page kicker
import { pageTitle } from "../../lib/api/f1Data";

// View is "track" | "teams" | "seasons" | "sim"
import type { View } from "../../types/f1";

// Persistent chrome pieces that stay mounted while pages swap underneath
import { Footer } from "./Footer";
import { TopBar } from "./TopBar";
import TargetCursor from "../cursor/TargetCursor";
import { useCustomization } from "../customization/useCustomization";

// Convert a URL pathname into the View id used by TopBar and conditional chrome.
function viewFromPath(pathname: string): View {
  if (pathname.startsWith("/teams")) return "teams";
  if (pathname.startsWith("/seasons")) return "seasons";
  if (pathname.startsWith("/sim")) return "sim";
  return "track";
}

// Persistent chrome: TopBar stays mounted across route changes.
// Track + SIM hide the kicker and footer for a full-bleed look.
export function SiteShell() {
  const { pathname } = useLocation();
  const view = viewFromPath(pathname);
  const fullBleed = view === "track" || view === "sim";
  const { cursor } = useCustomization();

  return (
    <div className={`site-shell ${fullBleed ? "site-shell--track" : ""} ${view === "sim" ? "site-shell--sim" : ""}`}>
      <TargetCursor settings={cursor} />
      <TopBar view={view} />

      {!fullBleed && (
        <div className="page-kicker">
          <span>{pageTitle(view)}</span>
          <i />
          <span>THE 2026 GRID, IN MOTION</span>
        </div>
      )}

      <Outlet />

      {!fullBleed && <Footer view={view} />}
    </div>
  );
}
