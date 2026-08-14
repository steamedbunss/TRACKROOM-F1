// React hooks and CSSProperties for team color CSS variables
import { useMemo, useState, type CSSProperties } from "react";

// Fallback avatar when a driver has no photo
import { DriverAvatar } from "../components/ui/DriverAvatar";

// Sticky line sidebar that highlights the active team viewpoint
import LineSidebar from "../components/scroll/LineSidebar";

// Pixel dissolve transition between headshot and achievements
import PixelTransition from "../components/scroll/PixelTransition";

// Snaps scroll so each team section feels like a full "viewpoint"
import { useViewpointSnap } from "../components/scroll/useViewpointSnap";

// Bundled team / driver roster data
import { f1Data } from "../lib/api/f1Data";

// Shared types for a roster driver and a constructor team
import type { RosterDriver, Team } from "../types/f1";
import { useCustomization } from "../components/customization/useCustomization";

// Achievement panel shown after the pixel transition flips past the headshot
function DriverAchievementContent({ driver }: { driver: RosterDriver }) {
  return (
    <div className="team-driver-achievements">
      <div className="team-driver-achievements-heading">
        <span>ACHIEVEMENTS</span>
        <strong>#{driver.number} / {driver.short}</strong>
      </div>
      <div className="team-driver-achievement-list">
        {/* One row per achievement key/label/value from the roster data */}
        {driver.achievements.map((achievement) => (
          <span key={achievement.key}>
            <small>{achievement.label}</small>
            <strong>{achievement.value}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

// Pixel card: front = headshot (or avatar), back = achievements.
// Hover / click dissolves between the two using the team's brand color.
function DriverPixelCard({ team, driver }: { team: Team; driver: RosterDriver }) {
  // Prefer Wikipedia portrait when present, otherwise the OpenF1 headshot
  const portrait = driver.wiki?.image ?? driver.headshot;

  return (
    <PixelTransition
      firstContent={(
        <div className="team-driver-headshot">
          {portrait ? (
            <img
              className={driver.wiki?.image ? "team-driver-wikipedia-photo" : undefined}
              src={portrait}
              alt={`${driver.name} profile portrait`}
              loading="lazy"
            />
          ) : (
            // No photo available - show initials avatar tinted with team color
            <DriverAvatar team={team} initials={driver.initials} name={driver.name} />
          )}
        </div>
      )}
      secondContent={<DriverAchievementContent driver={driver} />}
      gridSize={9}
      pixelColor={team.color}
      animationStepDuration={0.45}
      once={false}
      aspectRatio="125%"
      className="team-driver-pixel-card"
    />
  );
}

// Text detail card under the pixel headshot: bio, points, country, wiki link
function DriverDetailCard({ driver }: { driver: RosterDriver }) {
  // Use the Wikipedia extract when we have one, otherwise a short generic line
  const biography = driver.wiki?.extract ?? `${driver.name} competes in Formula One.`;

  return (
    <article className="team-driver-detail-card">
      <div className="team-driver-detail-heading">
        <strong>{driver.name}</strong>
      </div>
      <p>{biography}</p>
      <div className="team-driver-detail-meta">
        <span><small>DRIVER PTS</small><strong>{driver.points}</strong></span>
        <span><small>POSITION</small><strong>{driver.tag}</strong></span>
        <span><small>COUNTRY</small><strong>{driver.country}</strong></span>
      </div>
      {/* Only render the external profile link when Wikipedia gave us a URL */}
      {driver.wiki?.url ? <a href={driver.wiki.url} target="_blank" rel="noreferrer">Read full profile ↗</a> : null}
    </article>
  );
}

// One full-viewport "viewpoint" for a single team: panel, drivers, chassis article
function TeamViewpoint({ team, index }: { team: Team; index: number }) {
  // CSS variables paint team color, secondary accent, and optional car wash image
  const viewpointStyle = {
    "--team-color": team.color,
    "--team-secondary": team.secondary,
    "--team-image": team.wiki?.image ? `url(${team.wiki.image})` : "none",
  } as CSSProperties;

  return (
    <section
      id={`team-viewpoint-${team.id}`}
      className="team-viewpoint"
      data-viewpoint-index={index}
      style={viewpointStyle}
      aria-labelledby={`team-viewpoint-title-${team.id}`}
    >
      {/* Soft color wash behind the content, decorative only */}
      <div className="team-viewpoint-wash" aria-hidden="true" />

      {/* Team identity panel: name, chassis/engine, constructor stats */}
      <div className="team-viewpoint-team-panel">
        <span className="team-viewpoint-panel-label">CONSTRUCTOR / {team.shortName}</span>
        <h2 id={`team-viewpoint-title-${team.id}`}>{team.name}</h2>
        <p>{team.chassis} / {team.engine}</p>
        <div className="team-viewpoint-team-stats">
          <span><small>CONSTRUCTOR PTS</small><strong>{team.points}</strong></span>
          <span><small>GRID POSITION</small><strong>P{team.position}</strong></span>
          <span><small>MINIMUM WEIGHT</small><strong>{team.weight}</strong></span>
        </div>
      </div>

      {/* Two columns - one per roster driver - with pixel card + detail card */}
      <div className="team-viewpoint-driver-grid">
        {team.drivers.map((driver) => (
          <div className="team-viewpoint-driver-column" key={driver.id}>
            <DriverPixelCard team={team} driver={driver} />
            <DriverDetailCard driver={driver} />
          </div>
        ))}
      </div>

      {/* Chassis deep-dive: media, copy, specs, and source attribution */}
      <article className="team-viewpoint-chassis-panel">
        <div className="team-viewpoint-chassis-heading">
          <span>CHASSIS / {team.shortName}</span>
          <strong>{team.chassis}</strong>
          <small>{team.engine}</small>
        </div>

        <div className="team-viewpoint-chassis-media">
          {team.wiki?.image ? <img src={team.wiki.image} alt={`${team.name} ${team.chassis}`} loading="lazy" /> : null}
        </div>

        <div className="team-viewpoint-chassis-copy">
          <span className="team-viewpoint-panel-label">CAR / DETAILED INFORMATION</span>
          <p>{team.wiki?.extract ?? `${team.chassis} is the current Formula One chassis for ${team.name}.`}</p>
        </div>

        <div className="team-viewpoint-chassis-specs">
          <span><small>ENGINE</small><strong>{team.engine}</strong></span>
          <span><small>MINIMUM WEIGHT</small><strong>{team.weight}</strong></span>
          <span><small>CONSTRUCTOR</small><strong>{team.shortName}</strong></span>
        </div>

        {team.wiki?.url ? <a className="team-viewpoint-source" href={team.wiki.url} target="_blank" rel="noreferrer">Source: {team.wiki.attribution ?? "Wikipedia"} ↗</a> : null}
      </article>

      <span className="team-viewpoint-scroll-hint">Scroll · next viewpoint ↓</span>
    </section>
  );
}

// TeamsPage: scroll-snap team viewpoints with a customizable line sidebar
export default function TeamsPage() {
  // Sort teams by points (highest first) once. Empty deps means this never recomputes.
  const teams = useMemo(() => [...f1Data.teams].sort((a, b) => b.points - a.points), []);

  // Which viewpoint index is currently active / highlighted in the sidebar
  const [activeIndex, setActiveIndex] = useState(0);

  // Sidebar settings are shared with the persistent navbar customizer.
  const { sidebar } = useCustomization();

  // Labels shown in the line sidebar, e.g. "P1 / McLaren"
  const viewpointItems = teams.map((team, index) => `P${index + 1} / ${team.name}`);

  // Wire scroll-snap so scrolling the page updates activeIndex (and vice versa)
  useViewpointSnap({
    sectionSelector: ".team-viewpoint",
    activeIndex,
    onIndexChange: setActiveIndex,
  });

  // Jump to a viewpoint when the user clicks a sidebar item.
  // Clamps the index, updates state, then smooth-scrolls with a top offset for the header.
  const scrollToViewpoint = (index: number) => {
    const next = Math.max(0, Math.min(teams.length - 1, index));
    setActiveIndex(next);

    const el = document.getElementById(`team-viewpoint-${teams[next]?.id}`);
    if (!el) return;

    // Account for the sticky top bar (~88px) so the section title is not hidden
    const top =
      el.getBoundingClientRect().top +
      (window.scrollY || document.documentElement.scrollTop || 0) -
      88;

    window.scrollTo({
      top: Math.max(0, top),
      // Respect reduced-motion: jump instantly instead of animating
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  return (
    <main className="teams-viewpoint-page">
      {/* Line sidebar: click an item to jump to that team's viewpoint */}
      <LineSidebar
        items={viewpointItems}
        activeIndex={activeIndex}
        onItemClick={(index) => scrollToViewpoint(index)}
        {...sidebar}
        className="teams-line-sidebar"
      />

      {/* Stack of full-viewport team sections the user scrolls through */}
      <div className="teams-viewpoints">
        {teams.map((team, index) => <TeamViewpoint key={team.id} team={team} index={index} />)}
      </div>
    </main>
  );
}
