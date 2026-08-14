import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { DriverAvatar } from "../ui/DriverAvatar";
import type { Team } from "../../types/f1";
import type { SelectedDriverView } from "../../types/track";
import { formatLapTime } from "../../utils/format";

// Expanded team panel under the standings list:
// car summary on the left, selectable drivers on the right.

export function TeamExpandCards({
  team,
  selectedDriverIds,
  onToggleDriver,
  driverViews,
  lapSourceYear,
}: {
  team: Team;
  selectedDriverIds: string[];
  onToggleDriver: (driverId: string) => void;
  driverViews: SelectedDriverView[];
  lapSourceYear: number | null;
}) {
  // Optional Wikipedia car photo / title from ingest.

  const wiki = "wiki" in team ? team.wiki : null;

  // Append the source year to FL times when we know which season the pack is from.

  const lapYearSuffix = lapSourceYear != null ? ` · ${lapSourceYear}` : "";

  return (
    <motion.div
      className="team-expand-cards"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.22 }}
    >
      {/* Car card: team name, photo, chassis / points / rank */}

      <div className="team-expand-card team-expand-card--car">
        <div className="quick-team-lockup">
          <div>
            <h2>{team.name}</h2>
            <p>{team.shortName} <span>-</span> {team.engine}</p>
          </div>
        </div>

        {wiki?.image ? (
          <div className="quick-car-photo">
            <img src={wiki.image} alt={wiki.title ? `${wiki.title}` : `${team.name} car`} loading="lazy" />
          </div>
        ) : null}

        <div className="quick-car-meta">
          <span><small>CHASSIS</small><strong>{team.car}</strong></span>
          <span><small>TEAM PTS</small><strong>{team.points}</strong></span>
          <span><small>GRID RANK</small><strong>P{team.position}</strong></span>
        </div>
      </div>

      {/* Drivers card: toggle each driver onto the track map */}

      <div className="team-expand-card team-expand-card--drivers">
        <div className="quick-drivers">
          <div className="section-kicker">
            <span>DRIVER LINEUP</span>
            <span>{lapSourceYear != null ? `FL ${lapSourceYear}` : "FASTEST LAP"}</span>
          </div>

          {team.drivers.map((driver) => {
            const selected = selectedDriverIds.includes(driver.id);
            const view = driverViews.find((item) => item.id === driver.id);

            return (
              <button
                type="button"
                className={`driver-row driver-row--select ${selected ? "is-selected" : ""}`}
                key={driver.short}
                onClick={() => onToggleDriver(driver.id)}
                aria-pressed={selected}
                aria-label={selected ? `${driver.name} on track - click to remove` : `Add ${driver.name} to track`}
                style={{ "--team-color": team.color } as CSSProperties}
              >
                <DriverAvatar team={team} initials={driver.initials} headshot={driver.headshot} name={driver.name} />
                <div>
                  <strong>{driver.name}</strong>
                  <span>
                    {view?.hasTelemetry ? `FL ${formatLapTime(view.lapMs)}${lapYearSuffix}` : driver.country}
                    <i />
                    {selected ? "on track" : view?.hasTelemetry ? "tap to plot" : `${driver.points} pts`}
                  </span>
                </div>
                <b>{selected ? "ON" : driver.tag}</b>
              </button>
            );
          })}
        </div>

        {/* Deep link into the teams magazine for this constructor */}

        <Link to={`/teams?team=${team.id}`} className="outline-button outline-button--full">Open team breakdown <span>↗</span></Link>
      </div>
    </motion.div>
  );
}
