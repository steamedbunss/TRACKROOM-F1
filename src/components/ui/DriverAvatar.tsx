import type { CSSProperties } from "react";
import type { Team } from "../../types/f1";

// Small circular avatar used on team cards and modals.
// Shows a headshot photo when available, otherwise the driver's initials.
export function DriverAvatar({
  team,
  initials,
  headshot,
  name,
}: {
  team: Team;
  initials: string;
  headshot?: string | null;
  name?: string;
}) {
  // Pass the team color into CSS so the ring / fallback background matches branding.
  return (
    <span
      className={`driver-avatar ${headshot ? "driver-avatar--photo" : ""}`}
      style={{ "--team-color": team.color } as CSSProperties}
    >
      {/* Prefer the photo. Fall back to initials when no headshot URL exists. */}
      {headshot ? (
        <img src={headshot} alt={name ? `${name} headshot` : ""} loading="lazy" />
      ) : (
        initials
      )}
    </span>
  );
}
