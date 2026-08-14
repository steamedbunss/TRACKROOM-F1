//Falloff lists the available distance curves for sidebar movement
export type Falloff = "linear" | "smooth" | "sharp";

//CursorSettings stores every user-adjustable target cursor option
export type CursorSettings = {
  spinDuration: number;
  hideDefaultCursor: boolean;
  hoverDuration: number;
  parallaxOn: boolean;
  cursorColor: string;
  cursorColorOnTarget: string;
};

//SidebarSettings stores the visual and motion options for the teams sidebar
export type SidebarSettings = {
  accentColor: string;
  textColor: string;
  markerColor: string;
  proximityRadius: number;
  maxShift: number;
  falloff: Falloff;
  markerLength: number;
  markerGap: number;
  tickScale: number;
  scaleTick: boolean;
  itemGap: number;
  fontSize: number;
  smoothing: number;
  showIndex: boolean;
  showMarker: boolean;
};

//CustomizationContextValue describes the settings and update functions in context
export type CustomizationContextValue = {
  cursor: CursorSettings;
  sidebar: SidebarSettings;
  updateCursor: <K extends keyof CursorSettings>(key: K, value: CursorSettings[K]) => void;
  updateSidebar: <K extends keyof SidebarSettings>(key: K, value: SidebarSettings[K]) => void;
};

//initialCursorSettings provides the cursor values used before the user customizes them
export const initialCursorSettings: CursorSettings = {
  spinDuration: 2,
  hideDefaultCursor: true,
  hoverDuration: 0.2,
  parallaxOn: true,
  cursorColor: "#ffffff",
  cursorColorOnTarget: "#b497cf",
};

//initialSidebarSettings provides the default look and movement of the teams sidebar
export const initialSidebarSettings: SidebarSettings = {
  accentColor: "#4ea1ff",
  textColor: "#9bb7d4",
  markerColor: "#39536f",
  proximityRadius: 120,
  maxShift: 32,
  falloff: "smooth",
  markerLength: 60,
  markerGap: 0,
  tickScale: 0.5,
  scaleTick: true,
  itemGap: 24,
  fontSize: 0.95,
  smoothing: 100,
  showIndex: true,
  showMarker: true,
};
