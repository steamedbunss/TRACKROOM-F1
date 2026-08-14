import { useCustomization } from "./useCustomization";

//CustomizationPanel displays controls for changing the cursor and teams sidebar
export function CustomizationPanel() {
  //Read the current settings and their update functions from shared context
  const { cursor, sidebar, updateCursor, updateSidebar } = useCustomization();

  return (
    <div className="global-customizer-panel" data-allow-scroll="true">
      {/* This group contains every target cursor setting */}
      <fieldset>
        <legend>Target cursor</legend>
        <label>
          <span>Spin duration <output>{cursor.spinDuration.toFixed(1)}s</output></span>
          <input type="range" min="0.5" max="8" step="0.1" value={cursor.spinDuration} onChange={(event) => updateCursor("spinDuration", Number(event.target.value))} />
        </label>
        <label>
          <span>Hover duration <output>{cursor.hoverDuration.toFixed(2)}s</output></span>
          <input type="range" min="0.05" max="1" step="0.05" value={cursor.hoverDuration} onChange={(event) => updateCursor("hoverDuration", Number(event.target.value))} />
        </label>
        <label>
          <span>Cursor color</span>
          <input type="color" value={cursor.cursorColor} onChange={(event) => updateCursor("cursorColor", event.target.value)} />
        </label>
        <label>
          <span>Target color</span>
          <input type="color" value={cursor.cursorColorOnTarget} onChange={(event) => updateCursor("cursorColorOnTarget", event.target.value)} />
        </label>
        <label className="customizer-check"><input type="checkbox" checked={cursor.hideDefaultCursor} onChange={(event) => updateCursor("hideDefaultCursor", event.target.checked)} /><span>Hide default cursor</span></label>
        <label className="customizer-check"><input type="checkbox" checked={cursor.parallaxOn} onChange={(event) => updateCursor("parallaxOn", event.target.checked)} /><span>Enable parallax</span></label>
      </fieldset>

      {/* This group contains every interactive teams sidebar setting */}
      <fieldset>
        <legend>Teams sidebar</legend>
        <label><span>Accent</span><input type="color" value={sidebar.accentColor} onChange={(event) => updateSidebar("accentColor", event.target.value)} /></label>
        <label><span>Text</span><input type="color" value={sidebar.textColor} onChange={(event) => updateSidebar("textColor", event.target.value)} /></label>
        <label><span>Marker</span><input type="color" value={sidebar.markerColor} onChange={(event) => updateSidebar("markerColor", event.target.value)} /></label>
        <label><span>Proximity <output>{sidebar.proximityRadius}px</output></span><input type="range" min="40" max="260" step="10" value={sidebar.proximityRadius} onChange={(event) => updateSidebar("proximityRadius", Number(event.target.value))} /></label>
        <label><span>Max shift <output>{sidebar.maxShift}px</output></span><input type="range" min="0" max="80" step="2" value={sidebar.maxShift} onChange={(event) => updateSidebar("maxShift", Number(event.target.value))} /></label>
        <label><span>Marker length <output>{sidebar.markerLength}px</output></span><input type="range" min="20" max="120" step="5" value={sidebar.markerLength} onChange={(event) => updateSidebar("markerLength", Number(event.target.value))} /></label>
        <label><span>Item gap <output>{sidebar.itemGap}px</output></span><input type="range" min="8" max="54" step="2" value={sidebar.itemGap} onChange={(event) => updateSidebar("itemGap", Number(event.target.value))} /></label>
        <label><span>Font size <output>{sidebar.fontSize.toFixed(2)}rem</output></span><input type="range" min="0.7" max="1.5" step="0.05" value={sidebar.fontSize} onChange={(event) => updateSidebar("fontSize", Number(event.target.value))} /></label>
        <label><span>Smoothing <output>{sidebar.smoothing}ms</output></span><input type="range" min="20" max="300" step="10" value={sidebar.smoothing} onChange={(event) => updateSidebar("smoothing", Number(event.target.value))} /></label>
        <label><span>Falloff</span><select value={sidebar.falloff} onChange={(event) => updateSidebar("falloff", event.target.value as typeof sidebar.falloff)}><option value="linear">Linear</option><option value="smooth">Smooth</option><option value="sharp">Sharp</option></select></label>
        <label className="customizer-check"><input type="checkbox" checked={sidebar.showIndex} onChange={(event) => updateSidebar("showIndex", event.target.checked)} /><span>Show index</span></label>
        <label className="customizer-check"><input type="checkbox" checked={sidebar.showMarker} onChange={(event) => updateSidebar("showMarker", event.target.checked)} /><span>Show markers</span></label>
        <label className="customizer-check"><input type="checkbox" checked={sidebar.scaleTick} onChange={(event) => updateSidebar("scaleTick", event.target.checked)} /><span>Scale ticks</span></label>
      </fieldset>
    </div>
  );
}
