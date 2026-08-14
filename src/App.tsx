// Route helpers: Routes lists pages, Route maps a path, Navigate redirects unknown URLs
import { Navigate, Route, Routes } from "react-router-dom";

// Shared preferences power the global cursor and navbar customization panel.
import { CustomizationProvider } from "./components/customization/CustomizationContext";

// SiteShell is the persistent chrome (top bar, optional footer) around every page
import { SiteShell } from "./components/layout/SiteShell";

// Page components for the main sections of the site
import SeasonsPage from "./pages/SeasonsPage";
import SimPage from "./pages/SimPage";
import TeamsPage from "./pages/TeamsPage";
import TrackPage from "./pages/TrackPage";

// App is the top-level router. It does not render page chrome itself;
// SiteShell wraps child routes so the top bar stays mounted across navigation.
export default function App() {
  return (
    <CustomizationProvider>
      <Routes>
        {/* Shared layout route: TopBar / Outlet / Footer stay consistent */}
        <Route element={<SiteShell />}>
          {/* index = "/" : the interactive Track Hub landing */}
          <Route index element={<TrackPage />} />

          {/* Teams grid / viewpoint pages */}
          <Route path="teams" element={<TeamsPage />} />

          {/* Historical season archive */}
          <Route path="seasons" element={<SeasonsPage />} />

          {/* Arcade flying-lap simulator */}
          <Route path="sim" element={<SimPage />} />

          {/* Any unknown path sends the user back home without adding history junk */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </CustomizationProvider>
  );
}
