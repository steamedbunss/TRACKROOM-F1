// StrictMode helps catch common React mistakes during development
import { StrictMode } from "react";

// createRoot is the modern React 18 entry point for mounting into the DOM
import { createRoot } from "react-dom/client";

// BrowserRouter enables client-side routing (URLs without full page reloads)
import { BrowserRouter } from "react-router-dom";

// App holds the route tree for every page in Trackroom
import App from "./App";

// Global stylesheet so brand colors, layout, and typography load with the app
import "./index.css";

// Find the #root div in index.html and mount the React tree there.
// The ! tells TypeScript we know the element exists at startup.
createRoot(document.getElementById("root")!).render(
  // StrictMode wraps the tree so React double-checks effects in development
  <StrictMode>
    {/* BrowserRouter must wrap App so every page can use Link, Routes, and location */}
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
