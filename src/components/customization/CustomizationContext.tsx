import { useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { initialCursorSettings, initialSidebarSettings, type CursorSettings, type SidebarSettings, type CustomizationContextValue } from "./CustomizationTypes";
import { CustomizationContext } from "./CustomizationContextValue";

//These keys identify the saved cursor and sidebar settings in local storage
const CURSOR_STORAGE_KEY = "trackroom.cursor.v1";
const SIDEBAR_STORAGE_KEY = "trackroom.teams.sidebar.v1";

//readStored merges saved settings over defaults and safely handles invalid data
function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

//CustomizationProvider owns the settings and shares them with the entire site
export function CustomizationProvider({ children }: PropsWithChildren) {
  //Initialize both setting groups from local storage when possible
  const [cursor, setCursor] = useState<CursorSettings>(() => readStored(CURSOR_STORAGE_KEY, initialCursorSettings));
  const [sidebar, setSidebar] = useState<SidebarSettings>(() => readStored(SIDEBAR_STORAGE_KEY, initialSidebarSettings));

  //Save cursor changes so they remain available after a page refresh
  useEffect(() => {
    try {
      localStorage.setItem(CURSOR_STORAGE_KEY, JSON.stringify(cursor));
    } catch {
      /* Ignore storage failures in private browsing or restricted environments. */
    }
  }, [cursor]);

  //Save sidebar changes independently from the cursor settings
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(sidebar));
    } catch {
      /* Ignore storage failures in private browsing or restricted environments. */
    }
  }, [sidebar]);

  //Memoize the shared value and provide type-safe update functions
  const value = useMemo<CustomizationContextValue>(() => ({
    cursor,
    sidebar,
    updateCursor: (key, value) => setCursor((current) => ({ ...current, [key]: value })),
    updateSidebar: (key, value) => setSidebar((current) => ({ ...current, [key]: value })),
  }), [cursor, sidebar]);

  //Make the current customization values available to all child components
  return <CustomizationContext.Provider value={value}>{children}</CustomizationContext.Provider>;
}
